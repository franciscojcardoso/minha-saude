import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Activity, Plus, LogOut, RefreshCw, Menu, X } from 'lucide-react';
import { categories, describe, kinds, formatRecordDate, recordInPeriod, type Kind, type RecordItem } from './domain';
import { healthClient } from './services/supabase';
import { recordsService } from './services/records';
import { MedicationPanel } from './features/medication/MedicationPanel';
import { Dashboard } from './features/dashboard/Dashboard';
import { DocumentsPanel } from './features/documents/DocumentsPanel';
import { BackupPanel } from './features/backup/BackupPanel';
import { ProposalPanel } from './features/mcp/ProposalPanel';
import { MeasurementChart } from './features/dashboard/MeasurementChart';
import { recordsCsv, recordsJson, downloadText } from './features/records/export';
import * as Dialog from '@radix-ui/react-dialog';

const service = healthClient ? recordsService(healthClient) : null;
const localDateTime = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function SecureApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!healthClient);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [records, setRecords] = useState<RecordItem[]>([]);
  const currentUser = useRef<string | null>(null);
  const requestVersion = useRef(0);
  const [view, setView] = useState<Kind | 'dashboard' | 'history' | 'documents' | 'backup' | 'proposals'>(() => new URLSearchParams(window.location.search).get('view') === 'medication' ? 'medication' : 'dashboard');
  const [menu, setMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    const opener = menuButton.current;
    menuClose.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(false); };
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); opener?.focus(); };
  }, [menu]);
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState(0);
  const [kindFilter, setKindFilter] = useState<Kind | 'all'>('all');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RecordItem | null>(null);
  const [kind, setKind] = useState<Kind>('glucose');
  const [at, setAt] = useState('');
  const [dateOnly, setDateOnly] = useState(false);
  const [data, setData] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!healthClient) return;
    void healthClient.auth.getSession().then(({ data, error }) => {
      if (error) setError('Não foi possível verificar a sessão.');
      currentUser.current = data.session?.user.id ?? null; setSession(data.session); setReady(true);
    });
    const { data } = healthClient.auth.onAuthStateChange((_event, current) => {
      const nextUser = current?.user.id ?? null;
      if (currentUser.current !== nextUser) { requestVersion.current++; setRecords([]); setOpen(false); }
      currentUser.current = nextUser; setSession(current);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const refresh = useCallback(async () => {
    if (!session || !service) return;
    const version = ++requestVersion.current;
    const owner = session.user.id;
    try { const result = await service.list(); if (currentUser.current === owner && requestVersion.current === version) { setRecords(result); setError(''); } }
    catch { if (currentUser.current === owner && requestVersion.current === version) setError('Não foi possível atualizar os registros. Verifique a conexão e tente novamente.'); }
  }, [session]);
  useEffect(() => {
    void refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', onVisible); };
  }, [refresh]);
  const begin = (record?: RecordItem, chosen: Kind = 'glucose') => {
    setEditing(record ?? null); setKind(record?.kind ?? chosen); setData(record?.data ?? {});
    setDateOnly(!!record?.dateOnly); setAt(record?.dateOnly ? record.at : localDateTime(record ? new Date(record.at) : new Date())); setOpen(true);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!service || busy) return;
    setBusy(true); setError('');
    try {
      const payload = { kind, at: dateOnly ? at : new Date(at).toISOString(), dateOnly, data };
      if (editing) await service.update({ ...editing, ...payload }); else await service.create(payload);
      setOpen(false); setMessage('Registro salvo.'); await refresh();
    } catch { setError('Não foi possível confirmar o salvamento. Confira a conexão e verifique os registros antes de tentar novamente.'); }
    finally { setBusy(false); }
  };
  const remove = async (record: RecordItem) => {
    if (!service || busy || !window.confirm('Excluir este registro?')) return;
    setBusy(true); setError('');
    try { await service.remove(record.id); setMessage('Registro excluído.'); await refresh(); }
    catch { setError('Não foi possível excluir o registro. Se ele estiver vinculado a uma tomada, desfaça pela agenda.'); }
    finally { setBusy(false); }
  };
  const filtered = records.filter(r => (view === 'history' || r.kind === view) && (view !== 'history' || kindFilter === 'all' || r.kind === kindFilter) &&
    recordInPeriod(r,period) &&
    `${describe(r)} ${r.data.notes ?? ''}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
  if (!ready) return <main className="login">Carregando…</main>;
  if (!session) return <main className="login"><section className="login-card"><div className="brand"><span className="logo"><Activity /></span><div><strong>Minha Saúde</strong><small>Diário pessoal</small></div></div><h1>Seu espaço privado</h1><p>Entre na sua conta para acessar seus registros.</p><p>Versão em desenvolvimento. Após entrar, você pode revisar registros de um JSON exportado da versão anterior.</p>
    {!healthClient ? <p role="alert">O acesso ainda não foi configurado. Configure a URL e a chave publicável do Supabase no ambiente antes de usar o aplicativo.</p> : <form onSubmit={async e => { e.preventDefault(); if (busy) return; setBusy(true); setError(''); const redirectUrl = new URL(import.meta.env.BASE_URL, window.location.href); const params = new URLSearchParams(window.location.search); if (params.get('view') === 'medication') { redirectUrl.searchParams.set('view','medication'); const dose=params.get('dose'); if(dose && dose.length < 128) redirectUrl.searchParams.set('dose',dose); } const redirect = redirectUrl.href; const { error } = await healthClient!.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirect } }); setBusy(false); if (error) setError('Não foi possível enviar o link de acesso.'); else setMessage('Confira seu e-mail para entrar.'); }}><label>E-mail<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label><button disabled={busy}>{busy ? 'Enviando…' : 'Enviar link de acesso'}</button></form>}
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}</section></main>;
  return <><a href="#content" className="skip">Pular para o conteúdo</a><div className="layout"><aside id="main-navigation" className={`sidebar ${menu ? 'visible' : ''}`}><div className="brand"><span className="logo"><Activity /></span><div><strong>Minha Saúde</strong><small>Diário pessoal</small></div><button ref={menuClose} className="mobile icon" aria-label="Fechar menu" onClick={() => setMenu(false)}><X /></button></div><nav aria-label="Navegação principal"><button className={view === 'dashboard' ? 'active' : ''} aria-current={view === 'dashboard' ? 'page' : undefined} onClick={() => { setView('dashboard'); setMenu(false); }}>Visão geral</button><div className="navheading">ACOMPANHAMENTO</div>{kinds.map(k => <button key={k} className={view === k ? 'active' : ''} aria-current={view === k ? 'page' : undefined} onClick={() => { setView(k); setMenu(false); }}>{categories[k].label}</button>)}<div className="navheading">ARQUIVOS E REGISTROS</div><button className={view === 'documents' ? 'active' : ''} aria-current={view === 'documents' ? 'page' : undefined} onClick={() => { setView('documents'); setMenu(false); }}>Documentos</button><button className={view === 'history' ? 'active' : ''} aria-current={view === 'history' ? 'page' : undefined} onClick={() => { setView('history'); setMenu(false); }}>Histórico completo</button><button className={view === 'proposals' ? 'active' : ''} aria-current={view === 'proposals' ? 'page' : undefined} onClick={() => { setView('proposals'); setMenu(false); }}>Propostas para revisão</button><button className={view === 'backup' ? 'active' : ''} aria-current={view === 'backup' ? 'page' : undefined} onClick={() => { setView('backup'); setMenu(false); }}>Backup e importação</button></nav><div className="sidebar-foot"><strong>Seu espaço privado</strong><small>Registros na sua conta</small><button className="text-button" onClick={() => void healthClient?.auth.signOut()}><LogOut size={16} /> Sair</button></div></aside>{menu && <button className="overlay" aria-label="Fechar menu" onClick={() => setMenu(false)} />}
    <div className="main"><header><button ref={menuButton} className="mobile icon" aria-label="Abrir menu" aria-controls="main-navigation" aria-expanded={menu} onClick={() => setMenu(true)}><Menu /></button><div className="breadcrumb">Minha Saúde <span>›</span><strong>{view === 'dashboard' ? 'Visão geral' : view === 'history' ? 'Histórico completo' : view === 'documents' ? 'Documentos' : view === 'backup' ? 'Backup e importação' : view === 'proposals' ? 'Propostas para revisão' : categories[view].label}</strong></div><div className="header-actions"><button className="secondary" onClick={() => void refresh()}><RefreshCw size={17} /> Atualizar</button><details className="export-menu"><summary>Exportar</summary><div className="export-popover"><button className="text-button" onClick={()=>downloadText("minha-saude-registros.csv",recordsCsv(records),"text/csv;charset=utf-8")}>Baixar CSV</button><button className="text-button" onClick={()=>downloadText("minha-saude-registros.json",recordsJson(records),"application/json;charset=utf-8")}>Baixar JSON</button><p>Somente registros; não inclui rotinas ou documentos.</p></div></details><button onClick={() => begin()}><Plus size={18} /> Novo registro</button></div></header><main id="content">{error && <div role="alert" className="alert">{error}</div>}{message && <div role="status" className="notice">{message} <button className="text-button" onClick={() => setMessage('')}>Fechar</button></div>}
      {view === 'medication' && healthClient ? <MedicationPanel client={healthClient} onChanged={refresh} records={records} onManual={() => begin(undefined,'medication')} /> :
       view === 'dashboard' ? <Dashboard records={records} onNavigate={setView} onCreate={k=>begin(undefined,k)} onEdit={begin} /> :
       view === 'documents' ? (healthClient ? <DocumentsPanel client={healthClient} onRecordsChanged={refresh}/> : null) :
       view === 'backup' ? (healthClient ? <BackupPanel client={healthClient} onRestored={refresh}/> : null) :
       view === 'proposals' ? (healthClient ? <ProposalPanel client={healthClient} onChanged={refresh}/> : null) : <>
       <div className="page-title"><div><h1>{view === 'history' ? 'Histórico completo' : categories[view].label}</h1><p>Consulte e organize seus registros.</p></div>{view !== 'history' && <button onClick={() => begin(undefined, view)}><Plus size={17} /> Adicionar registro</button>}</div>
       {(view === 'glucose' || view === 'pressure') && <MeasurementChart key={view} records={records} initial={view}/>} {view === 'wellbeing' && <MeasurementChart records={records} initial="weight"/>}
       <section className="card section"><h2>{view === 'history' ? 'Linha do tempo' : 'Registros'}</h2><div className="filters"><label>Buscar<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar registros" /></label>{view === 'history' && <label>Categoria<select value={kindFilter} onChange={e=>setKindFilter(e.target.value as Kind|'all')}><option value="all">Todas</option>{kinds.map(k=><option key={k} value={k}>{categories[k].label}</option>)}</select></label>}<label>Período<select value={period} onChange={e => setPeriod(Number(e.target.value))}><option value={0}>Todos</option><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option></select></label></div>{filtered.length ? filtered.map(r => <article className="record" key={r.id}><div className="record-body"><strong>{categories[r.kind].label}</strong><p>{describe(r)}</p>{r.data.notes && <p>{r.data.notes}</p>}<small>{formatRecordDate(r)}</small></div><div className="record-actions"><button className="text-button" onClick={() => begin(r)}>Editar</button><button className="text-button" disabled={busy} onClick={() => void remove(r)}>Excluir</button></div></article>) : <p className="empty">Nenhum registro encontrado.</p>}</section>
       </>}
    </main></div></div><Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Portal><Dialog.Overlay className="modal-backdrop"/><Dialog.Content className="modal" aria-describedby={undefined}><div className="section-head"><Dialog.Title asChild><h2>{editing ? 'Editar registro' : 'Novo registro'}</h2></Dialog.Title><Dialog.Close asChild><button className="icon" aria-label="Fechar"><X/></button></Dialog.Close></div><form onSubmit={save}>{error && <p role="alert" className="alert">{error}</p>}<label>Tipo<select value={kind} disabled={!!editing} onChange={e => { setKind(e.target.value as Kind); setData({}); }}>{kinds.map(k => <option key={k} value={k}>{categories[k].label}</option>)}</select></label><label>Data e hora<input type={dateOnly ? "date" : "datetime-local"} required value={at} onChange={e => setAt(e.target.value)} /></label>{dateOnly && <p>Hora não informada no registro original.</p>}{categories[kind].fields.map(f => <label key={f.key}>{f.label}{f.required && ' *'}{f.options ? <select required={f.required} value={data[f.key] ?? ''} onChange={e => setData({...data,[f.key]:e.target.value})}><option value="">Selecione</option>{f.options.map(o => <option key={o}>{o}</option>)}</select> : <input type={f.type ?? 'text'} min={f.type === 'number' ? 0 : undefined} step={f.type === 'number' ? 'any' : undefined} required={f.required} value={data[f.key] ?? ''} onChange={e => setData({...data,[f.key]:e.target.value})}/>}</label>)}<label>Observações<textarea value={data.notes ?? ''} onChange={e => setData({...data,notes:e.target.value})}/></label><div className="modal-actions"><Dialog.Close asChild><button type="button" className="secondary">Cancelar</button></Dialog.Close><button disabled={busy}>{busy ? 'Salvando…' : 'Salvar registro'}</button></div></form></Dialog.Content></Dialog.Portal></Dialog.Root></>;
}
