import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  LayoutDashboard,
  Droplet,
  HeartPulse,
  CalendarDays,
  FlaskConical,
  Footprints,
  Pill,
  Moon,
  FolderOpen,
  ClipboardList,
  Plus,
  Menu,
  X,
  RefreshCw,
  Download,
  Upload,
  Cloud,
  Bell,
  CheckCircle2,
  CalendarPlus,
} from 'lucide-react';
import {
  categories,
  kinds,
  describe,
  inPeriod,
  newId,
  createEmptyStore,
  getFortalezaDateKey,
  getFortalezaHHMM,
  makeConfirmationKey,
  confirmDoseAtomic,
  generateIcsForSchedules,
  type Kind,
  type RecordItem,
  type MedicationSchedule,
  type HealthDocument,
  type AppStore,
} from './domain';
import {
  loadLocalStore,
  saveLocalStore,
  loadGitConfig,
  saveGitConfig,
  syncWithGitRepo,
  parseImportedJson,
  type GitRepoSyncConfig,
} from './storage';
import './style.css';

const icons = {
  glucose: Droplet,
  pressure: HeartPulse,
  appointment: CalendarDays,
  exam: FlaskConical,
  exercise: Footprints,
  medication: Pill,
  wellbeing: Moon,
};

type View = Kind | 'dashboard' | 'documents' | 'history' | 'sync';

const viewLabel = (v: View) =>
  v === 'dashboard'
    ? 'Visão geral'
    : v === 'documents'
      ? 'Documentos'
      : v === 'history'
        ? 'Histórico completo'
        : v === 'sync'
          ? 'Sincronização Git'
          : categories[v].label;

function downloadFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function App() {
  const [store, setStore] = useState<AppStore>(() => createEmptyStore());
  const [gitCfg, setGitCfg] = useState<GitRepoSyncConfig>(() => loadGitConfig());
  const [view, setView] = useState<View>('dashboard');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [menu, setMenu] = useState(false);

  // Filtros
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState(0);
  const [filter, setFilter] = useState('all');

  // Modal de Registro de Saúde
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RecordItem | null>(null);
  const [formKind, setFormKind] = useState<Kind>('glucose');
  const [data, setData] = useState<Record<string, string>>({});
  const [at, setAt] = useState('');

  // Modal de Rotina de Medicamento
  const [schedOpen, setSchedOpen] = useState(false);
  const [schedName, setSchedName] = useState('');
  const [schedDose, setSchedDose] = useState('');
  const [schedTimes, setSchedTimes] = useState('08:00, 20:00');
  const [schedNotes, setSchedNotes] = useState('');

  // Modal de Documento
  const [docOpen, setDocOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docCat, setDocCat] = useState<HealthDocument['category']>('Exame');
  const [docDate, setDocDate] = useState(() => getFortalezaDateKey());
  const [docSummary, setDocSummary] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const syncTimerRef = useRef<number | null>(null);

  // Carrega dados locais do IndexedDB ao iniciar (com migração automática do localStorage)
  useEffect(() => {
    void loadLocalStore().then((loaded) => {
      setStore(loaded);
    });
  }, []);

  const persist = useCallback(
    (next: AppStore, autoSync = true) => {
      setStore(next);
      void saveLocalStore(next);
      if (autoSync && gitCfg.token && gitCfg.owner && gitCfg.repo) {
        if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(() => {
          void syncWithGitRepo(gitCfg, next)
            .then((res) => {
              setStore(res.store);
              const updatedCfg = { ...gitCfg, lastSyncAt: new Date().toISOString() };
              setGitCfg(updatedCfg);
              saveGitConfig(updatedCfg);
            })
            .catch(() => {
              // Mantém salvo no IndexedDB se estiver offline
            });
        }, 800);
      }
    },
    [gitCfg]
  );

  const handleManualSync = useCallback(async () => {
    if (!gitCfg.token || !gitCfg.owner || !gitCfg.repo) {
      setView('sync');
      setMessage('Configure o Token do GitHub para sincronizar os arquivos mensais em data/ no repositório.');
      return;
    }
    setSyncing(true);
    setError('');
    try {
      const res = await syncWithGitRepo(gitCfg, store);
      setStore(res.store);
      const updatedCfg = { ...gitCfg, lastSyncAt: new Date().toISOString() };
      setGitCfg(updatedCfg);
      saveGitConfig(updatedCfg);
      setMessage(
        `Sincronização Git concluída (${res.pulledFiles} baixado(s), ${res.pushedFiles} enviado(s), ${res.totalMonths} mês(es)).`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao sincronizar com o GitHub.');
    } finally {
      setSyncing(false);
    }
  }, [gitCfg, store]);

  // Sincroniza ao focar a janela se configurado
  useEffect(() => {
    if (!gitCfg.token || !gitCfg.owner || !gitCfg.repo) return;
    const onFocus = () => void handleManualSync();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [gitCfg.token, gitCfg.owner, gitCfg.repo, handleManualSync]);

  // Lembretes locais (Notification API) em America/Fortaleza enquanto o painel estiver aberto
  useEffect(() => {
    const checkReminders = () => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const today = getFortalezaDateKey();
      const nowHHMM = getFortalezaHHMM();
      for (const s of store.schedules) {
        if (!s.active) continue;
        for (const t of s.times) {
          if (t !== nowHHMM) continue;
          const key = makeConfirmationKey(s.id, today, t);
          const alreadyConfirmed = store.confirmations.some((c) => c.id === key);
          if (!alreadyConfirmed && !notifiedKeysRef.current.has(key)) {
            notifiedKeysRef.current.add(key);
            new Notification(`Hora do medicamento: ${s.name}`, {
              body: `${s.dose ? s.dose + ' · ' : ''}Horário ${t} (America/Fortaleza). Abra o Minha Saúde para confirmar após tomar.`,
            });
          }
        }
      }
    };
    const timer = window.setInterval(checkReminders, 30000);
    checkReminders();
    return () => window.clearInterval(timer);
  }, [store.schedules, store.confirmations]);

  const showForm = (kind: Kind, item?: RecordItem) => {
    setFormKind(kind);
    setEditing(item ?? null);
    setData(item?.data ?? {});
    const d = item ? new Date(item.at) : new Date();
    setAt(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    setOpen(true);
  };

  const saveRecord = (e: React.FormEvent) => {
    e.preventDefault();
    const iso = new Date().toISOString();
    const atIso = new Date(at).toISOString();
    let nextRecords: RecordItem[];
    if (editing) {
      nextRecords = store.records.map((r) =>
        r.id === editing.id ? { ...r, kind: formKind, at: atIso, updatedAt: iso, data } : r
      );
    } else {
      const item: RecordItem = { id: newId(formKind), kind: formKind, at: atIso, updatedAt: iso, data };
      nextRecords = [item, ...store.records];
    }
    nextRecords.sort((a, b) => b.at.localeCompare(a.at));
    persist({ ...store, updatedAt: iso, records: nextRecords });
    setOpen(false);
    setMessage('Registro salvo em JSON.');
  };

  const removeRecord = (r: RecordItem) => {
    if (!confirm('Excluir este registro?')) return;
    const iso = new Date().toISOString();
    persist({
      ...store,
      updatedAt: iso,
      records: store.records.filter((x) => x.id !== r.id),
      deletedIds: { ...store.deletedIds, [r.id]: iso },
    });
    setMessage('Registro excluído.');
  };

  const saveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTimes = schedTimes
      .split(/[,;\s]+/)
      .map((t) => t.trim())
      .filter((t) => /^\d{2}:\d{2}$/.test(t));
    if (!schedName.trim() || parsedTimes.length === 0) {
      setError('Informe o nome do medicamento e pelo menos um horário no formato HH:MM (ex: 08:00).');
      return;
    }
    const iso = new Date().toISOString();
    const item: MedicationSchedule = {
      id: newId('sched'),
      name: schedName.trim(),
      dose: schedDose.trim(),
      times: parsedTimes.sort(),
      notes: schedNotes.trim(),
      active: true,
      updatedAt: iso,
    };
    persist({ ...store, updatedAt: iso, schedules: [item, ...store.schedules] });
    setSchedOpen(false);
    setSchedName('');
    setSchedDose('');
    setSchedTimes('08:00, 20:00');
    setSchedNotes('');
    setMessage('Rotina de medicamento adicionada.');
  };

  const toggleSchedule = (s: MedicationSchedule) => {
    const iso = new Date().toISOString();
    persist({
      ...store,
      updatedAt: iso,
      schedules: store.schedules.map((x) =>
        x.id === s.id ? { ...x, active: !x.active, updatedAt: iso } : x
      ),
    });
  };

  const removeSchedule = (s: MedicationSchedule) => {
    if (!confirm(`Remover a rotina "${s.name}"? O histórico já registrado será preservado.`)) return;
    const iso = new Date().toISOString();
    persist({
      ...store,
      updatedAt: iso,
      schedules: store.schedules.filter((x) => x.id !== s.id),
      deletedIds: { ...store.deletedIds, [s.id]: iso },
    });
  };

  const handleConfirmDose = (s: MedicationSchedule, time: string) => {
    const today = getFortalezaDateKey();
    const next = confirmDoseAtomic(store, s, today, time);
    if (next === store) {
      setMessage('Esta tomada já estava confirmada.');
      return;
    }
    persist(next);
    setMessage(`Tomada de ${s.name} (${time}) confirmada e registrada no histórico.`);
  };

  const saveDocument = (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) return;
    const iso = new Date().toISOString();
    const doc: HealthDocument = {
      id: newId('doc'),
      title: docTitle.trim(),
      category: docCat,
      date: docDate || getFortalezaDateKey(),
      summary: docSummary.trim(),
      updatedAt: iso,
    };
    persist({ ...store, updatedAt: iso, documents: [doc, ...store.documents] });
    setDocOpen(false);
    setDocTitle('');
    setDocSummary('');
    setMessage('Documento salvo em JSON.');
  };

  const removeDocument = (d: HealthDocument) => {
    if (!confirm(`Excluir o documento "${d.title}"?`)) return;
    const iso = new Date().toISOString();
    persist({
      ...store,
      updatedAt: iso,
      documents: store.documents.filter((x) => x.id !== d.id),
      deletedIds: { ...store.deletedIds, [d.id]: iso },
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const merged = parseImportedJson(text, store);
      persist(merged);
      setMessage(`Backup importado e mesclado com sucesso (${merged.records.length} registros).`);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao importar JSON.');
    } finally {
      e.target.value = '';
    }
  };

  const requestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setError('Este navegador não suporta notificações locais. Use a exportação .ics para alarmes no calendário.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setMessage('Notificações locais ativadas! Para alarmes com o navegador fechado, exporte o arquivo .ics.');
    } else {
      setError('Permissão de notificação não concedida.');
    }
  };

  const records = store.records;
  const selected = useMemo(
    () =>
      records.filter(
        (r) =>
          (view === 'history' || r.kind === view) &&
          (filter === 'all' || r.kind === filter) &&
          inPeriod(r.at, period) &&
          `${describe(r)} ${r.data.notes ?? ''} ${new Date(r.at).toLocaleString('pt-BR')}`
            .toLowerCase()
            .includes(query.toLowerCase())
      ),
    [records, view, filter, period, query]
  );

  const latest = (kind: Kind) => records.find((r) => r.kind === kind);
  const week = new Date();
  week.setHours(0, 0, 0, 0);
  week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
  const activities = records.filter(
    (r) => r.kind === 'exercise' && new Date(r.at) >= week && new Date(r.at) <= new Date()
  );

  const todayKey = getFortalezaDateKey();
  const todayDoses = useMemo(() => {
    const list: { schedule: MedicationSchedule; time: string; confirmed: boolean }[] = [];
    for (const s of store.schedules) {
      if (!s.active) continue;
      for (const t of s.times) {
        const key = makeConfirmationKey(s.id, todayKey, t);
        list.push({
          schedule: s,
          time: t,
          confirmed: store.confirmations.some((c) => c.id === key),
        });
      }
    }
    return list.sort((a, b) => a.time.localeCompare(b.time));
  }, [store.schedules, store.confirmations, todayKey]);

  const glucoseSeries = useMemo(
    () =>
      records
        .filter((r) => r.kind === 'glucose' && Number(r.data.value) > 0)
        .slice(0, 12)
        .reverse()
        .map((r) => ({
          label: new Date(r.at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
          value: Number(r.data.value),
        })),
    [records]
  );

  return (
    <>
      <a className="skip" href="#content">
        Pular para o conteúdo
      </a>
      <div className="layout">
        <aside className={menu ? 'sidebar visible' : 'sidebar'}>
          <div className="brand">
            <span className="logo">
              <Activity />
            </span>
            <div>
              <strong>Minha Saúde</strong>
              <small>IndexedDB + Git</small>
            </div>
            <button className="mobile icon" aria-label="Fechar menu" onClick={() => setMenu(false)}>
              <X />
            </button>
          </div>

          <nav aria-label="Navegação principal">
            <button
              className={view === 'dashboard' ? 'active' : ''}
              onClick={() => {
                setView('dashboard');
                setMenu(false);
              }}
            >
              <LayoutDashboard />
              Visão geral
            </button>
            <div className="navheading">ACOMPANHAMENTO</div>
            {kinds.map((k) => {
              const Icon = icons[k];
              return (
                <button
                  key={k}
                  className={view === k ? 'active' : ''}
                  onClick={() => {
                    setView(k);
                    setFilter('all');
                    setMenu(false);
                  }}
                >
                  <Icon />
                  {categories[k].label}
                </button>
              );
            })}
            <div className="navheading">ARQUIVOS E DADOS</div>
            <button
              className={view === 'documents' ? 'active' : ''}
              onClick={() => {
                setView('documents');
                setMenu(false);
              }}
            >
              <FolderOpen />
              Documentos
            </button>
            <button
              className={view === 'history' ? 'active' : ''}
              onClick={() => {
                setView('history');
                setFilter('all');
                setMenu(false);
              }}
            >
              <ClipboardList />
              Histórico completo
            </button>
            <button
              className={view === 'sync' ? 'active' : ''}
              onClick={() => {
                setView('sync');
                setMenu(false);
              }}
            >
              <Cloud />
              Sincronização Git
            </button>
          </nav>

          <div className="sidebar-foot">
            <strong>Sem login · IndexedDB + Git</strong>
            <small>
              {gitCfg.token ? `${gitCfg.owner}/${gitCfg.repo} (${gitCfg.branch})` : 'Modo local (IndexedDB)'}
            </small>
            <p>
              Acompanhamento pessoal. Não substitui orientação médica, diagnóstico ou ajuste de
              doses.
            </p>
          </div>
        </aside>

        {menu && <button className="overlay" aria-label="Fechar menu" onClick={() => setMenu(false)} />}

        <div className="main">
          <header>
            <button className="mobile icon" aria-label="Abrir menu" onClick={() => setMenu(true)}>
              <Menu />
            </button>
            <div className="breadcrumb">
              Minha Saúde <span>›</span> <strong>{viewLabel(view)}</strong>
            </div>
            <div className="header-actions">
              <button className="secondary" disabled={syncing} onClick={() => void handleManualSync()}>
                <RefreshCw size={17} /> {syncing ? 'Sincronizando…' : 'Sincronizar'}
              </button>
              <button onClick={() => showForm('glucose')}>
                <Plus size={18} /> Novo registro
              </button>
            </div>
          </header>

          <main id="content">
            {error && (
              <div className="alert" role="alert">
                {error}
                <button className="text-button" onClick={() => setError('')}>
                  Fechar
                </button>
              </div>
            )}
            {message && (
              <div className="notice" role="status">
                {message}
                <button className="text-button" onClick={() => setMessage('')}>
                  Fechar
                </button>
              </div>
            )}

            {view === 'dashboard' ? (
              <>
                <div className="page-title">
                  <div>
                    <p className="eyebrow">
                      {new Date().toLocaleDateString('pt-BR', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </p>
                    <h1>Cuide da sua saúde, todos os dias.</h1>
                    <p>
                      Seus registros salvos em JSON, prontos para sincronizar entre dispositivos sem
                      precisar criar conta no Supabase.
                    </p>
                  </div>
                  <button className="secondary" onClick={() => setView('sync')}>
                    <Cloud size={17} /> Sincronizar dispositivos
                  </button>
                </div>

                <div className="metrics">
                  {(['glucose', 'pressure', 'exercise', 'appointment'] as Kind[]).map((k) => {
                    const Icon = icons[k];
                    const r = latest(k);
                    return (
                      <button className="metric card" key={k} onClick={() => setView(k)}>
                        <span className={'metric-icon ' + k}>
                          <Icon />
                        </span>
                        <span>
                          <small>
                            {k === 'glucose'
                              ? 'Última glicemia'
                              : k === 'pressure'
                                ? 'Última pressão'
                                : k === 'exercise'
                                  ? 'Atividade na semana'
                                  : 'Compromissos'}
                          </small>
                          <strong>
                            {k === 'exercise'
                              ? `${activities.reduce((s, x) => s + Number(x.data.duration || 0), 0)} min`
                              : k === 'appointment'
                                ? records.filter(
                                    (x) =>
                                      ['appointment', 'exam'].includes(x.kind) &&
                                      ['Agendado', 'Pendente'].includes(x.data.status)
                                  ).length
                                : r
                                  ? k === 'glucose'
                                    ? `${r.data.value} mg/dL`
                                    : `${r.data.systolic}/${r.data.diastolic} mmHg`
                                  : 'Sem registros'}
                          </strong>
                          <small>
                            {k === 'exercise'
                              ? `${activities.length} atividades`
                              : r
                                ? new Date(r.at).toLocaleDateString('pt-BR')
                                : 'Adicione seu primeiro registro'}
                          </small>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {todayDoses.length > 0 && (
                  <section className="card section">
                    <div className="section-head">
                      <div>
                        <h2>Agenda de medicamentos hoje ({todayKey})</h2>
                        <p>Fuso America/Fortaleza · ausência de confirmação não significa que não tomou.</p>
                      </div>
                      <button className="text-button" onClick={() => setView('medication')}>
                        Gerenciar agenda →
                      </button>
                    </div>
                    <div className="records">
                      {todayDoses.map((d) => (
                        <article className="record" key={`${d.schedule.id}-${d.time}`}>
                          <span className="metric-icon medication">
                            <Pill size={20} />
                          </span>
                          <div className="record-body">
                            <strong>
                              {d.time} · {d.schedule.name}
                            </strong>
                            <p>{d.schedule.dose || 'Dose conforme prescrição'}</p>
                          </div>
                          <div className="record-actions">
                            {d.confirmed ? (
                              <span style={{ color: '#00604f', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <CheckCircle2 size={18} /> Confirmado
                              </span>
                            ) : (
                              <button onClick={() => handleConfirmDose(d.schedule, d.time)}>
                                Confirmar tomada
                              </button>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                {glucoseSeries.length >= 2 && (
                  <section className="card section">
                    <h2>Tendência recente de glicemia (mg/dL)</h2>
                    <AccessibleSparkline points={glucoseSeries} unit="mg/dL" />
                  </section>
                )}

                <section className="card section">
                  <h2>Registro rápido</h2>
                  <div className="quick">
                    {(['glucose', 'pressure', 'exercise', 'medication'] as Kind[]).map((k) => (
                      <button className="secondary" key={k} onClick={() => showForm(k)}>
                        <Plus size={17} />
                        {categories[k].label}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="card section">
                  <div className="section-head">
                    <div>
                      <h2>Últimos registros</h2>
                      <p>Seu acompanhamento recente</p>
                    </div>
                    <button className="text-button" onClick={() => setView('history')}>
                      Ver histórico →
                    </button>
                  </div>
                  <RecordList items={records.slice(0, 5)} edit={showForm} remove={removeRecord} />
                </section>
              </>
            ) : view === 'sync' ? (
              <>
                <div className="page-title">
                  <div>
                    <h1>Sincronização entre Dispositivos (JSON)</h1>
                    <p>
                      Leve suas medições para qualquer máquina ou celular gratuitamente — sem
                      Supabase.
                    </p>
                  </div>
                </div>

                <section className="card section">
                  <h2>1. Backup e Transferência Manual em JSON (0 configuração)</h2>
                  <p>
                    Exporte tudo em um único arquivo <code>.json</code> e importe em outro aparelho.
                    A importação faz merge inteligente sem duplicar registros.
                  </p>
                  <div className="quick" style={{ marginTop: 14 }}>
                    <button
                      onClick={() =>
                        downloadFile(
                          `minha-saude-backup-${getFortalezaDateKey()}.json`,
                          JSON.stringify(store, null, 2)
                        )
                      }
                    >
                      <Download size={17} /> Exportar JSON ({records.length} registros)
                    </button>
                    <button className="secondary" onClick={() => fileInputRef.current?.click()}>
                      <Upload size={17} /> Importar / Mesclar JSON
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      style={{ display: 'none' }}
                      onChange={handleImportFile}
                    />
                  </div>
                </section>

                <section className="card section">
                  <h2>2. Sincronização Automática no Repositório Git (Particionada por Mês)</h2>
                  <p>
                    Salva seus dados diretamente na pasta <code>data/</code> do repositório (
                    <code>data/meta.json</code> e <code>data/records/AAAA-MM.json</code>). Cada
                    atualização envia apenas o arquivo do mês alterado — rápido, leve e escalável.
                  </p>
                  <label style={{ marginTop: 14 }}>
                    Proprietário (usuário GitHub)
                    <input
                      type="text"
                      value={gitCfg.owner}
                      placeholder="franciscojcardoso"
                      onChange={(e) => {
                        const next = { ...gitCfg, owner: e.target.value };
                        setGitCfg(next);
                        saveGitConfig(next);
                      }}
                    />
                  </label>
                  <label>
                    Repositório
                    <input
                      type="text"
                      value={gitCfg.repo}
                      placeholder="minha-saude"
                      onChange={(e) => {
                        const next = { ...gitCfg, repo: e.target.value };
                        setGitCfg(next);
                        saveGitConfig(next);
                      }}
                    />
                  </label>
                  <label>
                    Branch
                    <input
                      type="text"
                      value={gitCfg.branch}
                      placeholder="main"
                      onChange={(e) => {
                        const next = { ...gitCfg, branch: e.target.value };
                        setGitCfg(next);
                        saveGitConfig(next);
                      }}
                    />
                  </label>
                  <label>
                    GitHub Fine-Grained Token (permissão <code>Contents: Read and write</code> neste
                    repo)
                    <input
                      type="password"
                      value={gitCfg.token}
                      placeholder="github_pat_..."
                      onChange={(e) => {
                        const next = { ...gitCfg, token: e.target.value };
                        setGitCfg(next);
                        saveGitConfig(next);
                      }}
                    />
                  </label>
                  {gitCfg.lastSyncAt && (
                    <p>
                      Última sincronização:{' '}
                      <strong>{new Date(gitCfg.lastSyncAt).toLocaleString('pt-BR')}</strong>
                    </p>
                  )}
                  <div className="quick" style={{ marginTop: 12 }}>
                    <button
                      disabled={syncing || !gitCfg.token}
                      onClick={() => void handleManualSync()}
                    >
                      <RefreshCw size={17} /> {syncing ? 'Sincronizando…' : 'Sincronizar agora'}
                    </button>
                  </div>
                </section>
              </>
            ) : view === 'documents' ? (
              <>
                <div className="page-title">
                  <div>
                    <h1>Documentos e Laudos</h1>
                    <p>Guarde resumos de receitas, exames e laudos junto ao seu JSON pessoal.</p>
                  </div>
                  <button onClick={() => setDocOpen(true)}>
                    <Plus size={18} /> Novo documento
                  </button>
                </div>
                <section className="card section">
                  {store.documents.length ? (
                    <div className="records">
                      {store.documents.map((d) => (
                        <article className="record" key={d.id}>
                          <span className="metric-icon exam">
                            <FolderOpen size={20} />
                          </span>
                          <div className="record-body">
                            <strong>
                              [{d.category}] {d.title}
                            </strong>
                            {d.summary && <p>{d.summary}</p>}
                            <small>{d.date}</small>
                          </div>
                          <div className="record-actions">
                            <button className="text-button" onClick={() => removeDocument(d)}>
                              Excluir
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="empty">Nenhum documento cadastrado ainda.</div>
                  )}
                </section>
              </>
            ) : (
              <>
                <div className="page-title">
                  <div>
                    <h1>{viewLabel(view)}</h1>
                    <p>Consulte e organize seus registros pessoais.</p>
                  </div>
                  {view !== 'history' && (
                    <div className="header-actions">
                      {view === 'medication' && (
                        <button className="secondary" onClick={() => setSchedOpen(true)}>
                          <CalendarPlus size={17} /> Nova rotina
                        </button>
                      )}
                      <button onClick={() => showForm(view as Kind)}>
                        <Plus size={18} /> Adicionar registro
                      </button>
                    </div>
                  )}
                </div>

                {view === 'medication' && (
                  <section className="card section" style={{ marginTop: 0, marginBottom: 20 }}>
                    <div className="section-head">
                      <div>
                        <h2>Agenda de Medicamentos (America/Fortaleza)</h2>
                        <p>
                          Confirme explicitamente cada tomada. Ausência de confirmação não significa
                          que não tomou.
                        </p>
                      </div>
                      <div className="header-actions">
                        <button className="secondary" onClick={() => void requestNotifications()}>
                          <Bell size={16} /> Ativar alertas
                        </button>
                        <button
                          className="secondary"
                          disabled={store.schedules.length === 0}
                          onClick={() =>
                            downloadFile(
                              'minha-saude-medicamentos.ics',
                              generateIcsForSchedules(store.schedules),
                              'text/calendar;charset=utf-8'
                            )
                          }
                        >
                          <Download size={16} /> Exportar .ics
                        </button>
                      </div>
                    </div>
                    {store.schedules.length ? (
                      <div className="records">
                        {store.schedules.map((s) => (
                          <article className="record" key={s.id}>
                            <span className="metric-icon medication">
                              <Pill size={20} />
                            </span>
                            <div className="record-body">
                              <strong>
                                {s.name} {!s.active && '(Pausado)'}
                              </strong>
                              <p>
                                {s.dose ? `${s.dose} · ` : ''}Horários: {s.times.join(', ')}
                              </p>
                              {s.notes && <small>{s.notes}</small>}
                            </div>
                            <div className="record-actions">
                              {s.active &&
                                s.times.map((t) => {
                                  const conf = store.confirmations.some(
                                    (c) => c.id === makeConfirmationKey(s.id, todayKey, t)
                                  );
                                  return (
                                    <button
                                      key={t}
                                      className={conf ? 'secondary' : ''}
                                      disabled={conf}
                                      onClick={() => handleConfirmDose(s, t)}
                                    >
                                      {conf ? `✓ ${t}` : `Confirmar ${t}`}
                                    </button>
                                  );
                                })}
                              <button className="text-button" onClick={() => toggleSchedule(s)}>
                                {s.active ? 'Pausar' : 'Ativar'}
                              </button>
                              <button className="text-button" onClick={() => removeSchedule(s)}>
                                Excluir
                              </button>
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className="empty">
                        Nenhuma rotina cadastrada. Clique em "Nova rotina" para configurar horários.
                      </div>
                    )}
                  </section>
                )}

                <section className="card section">
                  <div className="filters">
                    <label>
                      Buscar
                      <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Buscar registros"
                      />
                    </label>
                    {view === 'history' && (
                      <label>
                        Categoria
                        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                          <option value="all">Todas</option>
                          {kinds.map((k) => (
                            <option key={k} value={k}>
                              {categories[k].label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label>
                      Período
                      <select value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
                        <option value={0}>Todos</option>
                        <option value={7}>7 dias</option>
                        <option value={30}>30 dias</option>
                        <option value={90}>90 dias</option>
                      </select>
                    </label>
                  </div>
                  <RecordList items={selected} edit={showForm} remove={removeRecord} />
                </section>
              </>
            )}
          </main>
        </div>
      </div>

      {/* Modal de Registro de Saúde */}
      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-head">
              <h2 id="dialog-title">{editing ? 'Editar registro' : 'Novo registro'}</h2>
              <button className="icon" aria-label="Fechar" onClick={() => setOpen(false)}>
                <X />
              </button>
            </div>
            <form onSubmit={saveRecord}>
              <label>
                Tipo
                <select
                  value={formKind}
                  disabled={!!editing}
                  onChange={(e) => {
                    setFormKind(e.target.value as Kind);
                    setData({});
                  }}
                >
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      {categories[k].label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Data e hora
                <input
                  type="datetime-local"
                  required
                  value={at}
                  onChange={(e) => setAt(e.target.value)}
                />
              </label>
              {categories[formKind].fields.map((f) => (
                <label key={f.key}>
                  {f.label}
                  {f.required ? ' *' : ''}
                  {f.options ? (
                    <select
                      required={f.required}
                      value={data[f.key] ?? ''}
                      onChange={(e) => setData({ ...data, [f.key]: e.target.value })}
                    >
                      <option value="">Selecione</option>
                      {f.options.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={f.type ?? 'text'}
                      min={f.type === 'number' ? 0 : undefined}
                      step={f.type === 'number' ? 'any' : undefined}
                      required={f.required}
                      value={data[f.key] ?? ''}
                      onChange={(e) => setData({ ...data, [f.key]: e.target.value })}
                    />
                  )}
                </label>
              ))}
              <label>
                Observações
                <textarea
                  value={data.notes ?? ''}
                  onChange={(e) => setData({ ...data, notes: e.target.value })}
                />
              </label>
              <div className="modal-actions">
                <button type="button" className="secondary" onClick={() => setOpen(false)}>
                  Cancelar
                </button>
                <button>Salvar registro</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Rotina de Medicamento */}
      {schedOpen && (
        <div className="modal-backdrop" onClick={() => setSchedOpen(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sched-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-head">
              <h2 id="sched-title">Nova rotina de medicamento</h2>
              <button className="icon" aria-label="Fechar" onClick={() => setSchedOpen(false)}>
                <X />
              </button>
            </div>
            <form onSubmit={saveSchedule}>
              <label>
                Medicamento *
                <input
                  required
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  placeholder="Ex: Losartana 50mg"
                />
              </label>
              <label>
                Dose conforme prescrição
                <input
                  value={schedDose}
                  onChange={(e) => setSchedDose(e.target.value)}
                  placeholder="Ex: 1 comprimido"
                />
              </label>
              <label>
                Horários (America/Fortaleza, separados por vírgula) *
                <input
                  required
                  value={schedTimes}
                  onChange={(e) => setSchedTimes(e.target.value)}
                  placeholder="08:00, 20:00"
                />
              </label>
              <label>
                Observações
                <textarea value={schedNotes} onChange={(e) => setSchedNotes(e.target.value)} />
              </label>
              <div className="modal-actions">
                <button type="button" className="secondary" onClick={() => setSchedOpen(false)}>
                  Cancelar
                </button>
                <button>Salvar rotina</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Documento */}
      {docOpen && (
        <div className="modal-backdrop" onClick={() => setDocOpen(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="doc-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-head">
              <h2 id="doc-title">Novo documento / laudo</h2>
              <button className="icon" aria-label="Fechar" onClick={() => setDocOpen(false)}>
                <X />
              </button>
            </div>
            <form onSubmit={saveDocument}>
              <label>
                Título *
                <input
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Ex: Hemograma completo"
                />
              </label>
              <label>
                Categoria
                <select
                  value={docCat}
                  onChange={(e) => setDocCat(e.target.value as HealthDocument['category'])}
                >
                  <option value="Exame">Exame</option>
                  <option value="Receita">Receita</option>
                  <option value="Laudo">Laudo</option>
                  <option value="Vacina">Vacina</option>
                  <option value="Outro">Outro</option>
                </select>
              </label>
              <label>
                Data
                <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
              </label>
              <label>
                Resumo / valores principais
                <textarea
                  value={docSummary}
                  onChange={(e) => setDocSummary(e.target.value)}
                  placeholder="Anote resultados ou orientações importantes"
                />
              </label>
              <div className="modal-actions">
                <button type="button" className="secondary" onClick={() => setDocOpen(false)}>
                  Cancelar
                </button>
                <button>Salvar documento</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

function AccessibleSparkline({
  points,
  unit,
}: {
  points: { label: string; value: number }[];
  unit: string;
}) {
  const max = Math.max(...points.map((p) => p.value), 1);
  const min = Math.min(...points.map((p) => p.value), 0);
  const span = Math.max(max - min, 1);
  const w = 520;
  const h = 110;
  const coords = points.map((p, i) => {
    const x = 16 + (i / Math.max(points.length - 1, 1)) * (w - 32);
    const y = h - 18 - ((p.value - min) / span) * (h - 36);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const summary = points.map((p) => `${p.label}: ${p.value} ${unit}`).join(' · ');

  return (
    <div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Gráfico de tendência: ${summary}`}
        style={{ width: '100%', maxHeight: 140, display: 'block' }}
      >
        <polyline
          fill="none"
          stroke="#007862"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coords.join(' ')}
        />
        {points.map((p, i) => {
          const [cx, cy] = coords[i].split(',');
          return <circle key={i} cx={cx} cy={cy} r="4" fill="#007862" />;
        })}
      </svg>
      <p style={{ fontSize: '0.85rem', marginTop: 8 }}>{summary}</p>
    </div>
  );
}

function RecordList({
  items,
  edit,
  remove,
}: {
  items: RecordItem[];
  edit: (k: Kind, r: RecordItem) => void;
  remove: (r: RecordItem) => void;
}) {
  return items.length ? (
    <div className="records">
      {items.map((r) => {
        const Icon = icons[r.kind];
        return (
          <article className="record" key={r.id}>
            <span className={'metric-icon ' + r.kind}>
              <Icon size={20} />
            </span>
            <div className="record-body">
              <strong>{categories[r.kind].label}</strong>
              <p>{describe(r)}</p>
              {r.data.notes && <p>{r.data.notes}</p>}
              <small>{new Date(r.at).toLocaleString('pt-BR')}</small>
            </div>
            <div className="record-actions">
              <button className="text-button" onClick={() => edit(r.kind, r)}>
                Editar
              </button>
              <button className="text-button" onClick={() => remove(r)}>
                Excluir
              </button>
            </div>
          </article>
        );
      })}
    </div>
  ) : (
    <div className="empty">Nenhum registro encontrado. Adicione um registro para começar.</div>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignora falha de registro em ambientes sem suporte a SW
    });
  });
}
