import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionIcon,
  Alert,
  AppShell,
  Badge,
  Box,
  Burger,
  Button,
  Card,
  ColorSwatch,
  Container,
  Divider,
  Group,
  MantineProvider,
  Modal,
  NavLink,
  Paper,
  PasswordInput,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  Activity,
  Bell,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Cloud,
  Download,
  Droplet,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  FolderOpen,
  Footprints,
  HeartPulse,
  LayoutDashboard,
  Moon,
  Palette,
  Pencil,
  Pill,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  categories,
  computeGlucoseStats,
  computePressureStats,
  confirmDoseAtomic,
  createEmptyStore,
  describe,
  exportRecordsToCsv,
  generateIcsForSchedules,
  getDailyDoseStatuses,
  getFortalezaDateKey,
  getFortalezaHHMM,
  getOverdueDosesCount,
  inPeriod,
  kinds,
  makeConfirmationKey,
  newId,
  undoConfirmDoseAtomic,
  type AppStore,
  type DailyDoseItem,
  type HealthDocument,
  type Kind,
  type MedicationSchedule,
  type RecordItem,
} from './domain';
import {
  loadGitConfig,
  loadLocalStore,
  parseImportedJson,
  saveGitConfig,
  saveLocalStore,
  syncWithGitRepo,
  type GitRepoSyncConfig,
} from './storage';
import {
  ACCENT_OPTIONS,
  buildAppTheme,
  getAccentHex,
  loadAppearancePrefs,
  saveAppearancePrefs,
  type AppearancePrefs,
} from './theme';
import './style.css';

const icons: Record<Kind, React.ComponentType<{ size?: number }>> = {
  glucose: Droplet,
  pressure: HeartPulse,
  appointment: CalendarDays,
  exam: FlaskConical,
  exercise: Footprints,
  medication: Pill,
  wellbeing: Moon,
};

const kindColors: Record<Kind, string> = {
  glucose: 'teal',
  pressure: 'blue',
  appointment: 'violet',
  exam: 'indigo',
  exercise: 'green',
  medication: 'pink',
  wellbeing: 'grape',
};

type View = Kind | 'dashboard' | 'documents' | 'history' | 'reports' | 'sync';

const viewLabel = (v: View) =>
  v === 'dashboard'
    ? 'Visão geral'
    : v === 'documents'
      ? 'Documentos'
      : v === 'history'
        ? 'Histórico completo'
        : v === 'reports'
          ? 'Relatórios médicos'
          : v === 'sync'
            ? 'Sincronização e Aparência'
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

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function formatDateKeyLong(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  return dt.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function App() {
  const [store, setStore] = useState<AppStore>(() => createEmptyStore());
  const [gitCfg, setGitCfg] = useState<GitRepoSyncConfig>(() => loadGitConfig());
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearancePrefs());
  const [view, setView] = useState<View>('dashboard');
  const [reportDays, setReportDays] = useState('30');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [navOpened, { toggle: toggleNav, close: closeNav }] = useDisclosure(false);

  const appTheme = useMemo(() => buildAppTheme(prefs.accent), [prefs.accent]);
  const accentHex = useMemo(() => getAccentHex(prefs.accent), [prefs.accent]);

  const updatePrefs = (patch: Partial<AppearancePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveAppearancePrefs(next);
      return next;
    });
  };

  // Data selecionada na Agenda de Medicamentos
  const [agendaDateKey, setAgendaDateKey] = useState(() => getFortalezaDateKey());
  const [nowTick, setNowTick] = useState(() => new Date());

  // Filtros
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState('0');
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

  // Atualiza relógio a cada 30s para manter estados "Sem confirmação" sempre precisos
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Carrega dados locais do IndexedDB ao iniciar
  useEffect(() => {
    void loadLocalStore().then((loaded) => setStore(loaded));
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

  // Lembretes locais (Notification API) em America/Fortaleza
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
    const parsedAt = new Date(at);
    const atIso = Number.isNaN(parsedAt.getTime()) ? iso : parsedAt.toISOString();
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
    setMessage('Registro salvo com sucesso.');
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

  const handleConfirmDose = (item: DailyDoseItem) => {
    const next = confirmDoseAtomic(store, item.schedule, item.dateKey, item.time);
    if (next === store) {
      setMessage('Esta tomada já estava confirmada.');
      return;
    }
    persist(next);
    setMessage(`Tomada de ${item.schedule.name} (${item.time}) confirmada.`);
  };

  const handleUndoDose = (item: DailyDoseItem) => {
    const next = undoConfirmDoseAtomic(store, item.schedule.id, item.dateKey, item.time);
    if (next === store) return;
    persist(next);
    setMessage(`Confirmação de ${item.schedule.name} (${item.time}) desfeita.`);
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
    setMessage('Documento salvo.');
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
  const periodNum = Number(period) || 0;
  const selected = useMemo(
    () =>
      records.filter(
        (r) =>
          (view === 'history' || r.kind === view) &&
          (filter === 'all' || r.kind === filter) &&
          inPeriod(r.at, periodNum) &&
          `${describe(r)} ${r.data.notes ?? ''} ${new Date(r.at).toLocaleString('pt-BR')}`
            .toLowerCase()
            .includes(query.toLowerCase())
      ),
    [records, view, filter, periodNum, query]
  );

  const latest = (kind: Kind) => records.find((r) => r.kind === kind);
  const week = new Date();
  week.setHours(0, 0, 0, 0);
  week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
  const activities = records.filter(
    (r) => r.kind === 'exercise' && new Date(r.at) >= week && new Date(r.at) <= new Date()
  );

  const todayKey = getFortalezaDateKey(nowTick);
  const overdueCount = useMemo(() => getOverdueDosesCount(store, nowTick), [store, nowTick]);
  const agendaDoses = useMemo(
    () => getDailyDoseStatuses(store, agendaDateKey, nowTick),
    [store, agendaDateKey, nowTick]
  );
  const confirmedAgendaCount = agendaDoses.filter((d) => d.status === 'confirmed').length;
  const agendaProgress = agendaDoses.length
    ? Math.round((confirmedAgendaCount / agendaDoses.length) * 100)
    : 0;

  const glucoseSeries = useMemo(
    () =>
      records
        .filter((r) => r.kind === 'glucose' && Number(r.data.value) > 0)
        .slice(0, 14)
        .reverse()
        .map((r) => ({
          label: new Date(r.at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
          value: Number(r.data.value),
        })),
    [records]
  );

  const pressureSeries = useMemo(
    () =>
      records
        .filter(
          (r) =>
            r.kind === 'pressure' &&
            Number(r.data.systolic) > 0 &&
            Number(r.data.diastolic) > 0
        )
        .slice(0, 14)
        .reverse()
        .map((r) => ({
          label: new Date(r.at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
          systolic: Number(r.data.systolic),
          diastolic: Number(r.data.diastolic),
          pulse: Number(r.data.pulse) > 0 ? Number(r.data.pulse) : undefined,
        })),
    [records]
  );

  const reportDaysNum = Number(reportDays) || 0;
  const reportGlucoseStats = useMemo(
    () => computeGlucoseStats(records, reportDaysNum),
    [records, reportDaysNum]
  );
  const reportPressureStats = useMemo(
    () => computePressureStats(records, reportDaysNum),
    [records, reportDaysNum]
  );
  const reportRecords = useMemo(
    () => records.filter((r) => inPeriod(r.at, reportDaysNum)),
    [records, reportDaysNum]
  );
  const dashGlucoseStats = useMemo(() => computeGlucoseStats(records, 30), [records]);

  const navigate = (next: View) => {
    setView(next);
    setFilter('all');
    if (next === 'medication') setAgendaDateKey(getFortalezaDateKey());
    closeNav();
  };

  return (
    <MantineProvider theme={appTheme} forceColorScheme={prefs.colorScheme}>
      <a className="skip-link" href="#content">
        Pular para o conteúdo
      </a>

      <AppShell
        header={{ height: 60 }}
        navbar={{ width: 256, breakpoint: 'sm', collapsed: { mobile: !navOpened } }}
        padding="md"
      >
        <AppShell.Header>
          <Group h="100%" px="md" justify="space-between" wrap="nowrap">
            <Group gap="sm" wrap="nowrap">
              <Burger opened={navOpened} onClick={toggleNav} hiddenFrom="sm" size="sm" aria-label="Menu" />
              <Group gap={6} wrap="nowrap">
                <Text size="sm" c="dimmed" visibleFrom="xs">
                  Minha Saúde
                </Text>
                <Text size="sm" c="dimmed" visibleFrom="xs">
                  ›
                </Text>
                <Text size="sm" fw={600}>
                  {viewLabel(view)}
                </Text>
              </Group>
            </Group>

            <Group gap="xs" wrap="nowrap">
              <Button
                variant="default"
                size="sm"
                leftSection={<RefreshCw size={15} />}
                loading={syncing}
                onClick={() => void handleManualSync()}
              >
                Sincronizar
              </Button>
              <Button size="sm" leftSection={<Plus size={16} />} onClick={() => showForm('glucose')}>
                Novo registro
              </Button>
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Navbar p="md">
          <AppShell.Section>
            <Group gap="sm" mb="md" px={4}>
              <ThemeIcon size={36} radius="md" variant="filled" color="saude">
                <Activity size={20} />
              </ThemeIcon>
              <Box>
                <Text fw={700} size="sm" lh={1.2}>
                  Minha Saúde
                </Text>
                <Text size="xs" c="dimmed">
                  IndexedDB + Git
                </Text>
              </Box>
            </Group>
          </AppShell.Section>

          <AppShell.Section grow style={{ overflowY: 'auto' }}>
            <NavLink
              label="Visão geral"
              leftSection={<LayoutDashboard size={17} />}
              active={view === 'dashboard'}
              onClick={() => navigate('dashboard')}
              style={{ borderRadius: 8 }}
            />

            <Text size="xs" fw={600} c="dimmed" tt="uppercase" mt="md" mb={6} px={10}>
              Acompanhamento
            </Text>
            {kinds.map((k) => {
              const Icon = icons[k];
              return (
                <NavLink
                  key={k}
                  label={categories[k].label}
                  leftSection={<Icon size={17} />}
                  rightSection={
                    k === 'medication' && overdueCount > 0 ? (
                      <Badge size="xs" color="yellow" variant="filled" circle>
                        {overdueCount}
                      </Badge>
                    ) : undefined
                  }
                  active={view === k}
                  onClick={() => navigate(k)}
                  style={{ borderRadius: 8 }}
                />
              );
            })}

            <Text size="xs" fw={600} c="dimmed" tt="uppercase" mt="md" mb={6} px={10}>
              Arquivos e dados
            </Text>
            <NavLink
              label="Relatórios médicos"
              leftSection={<FileText size={17} />}
              active={view === 'reports'}
              onClick={() => navigate('reports')}
              style={{ borderRadius: 8 }}
            />
            <NavLink
              label="Documentos"
              leftSection={<FolderOpen size={17} />}
              active={view === 'documents'}
              onClick={() => navigate('documents')}
              style={{ borderRadius: 8 }}
            />
            <NavLink
              label="Histórico completo"
              leftSection={<ClipboardList size={17} />}
              active={view === 'history'}
              onClick={() => navigate('history')}
              style={{ borderRadius: 8 }}
            />
            <NavLink
              label="Sincronização e Cores"
              leftSection={<Cloud size={17} />}
              active={view === 'sync'}
              onClick={() => navigate('sync')}
              style={{ borderRadius: 8 }}
            />
          </AppShell.Section>

          <AppShell.Section>
            <Divider my="sm" />
            <Box px={6}>
              <Text size="xs" fw={600}>
                {gitCfg.token ? `${gitCfg.owner}/${gitCfg.repo}` : 'Modo local (IndexedDB)'}
              </Text>
              <Text size="xs" c="dimmed" mt={4} lh={1.4}>
                Acompanhamento pessoal. Não substitui orientação médica ou ajuste de doses.
              </Text>
            </Box>
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Main id="content">
          <Container size="lg" px={{ base: 0, sm: 'xs' }}>
            <Stack gap="md">
              {error && (
                <Alert color="red" variant="light" withCloseButton onClose={() => setError('')}>
                  {error}
                </Alert>
              )}
              {message && (
                <Alert color="teal" variant="light" withCloseButton onClose={() => setMessage('')}>
                  {message}
                </Alert>
              )}

              {/* Banner de cobrança ativa de medicamentos (Heurística #1: Visibilidade do status) */}
              {overdueCount > 0 && view !== 'medication' && (
                <Paper
                  withBorder
                  radius="md"
                  p="md"
                  style={{
                    backgroundColor: '#FFFBEB',
                    borderColor: '#FDE68A',
                  }}
                >
                  <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                    <Group gap="sm" wrap="nowrap">
                      <ThemeIcon size={40} radius="md" color="yellow" variant="light">
                        <Bell size={20} color="#B45309" />
                      </ThemeIcon>
                      <Box>
                        <Text fw={700} size="sm" c="#78350F">
                          {overdueCount === 1
                            ? 'Você tem um horário de medicamento sem confirmação'
                            : `Você tem ${overdueCount} horários de medicamentos sem confirmação`}
                        </Text>
                        <Text size="xs" c="#92400E">
                          Abra a agenda para conferir e registrar se já tomou.
                        </Text>
                      </Box>
                    </Group>
                    <Button color="saude" size="sm" onClick={() => navigate('medication')}>
                      Abrir agenda
                    </Button>
                  </Group>
                </Paper>
              )}

              {view === 'dashboard' ? (
                <>
                  <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
                    <Box>
                      <Group gap={6} mb={4}>
                        <CalendarDays size={14} color="#64748b" />
                        <Text size="xs" fw={600} c="dimmed" tt="capitalize">
                          {formatDateKeyLong(todayKey)}
                        </Text>
                      </Group>
                      <Title order={1} size="h2">
                        Cuide da sua saúde, todos os dias.
                      </Title>
                      <Text size="sm" c="dimmed" mt={2}>
                        Organize suas medições, medicamentos e compromissos em um único lugar.
                      </Text>
                    </Box>
                    <Button
                      variant="default"
                      leftSection={<Cloud size={16} />}
                      onClick={() => navigate('sync')}
                    >
                      Sincronizar dispositivos
                    </Button>
                  </Group>

                  <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="md">
                    {(['glucose', 'pressure', 'exercise', 'appointment'] as Kind[]).map((k) => {
                      const Icon = icons[k];
                      const r = latest(k);
                      const pendingCount = records.filter(
                        (x) =>
                          ['appointment', 'exam'].includes(x.kind) &&
                          ['Agendado', 'Pendente'].includes(x.data.status)
                      ).length;
                      const totalMinutes = activities.reduce(
                        (s, x) => s + Number(x.data.duration || 0),
                        0
                      );

                      return (
                        <button
                          key={k}
                          type="button"
                          className="metric-card-btn"
                          onClick={() => navigate(k)}
                        >
                          <Group justify="space-between" mb="sm">
                            <Group gap="xs">
                              <ThemeIcon size={32} radius="md" variant="light" color={kindColors[k]}>
                                <Icon size={17} />
                              </ThemeIcon>
                              <Text size="sm" fw={600} c="dimmed">
                                {k === 'glucose'
                                  ? 'Última glicemia'
                                  : k === 'pressure'
                                    ? 'Última pressão'
                                    : k === 'exercise'
                                      ? 'Atividade na semana'
                                      : 'Compromissos'}
                              </Text>
                            </Group>
                            <ChevronRight size={15} color="#94a3b8" />
                          </Group>

                          <Group align="baseline" gap={6}>
                            <Text size="xl" fw={700} className="tabular-nums">
                              {k === 'exercise'
                                ? totalMinutes
                                : k === 'appointment'
                                  ? pendingCount
                                  : r
                                    ? k === 'glucose'
                                      ? r.data.value
                                      : `${r.data.systolic}/${r.data.diastolic}`
                                    : '—'}
                            </Text>
                            <Text size="xs" c="dimmed" fw={500}>
                              {k === 'exercise'
                                ? 'min'
                                : k === 'appointment'
                                  ? 'pendente(s)'
                                  : k === 'glucose'
                                    ? 'mg/dL'
                                    : 'mmHg'}
                            </Text>
                          </Group>

                          <Text size="xs" c="dimmed" mt={6} lineClamp={1}>
                            {k === 'exercise'
                              ? `${activities.length} atividade(s) registrada(s)`
                              : k === 'appointment'
                                ? 'Consultas e exames a acompanhar'
                                : r
                                  ? `${r.data.context ? r.data.context + ' · ' : ''}${new Date(r.at).toLocaleDateString('pt-BR')}`
                                  : 'Nenhuma medição registrada'}
                          </Text>
                        </button>
                      );
                    })}
                  </SimpleGrid>

                  {/* Registro rápido */}
                  <Paper
                    withBorder
                    radius="md"
                    p="md"
                    style={{ backgroundColor: '#F0FDF9', borderColor: '#CCFBF1' }}
                  >
                    <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                      <Box>
                        <Text fw={700} size="sm">
                          Registro rápido
                        </Text>
                        <Text size="xs" c="dimmed">
                          O que deseja acompanhar hoje?
                        </Text>
                      </Box>
                      <Group gap="xs" wrap="wrap">
                        <Button
                          variant="white"
                          color="dark"
                          size="sm"
                          leftSection={<Droplet size={15} color="#007862" />}
                          rightSection={<Plus size={14} color="#64748b" />}
                          onClick={() => showForm('glucose')}
                          style={{ border: '1px solid #e2e8f0' }}
                        >
                          Glicemia
                        </Button>
                        <Button
                          variant="white"
                          color="dark"
                          size="sm"
                          leftSection={<HeartPulse size={15} color="#2563eb" />}
                          rightSection={<Plus size={14} color="#64748b" />}
                          onClick={() => showForm('pressure')}
                          style={{ border: '1px solid #e2e8f0' }}
                        >
                          Pressão
                        </Button>
                        <Button
                          variant="white"
                          color="dark"
                          size="sm"
                          leftSection={<Footprints size={15} color="#16a34a" />}
                          rightSection={<Plus size={14} color="#64748b" />}
                          onClick={() => showForm('exercise')}
                          style={{ border: '1px solid #e2e8f0' }}
                        >
                          Atividade
                        </Button>
                        <Button
                          variant="white"
                          color="dark"
                          size="sm"
                          leftSection={<Pill size={15} color="#db2777" />}
                          rightSection={<Clock size={14} color="#64748b" />}
                          onClick={() => navigate('medication')}
                          style={{ border: '1px solid #e2e8f0' }}
                        >
                          Medicamentos
                        </Button>
                      </Group>
                    </Group>
                  </Paper>

                  {glucoseSeries.length >= 2 && (
                    <Card>
                      <Group justify="space-between" mb="xs" wrap="wrap" gap="xs">
                        <Title order={3} size="h4">
                          Tendência de glicemia (mg/dL)
                        </Title>
                        <Badge variant="light" color="teal" size="sm">
                          Faixa-alvo: 70–180 mg/dL
                        </Badge>
                      </Group>
                      <AccessibleSparkline
                        points={glucoseSeries}
                        unit="mg/dL"
                        accentHex={accentHex}
                        targetMin={70}
                        targetMax={180}
                      />
                      {dashGlucoseStats.count > 0 && (
                        <Box mt="sm">
                          <Group justify="space-between" mb={4}>
                            <Text size="xs" c="dimmed">
                              Tempo na faixa (últimos 30 dias · {dashGlucoseStats.count} medições)
                            </Text>
                            <Text size="xs" fw={600} className="tabular-nums">
                              {dashGlucoseStats.inRangePct}% na faixa
                            </Text>
                          </Group>
                          <Progress.Root size="md" radius="xl">
                            {dashGlucoseStats.belowPct > 0 && (
                              <Tooltip label={`Abaixo (<70): ${dashGlucoseStats.belowPct}%`}>
                                <Progress.Section value={dashGlucoseStats.belowPct} color="red" />
                              </Tooltip>
                            )}
                            {dashGlucoseStats.inRangePct > 0 && (
                              <Tooltip label={`Na faixa (70–180): ${dashGlucoseStats.inRangePct}%`}>
                                <Progress.Section value={dashGlucoseStats.inRangePct} color="teal" />
                              </Tooltip>
                            )}
                            {dashGlucoseStats.abovePct > 0 && (
                              <Tooltip label={`Acima (>180): ${dashGlucoseStats.abovePct}%`}>
                                <Progress.Section value={dashGlucoseStats.abovePct} color="yellow" />
                              </Tooltip>
                            )}
                          </Progress.Root>
                        </Box>
                      )}
                    </Card>
                  )}

                  {pressureSeries.length >= 2 && (
                    <Card>
                      <Group justify="space-between" mb="xs" wrap="wrap" gap="xs">
                        <Title order={3} size="h4">
                          Mapa de pressão arterial (mmHg)
                        </Title>
                        <Badge variant="light" color="blue" size="sm">
                          Referência: 120/80 mmHg
                        </Badge>
                      </Group>
                      <PressureTrendChart points={pressureSeries} />
                    </Card>
                  )}

                  <Card>
                    <Group justify="space-between" mb="md">
                      <Box>
                        <Title order={3} size="h4">
                          Últimos registros
                        </Title>
                        <Text size="xs" c="dimmed">
                          Seu acompanhamento recente
                        </Text>
                      </Box>
                      <Button variant="subtle" size="xs" onClick={() => navigate('history')}>
                        Ver histórico →
                      </Button>
                    </Group>
                    <RecordList items={records.slice(0, 5)} edit={showForm} remove={removeRecord} />
                  </Card>
                </>
              ) : view === 'medication' ? (
                <>
                  {/* Agenda de hoje (idêntica à referência visual) */}
                  <Card>
                    <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm" mb="md">
                      <Box>
                        <Title order={2} size="h3">
                          {agendaDateKey === todayKey ? 'Agenda de hoje' : 'Agenda do dia'}
                        </Title>
                        <Text size="xs" c="dimmed" mt={2}>
                          {formatDateKeyLong(agendaDateKey)} · horário de Fortaleza
                        </Text>
                      </Box>

                      <Group gap={6} wrap="nowrap">
                        <Tooltip label="Dia anterior">
                          <ActionIcon
                            variant="default"
                            size="lg"
                            aria-label="Dia anterior"
                            onClick={() => setAgendaDateKey((d) => shiftDateKey(d, -1))}
                          >
                            <ChevronLeft size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <TextInput
                          type="date"
                          size="sm"
                          value={agendaDateKey}
                          onChange={(e) => {
                            if (e.currentTarget.value) setAgendaDateKey(e.currentTarget.value);
                          }}
                          aria-label="Selecionar data da agenda"
                          styles={{ input: { width: 150, textAlign: 'center' } }}
                        />
                        <Tooltip label="Próximo dia">
                          <ActionIcon
                            variant="default"
                            size="lg"
                            aria-label="Próximo dia"
                            onClick={() => setAgendaDateKey((d) => shiftDateKey(d, 1))}
                          >
                            <ChevronRight size={16} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </Group>

                    {agendaDoses.length > 0 ? (
                      <>
                        <Paper
                          withBorder
                          radius="md"
                          p="sm"
                          mb="md"
                          style={{ backgroundColor: '#F8FAFC' }}
                        >
                          <Group justify="space-between" mb={6}>
                            <Text size="sm" fw={600} className="tabular-nums">
                              {confirmedAgendaCount} de {agendaDoses.length} confirmadas
                            </Text>
                            <Text size="sm" c="dimmed" fw={600} className="tabular-nums">
                              {agendaProgress}%
                            </Text>
                          </Group>
                          <Progress value={agendaProgress} color="saude" size="sm" radius="xl" />
                        </Paper>

                        <Box>
                          {agendaDoses.map((d) => (
                            <div className="dose-row" key={d.key}>
                              <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                                <Group gap="md" wrap="nowrap">
                                  <Group gap={6} wrap="nowrap" style={{ minWidth: 72 }}>
                                    <Clock size={15} color="#64748b" />
                                    <Text fw={700} size="sm" className="tabular-nums">
                                      {d.time}
                                    </Text>
                                  </Group>
                                  <ThemeIcon size={36} radius="md" variant="light" color="pink">
                                    <Pill size={18} />
                                  </ThemeIcon>
                                  <Box>
                                    <Text fw={700} size="sm">
                                      {d.schedule.name}
                                    </Text>
                                    <Text size="xs" c="dimmed">
                                      {d.schedule.dose || 'Dose conforme prescrição'}
                                    </Text>
                                    {d.status === 'confirmed' && d.confirmedTimeLabel && (
                                      <Text size="xs" c="dimmed" className="tabular-nums">
                                        Confirmado às {d.confirmedTimeLabel}
                                      </Text>
                                    )}
                                  </Box>
                                </Group>

                                <Group gap="xs" wrap="nowrap">
                                  {d.status === 'confirmed' ? (
                                    <>
                                      <Badge
                                        color="teal"
                                        variant="light"
                                        size="lg"
                                        radius="sm"
                                        leftSection={<CheckCircle2 size={14} />}
                                      >
                                        Tomado
                                      </Badge>
                                      <Button
                                        variant="default"
                                        size="xs"
                                        onClick={() => handleUndoDose(d)}
                                      >
                                        Desfazer
                                      </Button>
                                    </>
                                  ) : d.status === 'overdue' ? (
                                    <>
                                      <Badge
                                        color="yellow"
                                        variant="light"
                                        size="lg"
                                        radius="sm"
                                        leftSection={<Bell size={14} />}
                                        styles={{ root: { color: '#92400E', backgroundColor: '#FEF3C7' } }}
                                      >
                                        Sem confirmação
                                      </Badge>
                                      <Button
                                        color="saude"
                                        size="xs"
                                        leftSection={<Check size={14} />}
                                        onClick={() => handleConfirmDose(d)}
                                      >
                                        Já tomei
                                      </Button>
                                    </>
                                  ) : (
                                    <>
                                      <Badge
                                        color="gray"
                                        variant="light"
                                        size="lg"
                                        radius="sm"
                                        leftSection={<Clock size={14} />}
                                      >
                                        Agendado
                                      </Badge>
                                      <Button
                                        variant="default"
                                        size="xs"
                                        leftSection={<Check size={14} />}
                                        onClick={() => handleConfirmDose(d)}
                                      >
                                        Já tomei
                                      </Button>
                                    </>
                                  )}
                                </Group>
                              </Group>
                            </div>
                          ))}
                        </Box>
                      </>
                    ) : (
                      <Text size="sm" c="dimmed" ta="center" py="lg">
                        Nenhuma rotina de medicamento ativa cadastrada. Adicione sua primeira rotina
                        abaixo para receber lembretes e acompanhar a agenda diária.
                      </Text>
                    )}
                  </Card>

                  {/* Gerenciamento de rotinas + notificações / ICS */}
                  <Card>
                    <Group justify="space-between" align="center" wrap="wrap" gap="sm" mb="md">
                      <Box>
                        <Title order={3} size="h4">
                          Rotinas cadastradas
                        </Title>
                        <Text size="xs" c="dimmed">
                          Horários em America/Fortaleza · ausência de confirmação não significa que não
                          tomou.
                        </Text>
                      </Box>
                      <Group gap="xs" wrap="wrap">
                        <Button
                          variant="default"
                          size="xs"
                          leftSection={<Bell size={14} />}
                          onClick={() => void requestNotifications()}
                        >
                          Ativar notificações
                        </Button>
                        <Button
                          variant="default"
                          size="xs"
                          leftSection={<CalendarPlus size={14} />}
                          disabled={store.schedules.length === 0}
                          onClick={() =>
                            downloadFile(
                              'minha-saude-medicamentos.ics',
                              generateIcsForSchedules(store.schedules),
                              'text/calendar'
                            )
                          }
                        >
                          Exportar .ics (alarme)
                        </Button>
                        <Button
                          size="xs"
                          leftSection={<Plus size={14} />}
                          onClick={() => setSchedOpen(true)}
                        >
                          Nova rotina
                        </Button>
                      </Group>
                    </Group>

                    {store.schedules.length > 0 ? (
                      <Stack gap="xs">
                        {store.schedules.map((s) => (
                          <Paper key={s.id} withBorder radius="md" p="sm">
                            <Group justify="space-between" wrap="wrap" gap="sm">
                              <Box>
                                <Group gap="xs">
                                  <Text fw={600} size="sm">
                                    {s.name}
                                  </Text>
                                  <Badge size="xs" color={s.active ? 'teal' : 'gray'} variant="light">
                                    {s.active ? 'Ativa' : 'Pausada'}
                                  </Badge>
                                </Group>
                                <Text size="xs" c="dimmed">
                                  {s.dose ? `${s.dose} · ` : ''}Horários: {s.times.join(', ')}
                                </Text>
                                {s.notes && (
                                  <Text size="xs" c="dimmed" mt={2}>
                                    {s.notes}
                                  </Text>
                                )}
                              </Box>
                              <Group gap="xs">
                                <Button
                                  variant="default"
                                  size="xs"
                                  onClick={() => toggleSchedule(s)}
                                >
                                  {s.active ? 'Pausar' : 'Ativar'}
                                </Button>
                                <ActionIcon
                                  variant="subtle"
                                  color="red"
                                  aria-label={`Remover ${s.name}`}
                                  onClick={() => removeSchedule(s)}
                                >
                                  <Trash2 size={16} />
                                </ActionIcon>
                              </Group>
                            </Group>
                          </Paper>
                        ))}
                      </Stack>
                    ) : (
                      <Text size="sm" c="dimmed">
                        Nenhuma rotina cadastrada ainda.
                      </Text>
                    )}
                  </Card>

                  {/* Histórico de medicamentos */}
                  <Card>
                    <Group justify="space-between" mb="md">
                      <Title order={3} size="h4">
                        Histórico de medicamentos
                      </Title>
                      <Button
                        variant="default"
                        size="xs"
                        leftSection={<Plus size={14} />}
                        onClick={() => showForm('medication')}
                      >
                        Registro avulso
                      </Button>
                    </Group>
                    <RecordList items={selected} edit={showForm} remove={removeRecord} />
                  </Card>
                </>
              ) : view === 'reports' ? (
                <>
                  <Group justify="space-between" align="center" wrap="wrap" gap="sm" className="no-print">
                    <Box>
                      <Title order={2} size="h3">
                        Relatório para Consulta Médica
                      </Title>
                      <Text size="sm" c="dimmed">
                        Inspirado no Nightscout Reports · pronto para salvar em PDF (A4) ou exportar CSV.
                      </Text>
                    </Box>
                    <Group gap="xs" wrap="wrap">
                      <Select
                        size="sm"
                        value={reportDays}
                        onChange={(val) => setReportDays(val ?? '30')}
                        data={[
                          { value: '7', label: 'Últimos 7 dias' },
                          { value: '14', label: 'Últimos 14 dias' },
                          { value: '30', label: 'Últimos 30 dias' },
                          { value: '90', label: 'Últimos 90 dias' },
                          { value: '0', label: 'Todo o período' },
                        ]}
                        styles={{ input: { width: 170 } }}
                      />
                      <Button
                        variant="default"
                        size="sm"
                        leftSection={<FileSpreadsheet size={15} />}
                        onClick={() =>
                          downloadFile(
                            `minha-saude-relatorio-${getFortalezaDateKey()}.csv`,
                            exportRecordsToCsv(records, reportDaysNum),
                            'text/csv;charset=utf-8'
                          )
                        }
                      >
                        Exportar CSV
                      </Button>
                      <Button
                        size="sm"
                        leftSection={<Printer size={15} />}
                        onClick={() => window.print()}
                      >
                        Imprimir / Salvar PDF
                      </Button>
                    </Group>
                  </Group>

                  <Card className="print-avoid-break">
                    <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
                      <Box>
                        <Title order={2} size="h3">
                          Minha Saúde — Resumo Clínico Pessoal
                        </Title>
                        <Text size="xs" c="dimmed" mt={2}>
                          Período:{' '}
                          <strong>
                            {reportDaysNum === 0 ? 'Todo o histórico' : `Últimos ${reportDaysNum} dias`}
                          </strong>{' '}
                          · Gerado em {formatDateKeyLong(todayKey)} (America/Fortaleza)
                        </Text>
                      </Box>
                      <Badge variant="outline" color="gray">
                        {reportRecords.length} registro(s) no período
                      </Badge>
                    </Group>
                    <Text size="xs" c="dimmed" mt="xs">
                      Relatório meramente descritivo dos registros pessoais. Não substitui avaliação
                      médica, diagnóstico ou ajuste de medicação.
                    </Text>
                  </Card>

                  <Card className="print-avoid-break">
                    <Title order={3} size="h4" mb="sm">
                      1. Glicemia (Faixa-alvo 70–180 mg/dL)
                    </Title>
                    {reportGlucoseStats.count > 0 ? (
                      <Stack gap="sm">
                        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
                          <Paper withBorder p="sm" radius="md">
                            <Text size="xs" c="dimmed">Média geral</Text>
                            <Text size="lg" fw={700} className="tabular-nums">
                              {reportGlucoseStats.avg} mg/dL
                            </Text>
                          </Paper>
                          <Paper withBorder p="sm" radius="md">
                            <Text size="xs" c="dimmed">Na faixa (70–180)</Text>
                            <Text size="lg" fw={700} c="teal" className="tabular-nums">
                              {reportGlucoseStats.inRangePct}%
                            </Text>
                          </Paper>
                          <Paper withBorder p="sm" radius="md">
                            <Text size="xs" c="dimmed">Mín / Máx</Text>
                            <Text size="lg" fw={700} className="tabular-nums">
                              {reportGlucoseStats.min} / {reportGlucoseStats.max}
                            </Text>
                          </Paper>
                          <Paper withBorder p="sm" radius="md">
                            <Text size="xs" c="dimmed">Variabilidade (DP)</Text>
                            <Text size="lg" fw={700} className="tabular-nums">
                              ±{reportGlucoseStats.stdDev} mg/dL
                            </Text>
                          </Paper>
                        </SimpleGrid>

                        <Group gap="md" wrap="wrap">
                          <Text size="xs" c="dimmed" className="tabular-nums">
                            Abaixo (&lt;70): <strong>{reportGlucoseStats.belowPct}%</strong> ({reportGlucoseStats.belowCount}) ·
                            Na faixa: <strong>{reportGlucoseStats.inRangePct}%</strong> ({reportGlucoseStats.inRangeCount}) ·
                            Acima (&gt;180): <strong>{reportGlucoseStats.abovePct}%</strong> ({reportGlucoseStats.aboveCount})
                          </Text>
                          {reportGlucoseStats.fastingAvg !== null && (
                            <Text size="xs" c="dimmed" className="tabular-nums">
                              Média em jejum: <strong>{reportGlucoseStats.fastingAvg} mg/dL</strong>
                            </Text>
                          )}
                        </Group>

                        {glucoseSeries.length >= 2 && (
                          <AccessibleSparkline
                            points={glucoseSeries}
                            unit="mg/dL"
                            accentHex={accentHex}
                            targetMin={70}
                            targetMax={180}
                          />
                        )}
                      </Stack>
                    ) : (
                      <Text size="sm" c="dimmed">
                        Nenhuma medição de glicemia registrada neste período.
                      </Text>
                    )}
                  </Card>

                  <Card className="print-avoid-break">
                    <Title order={3} size="h4" mb="sm">
                      2. Mapa de Pressão Arterial (mmHg)
                    </Title>
                    {reportPressureStats.count > 0 ? (
                      <Stack gap="sm">
                        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
                          <Paper withBorder p="sm" radius="md">
                            <Text size="xs" c="dimmed">Média SIS / DIA</Text>
                            <Text size="lg" fw={700} className="tabular-nums">
                              {reportPressureStats.avgSystolic}/{reportPressureStats.avgDiastolic} mmHg
                            </Text>
                          </Paper>
                          <Paper withBorder p="sm" radius="md">
                            <Text size="xs" c="dimmed">Sistólica (mín–máx)</Text>
                            <Text size="lg" fw={700} className="tabular-nums">
                              {reportPressureStats.minSystolic}–{reportPressureStats.maxSystolic}
                            </Text>
                          </Paper>
                          <Paper withBorder p="sm" radius="md">
                            <Text size="xs" c="dimmed">Diastólica (mín–máx)</Text>
                            <Text size="lg" fw={700} className="tabular-nums">
                              {reportPressureStats.minDiastolic}–{reportPressureStats.maxDiastolic}
                            </Text>
                          </Paper>
                          <Paper withBorder p="sm" radius="md">
                            <Text size="xs" c="dimmed">Pulso médio</Text>
                            <Text size="lg" fw={700} className="tabular-nums">
                              {reportPressureStats.avgPulse ? `${reportPressureStats.avgPulse} bpm` : '—'}
                            </Text>
                          </Paper>
                        </SimpleGrid>

                        {pressureSeries.length >= 2 && <PressureTrendChart points={pressureSeries} />}
                      </Stack>
                    ) : (
                      <Text size="sm" c="dimmed">
                        Nenhuma medição de pressão arterial registrada neste período.
                      </Text>
                    )}
                  </Card>

                  <Card className="print-avoid-break">
                    <Title order={3} size="h4" mb="sm">
                      3. Medicamentos em Uso ({store.schedules.filter((s) => s.active).length} rotina(s) ativa(s))
                    </Title>
                    {store.schedules.filter((s) => s.active).length > 0 ? (
                      <Stack gap={6}>
                        {store.schedules
                          .filter((s) => s.active)
                          .map((s) => (
                            <Text key={s.id} size="sm">
                              • <strong>{s.name}</strong> {s.dose ? `(${s.dose})` : ''} — Horários:{' '}
                              <span className="tabular-nums">{s.times.join(', ')}</span>
                            </Text>
                          ))}
                      </Stack>
                    ) : (
                      <Text size="sm" c="dimmed">
                        Nenhuma rotina de medicamento ativa cadastrada.
                      </Text>
                    )}
                  </Card>

                  <Card>
                    <Title order={3} size="h4" mb="sm">
                      4. Registros Cronológicos ({reportRecords.length})
                    </Title>
                    {reportRecords.length > 0 ? (
                      <Box style={{ overflowX: 'auto' }}>
                        <table className="report-table">
                          <thead>
                            <tr>
                              <th>Data / Hora</th>
                              <th>Categoria</th>
                              <th>Detalhes</th>
                              <th>Observações</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reportRecords.slice(0, 120).map((r) => (
                              <tr key={r.id}>
                                <td className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                                  {new Date(r.at).toLocaleString('pt-BR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </td>
                                <td>{categories[r.kind].label}</td>
                                <td>{describe(r)}</td>
                                <td>{r.data.notes || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </Box>
                    ) : (
                      <Text size="sm" c="dimmed">
                        Nenhum registro no período selecionado.
                      </Text>
                    )}
                  </Card>
                </>
              ) : view === 'sync' ? (
                <>
                  <Box>
                    <Title order={2} size="h3">
                      Sincronização e Aparência
                    </Title>
                    <Text size="sm" c="dimmed">
                      Personalize as cores do aplicativo e configure a sincronização particionada no Git.
                    </Text>
                  </Box>

                  <Card>
                    <Group gap="xs" mb={4}>
                      <Palette size={18} />
                      <Title order={3} size="h4">
                        Aparência e Cores
                      </Title>
                    </Group>
                    <Text size="sm" c="dimmed" mb="md">
                      Escolha a cor principal e o modo claro ou escuro (salvo apenas neste dispositivo).
                    </Text>

                    <Stack gap="md">
                      <Box>
                        <Text size="xs" fw={600} c="dimmed" mb={8}>
                          Cor principal
                        </Text>
                        <Group gap="sm" wrap="wrap">
                          {ACCENT_OPTIONS.map((opt) => (
                            <Button
                              key={opt.key}
                              variant={prefs.accent === opt.key ? 'filled' : 'default'}
                              size="xs"
                              leftSection={<ColorSwatch color={opt.hex} size={14} />}
                              onClick={() => updatePrefs({ accent: opt.key })}
                            >
                              {opt.label}
                            </Button>
                          ))}
                        </Group>
                      </Box>

                      <Box>
                        <Text size="xs" fw={600} c="dimmed" mb={8}>
                          Tema
                        </Text>
                        <SegmentedControl
                          value={prefs.colorScheme}
                          onChange={(val) => updatePrefs({ colorScheme: val as 'light' | 'dark' })}
                          data={[
                            {
                              value: 'light',
                              label: (
                                <Group gap={6} justify="center">
                                  <Sun size={14} />
                                  <span>Claro</span>
                                </Group>
                              ),
                            },
                            {
                              value: 'dark',
                              label: (
                                <Group gap={6} justify="center">
                                  <Moon size={14} />
                                  <span>Escuro</span>
                                </Group>
                              ),
                            },
                          ]}
                        />
                      </Box>
                    </Stack>
                  </Card>

                  <Card>
                    <Title order={3} size="h4" mb={4}>
                      1. Backup e Transferência Manual (JSON)
                    </Title>
                    <Text size="sm" c="dimmed" mb="md">
                      Exporte tudo em um arquivo <code>.json</code> ou importe backups antigos (aceita
                      tanto <code>records</code> quanto <code>registros</code>). A importação faz merge
                      sem duplicar.
                    </Text>
                    <Group gap="sm">
                      <Button
                        leftSection={<Download size={16} />}
                        onClick={() =>
                          downloadFile(
                            `minha-saude-backup-${getFortalezaDateKey()}.json`,
                            JSON.stringify(store, null, 2)
                          )
                        }
                      >
                        Exportar JSON ({records.length} registros)
                      </Button>
                      <Button
                        variant="default"
                        leftSection={<Upload size={16} />}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Importar / Mesclar JSON
                      </Button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json,.json"
                        style={{ display: 'none' }}
                        onChange={handleImportFile}
                      />
                    </Group>
                  </Card>

                  <Card>
                    <Title order={3} size="h4" mb={4}>
                      2. Sincronização Automática no Repositório Git (Particionada por Mês)
                    </Title>
                    <Text size="sm" c="dimmed" mb="md">
                      Salva seus dados na pasta <code>data/</code> do repositório (
                      <code>data/meta.json</code> e <code>data/records/AAAA-MM.json</code>). Cada
                      atualização envia apenas o mês alterado.
                    </Text>
                    <Stack gap="sm">
                      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
                        <TextInput
                          label="Proprietário (GitHub)"
                          value={gitCfg.owner}
                          placeholder="franciscojcardoso"
                          onChange={(e) => {
                            const next = { ...gitCfg, owner: e.currentTarget.value };
                            setGitCfg(next);
                            saveGitConfig(next);
                          }}
                        />
                        <TextInput
                          label="Repositório"
                          value={gitCfg.repo}
                          placeholder="minha-saude"
                          onChange={(e) => {
                            const next = { ...gitCfg, repo: e.currentTarget.value };
                            setGitCfg(next);
                            saveGitConfig(next);
                          }}
                        />
                        <TextInput
                          label="Branch"
                          value={gitCfg.branch}
                          placeholder="main"
                          onChange={(e) => {
                            const next = { ...gitCfg, branch: e.currentTarget.value };
                            setGitCfg(next);
                            saveGitConfig(next);
                          }}
                        />
                      </SimpleGrid>

                      <PasswordInput
                        label="GitHub Fine-Grained Token (permissão Contents: Read and write)"
                        placeholder="github_pat_..."
                        value={gitCfg.token}
                        onChange={(e) => {
                          const next = { ...gitCfg, token: e.currentTarget.value };
                          setGitCfg(next);
                          saveGitConfig(next);
                        }}
                      />

                      {gitCfg.lastSyncAt && (
                        <Text size="xs" c="dimmed">
                          Última sincronização:{' '}
                          <strong>{new Date(gitCfg.lastSyncAt).toLocaleString('pt-BR')}</strong>
                        </Text>
                      )}

                      <Group mt="xs">
                        <Button
                          leftSection={<RefreshCw size={16} />}
                          loading={syncing}
                          disabled={!gitCfg.token}
                          onClick={() => void handleManualSync()}
                        >
                          Sincronizar agora
                        </Button>
                      </Group>
                    </Stack>
                  </Card>
                </>
              ) : view === 'documents' ? (
                <>
                  <Group justify="space-between" align="center">
                    <Box>
                      <Title order={2} size="h3">
                        Documentos e Laudos
                      </Title>
                      <Text size="sm" c="dimmed">
                        Guarde resumos de receitas, exames e laudos junto ao seu histórico.
                      </Text>
                    </Box>
                    <Button leftSection={<Plus size={16} />} onClick={() => setDocOpen(true)}>
                      Novo documento
                    </Button>
                  </Group>

                  <Card>
                    {store.documents.length ? (
                      <Stack gap="xs">
                        {store.documents.map((d) => (
                          <Paper key={d.id} withBorder radius="md" p="sm">
                            <Group justify="space-between" align="flex-start">
                              <Group gap="sm" align="flex-start">
                                <ThemeIcon size={36} radius="md" variant="light" color="indigo">
                                  <FolderOpen size={18} />
                                </ThemeIcon>
                                <Box>
                                  <Group gap="xs">
                                    <Badge size="xs" variant="light">
                                      {d.category}
                                    </Badge>
                                    <Text fw={600} size="sm">
                                      {d.title}
                                    </Text>
                                  </Group>
                                  {d.summary && (
                                    <Text size="xs" c="dimmed" mt={4}>
                                      {d.summary}
                                    </Text>
                                  )}
                                  <Text size="xs" c="dimmed" mt={2}>
                                    {d.date}
                                  </Text>
                                </Box>
                              </Group>
                              <ActionIcon
                                variant="subtle"
                                color="red"
                                aria-label={`Excluir ${d.title}`}
                                onClick={() => removeDocument(d)}
                              >
                                <Trash2 size={16} />
                              </ActionIcon>
                            </Group>
                          </Paper>
                        ))}
                      </Stack>
                    ) : (
                      <Text size="sm" c="dimmed" ta="center" py="lg">
                        Nenhum documento cadastrado ainda.
                      </Text>
                    )}
                  </Card>
                </>
              ) : (
                <>
                  <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                    <Box>
                      <Title order={2} size="h3">
                        {viewLabel(view)}
                      </Title>
                      <Text size="sm" c="dimmed">
                        {selected.length} registro(s) encontrado(s)
                      </Text>
                    </Box>
                    {view !== 'history' && (
                      <Button leftSection={<Plus size={16} />} onClick={() => showForm(view)}>
                        Novo em {categories[view].label}
                      </Button>
                    )}
                  </Group>

                  {view === 'pressure' && (
                    <Card>
                      <Group justify="space-between" mb="xs" wrap="wrap" gap="xs">
                        <Title order={3} size="h4">
                          Mapa de pressão arterial (mmHg)
                        </Title>
                        <Badge variant="light" color="blue" size="sm">
                          Referência: 120/80 mmHg
                        </Badge>
                      </Group>
                      {pressureSeries.length >= 2 ? (
                        <PressureTrendChart points={pressureSeries} />
                      ) : (
                        <Group justify="space-between" align="center" wrap="wrap" gap="sm" py="xs">
                          <Text size="sm" c="dimmed">
                            Adicione pelo menos 2 medições de pressão arterial para visualizar o
                            gráfico de evolução (Sistólica × Diastólica).
                          </Text>
                          <Button
                            size="xs"
                            variant="light"
                            leftSection={<Plus size={14} />}
                            onClick={() => showForm('pressure')}
                          >
                            Registrar pressão
                          </Button>
                        </Group>
                      )}
                    </Card>
                  )}

                  {view === 'glucose' && glucoseSeries.length >= 2 && (
                    <Card>
                      <Group justify="space-between" mb="xs" wrap="wrap" gap="xs">
                        <Title order={3} size="h4">
                          Tendência de glicemia (mg/dL)
                        </Title>
                        <Badge variant="light" color="teal" size="sm">
                          Faixa-alvo: 70–180 mg/dL
                        </Badge>
                      </Group>
                      <AccessibleSparkline
                        points={glucoseSeries}
                        unit="mg/dL"
                        accentHex={accentHex}
                        targetMin={70}
                        targetMax={180}
                      />
                    </Card>
                  )}

                  <Card>
                    <SimpleGrid cols={{ base: 1, sm: view === 'history' ? 3 : 2 }} spacing="sm" mb="md">
                      <TextInput
                        placeholder="Buscar registros…"
                        leftSection={<Search size={15} />}
                        value={query}
                        onChange={(e) => setQuery(e.currentTarget.value)}
                      />
                      <Select
                        value={period}
                        onChange={(val) => setPeriod(val ?? '0')}
                        data={[
                          { value: '0', label: 'Todo o período' },
                          { value: '7', label: 'Últimos 7 dias' },
                          { value: '30', label: 'Últimos 30 dias' },
                          { value: '90', label: 'Últimos 90 dias' },
                        ]}
                      />
                      {view === 'history' && (
                        <Select
                          value={filter}
                          onChange={(val) => setFilter(val ?? 'all')}
                          data={[
                            { value: 'all', label: 'Todas as categorias' },
                            ...kinds.map((k) => ({ value: k, label: categories[k].label })),
                          ]}
                        />
                      )}
                    </SimpleGrid>

                    <RecordList items={selected} edit={showForm} remove={removeRecord} />
                  </Card>
                </>
              )}
            </Stack>
          </Container>
        </AppShell.Main>
      </AppShell>

      {/* Modal: Novo / Editar Registro */}
      <Modal
        opened={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Editar registro' : 'Novo registro de saúde'}
        size="md"
      >
        <form onSubmit={saveRecord}>
          <Stack gap="sm">
            <Select
              label="Categoria"
              value={formKind}
              onChange={(val) => {
                if (val) {
                  setFormKind(val as Kind);
                  setData({});
                }
              }}
              data={kinds.map((k) => ({ value: k, label: categories[k].label }))}
            />

            <TextInput
              label="Data e hora"
              type="datetime-local"
              required
              value={at}
              onChange={(e) => setAt(e.currentTarget.value)}
            />

            {categories[formKind].fields.map((f) =>
              f.options ? (
                <Select
                  key={f.key}
                  label={f.label}
                  required={f.required}
                  placeholder="Selecione…"
                  value={data[f.key] || null}
                  onChange={(val) => setData((prev) => ({ ...prev, [f.key]: val ?? '' }))}
                  data={f.options}
                />
              ) : (
                <TextInput
                  key={f.key}
                  label={f.label}
                  type={f.type || 'text'}
                  required={f.required}
                  value={data[f.key] ?? ''}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    setData((prev) => ({ ...prev, [f.key]: val }));
                  }}
                />
              )
            )}

            <Textarea
              label="Observações"
              minRows={2}
              value={data.notes ?? ''}
              onChange={(e) => {
                const val = e.currentTarget.value;
                setData((prev) => ({ ...prev, notes: val }));
              }}
            />

            <Group justify="flex-end" mt="sm">
              <Button variant="default" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Salvar</Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      {/* Modal: Nova Rotina de Medicamento */}
      <Modal
        opened={schedOpen}
        onClose={() => setSchedOpen(false)}
        title="Nova rotina de medicamento"
        size="md"
      >
        <form onSubmit={saveSchedule}>
          <Stack gap="sm">
            <TextInput
              label="Medicamento"
              placeholder="Ex: Glifage XR"
              required
              value={schedName}
              onChange={(e) => setSchedName(e.currentTarget.value)}
            />
            <TextInput
              label="Dose"
              placeholder="Ex: 500 mg — 2 comprimidos"
              value={schedDose}
              onChange={(e) => setSchedDose(e.currentTarget.value)}
            />
            <TextInput
              label="Horários (HH:MM separados por vírgula · America/Fortaleza)"
              placeholder="08:00, 20:00"
              required
              value={schedTimes}
              onChange={(e) => setSchedTimes(e.currentTarget.value)}
            />
            <Textarea
              label="Observações"
              minRows={2}
              value={schedNotes}
              onChange={(e) => setSchedNotes(e.currentTarget.value)}
            />
            <Group justify="flex-end" mt="sm">
              <Button variant="default" onClick={() => setSchedOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Salvar rotina</Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      {/* Modal: Novo Documento */}
      <Modal
        opened={docOpen}
        onClose={() => setDocOpen(false)}
        title="Novo documento / laudo"
        size="md"
      >
        <form onSubmit={saveDocument}>
          <Stack gap="sm">
            <TextInput
              label="Título"
              placeholder="Ex: Hemograma completo"
              required
              value={docTitle}
              onChange={(e) => setDocTitle(e.currentTarget.value)}
            />
            <Select
              label="Categoria"
              value={docCat}
              onChange={(val) => {
                if (val) setDocCat(val as HealthDocument['category']);
              }}
              data={['Receita', 'Exame', 'Laudo', 'Vacina', 'Outro']}
            />
            <TextInput
              label="Data"
              type="date"
              value={docDate}
              onChange={(e) => setDocDate(e.currentTarget.value)}
            />
            <Textarea
              label="Resumo / observações"
              minRows={3}
              value={docSummary}
              onChange={(e) => setDocSummary(e.currentTarget.value)}
            />
            <Group justify="flex-end" mt="sm">
              <Button variant="default" onClick={() => setDocOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Salvar documento</Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </MantineProvider>
  );
}

function AccessibleSparkline({
  points,
  unit,
  accentHex = '#007862',
  targetMin,
  targetMax,
}: {
  points: { label: string; value: number }[];
  unit: string;
  accentHex?: string;
  targetMin?: number;
  targetMax?: number;
}) {
  const rawMin = Math.min(...points.map((p) => p.value));
  const rawMax = Math.max(...points.map((p) => p.value));
  const padVal = Math.max(5, Math.round((rawMax - rawMin) * 0.15));
  const yMin = Math.max(0, Math.floor((Math.min(rawMin, targetMin ?? rawMin) - padVal) / 5) * 5);
  const yMax = Math.ceil((Math.max(rawMax, targetMax ?? rawMax) + padVal) / 5) * 5;
  const span = yMax - yMin || 10;

  const w = 640;
  const h = 190;
  const padLeft = 46;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 30;
  const chartW = w - padLeft - padRight;
  const chartH = h - padTop - padBottom;

  const yOf = (v: number) => padTop + chartH - ((v - yMin) / span) * chartH;

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => {
    const val = Math.round(yMin + (span * i) / tickCount);
    const y = padTop + chartH - (i / tickCount) * chartH;
    return { val, y };
  });

  const coords = points.map((p, i) => {
    const x = padLeft + (i / Math.max(points.length - 1, 1)) * chartW;
    const y = yOf(p.value);
    return { ...p, x, y };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length >= 2
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`
      : '';

  const labelStep = Math.max(1, Math.ceil(points.length / 6));

  return (
    <Box>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Gráfico de tendência de ${points.length} medições, mínimo ${rawMin} ${unit} e máximo ${rawMax} ${unit}`}
        style={{ width: '100%', maxHeight: 210, display: 'block' }}
      >
        {/* Faixa-alvo Nightscout (70-180 mg/dL) */}
        {targetMin !== undefined && targetMax !== undefined && (
          <rect
            x={padLeft}
            y={yOf(targetMax)}
            width={chartW}
            height={Math.max(0, yOf(targetMin) - yOf(targetMax))}
            fill="rgba(16, 185, 129, 0.10)"
          />
        )}

        {/* Grade horizontal e índices do eixo Y */}
        {yTicks.map((t, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={t.y}
              x2={w - padRight}
              y2={t.y}
              stroke="#cbd5e1"
              strokeOpacity="0.6"
              strokeWidth="1"
              strokeDasharray={idx === 0 ? undefined : '4 4'}
            />
            <text
              x={padLeft - 8}
              y={t.y + 4}
              textAnchor="end"
              fontSize="11"
              fill="#64748b"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {t.val}
            </text>
          </g>
        ))}

        {/* Área suave sob a linha */}
        {areaPath && <path d={areaPath} fill={accentHex} fillOpacity="0.09" />}

        {/* Linha principal */}
        <path
          d={linePath}
          fill="none"
          stroke={accentHex}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Pontos e rótulos do eixo X */}
        {coords.map((c, i) => (
          <g key={i}>
            <circle cx={c.x} cy={c.y} r="4.5" fill={accentHex} stroke="#ffffff" strokeWidth="2">
              <title>
                {c.label}: {c.value} {unit}
              </title>
            </circle>
            {(i % labelStep === 0 || i === coords.length - 1) && (
              <text
                x={c.x}
                y={h - 8}
                textAnchor="middle"
                fontSize="11"
                fill="#64748b"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {c.label}
              </text>
            )}
          </g>
        ))}
      </svg>
      <Text size="xs" c="dimmed" mt={6} className="tabular-nums">
        Mín: <strong>{rawMin} {unit}</strong> · Máx: <strong>{rawMax} {unit}</strong> · Última:{' '}
        <strong>{points[points.length - 1].value} {unit}</strong> ({points[points.length - 1].label})
      </Text>
    </Box>
  );
}

function PressureTrendChart({
  points,
}: {
  points: { label: string; systolic: number; diastolic: number; pulse?: number }[];
}) {
  const allVals = points.flatMap((p) => [p.systolic, p.diastolic]);
  const yMin = Math.max(40, Math.floor((Math.min(...allVals, 75) - 10) / 10) * 10);
  const yMax = Math.ceil((Math.max(...allVals, 130) + 10) / 10) * 10;
  const span = yMax - yMin || 40;

  const w = 640;
  const h = 200;
  const padLeft = 46;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 30;
  const chartW = w - padLeft - padRight;
  const chartH = h - padTop - padBottom;

  const yOf = (v: number) => padTop + chartH - ((v - yMin) / span) * chartH;

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => {
    const val = Math.round(yMin + (span * i) / tickCount);
    return { val, y: yOf(val) };
  });

  const coords = points.map((p, i) => ({
    ...p,
    x: padLeft + (i / Math.max(points.length - 1, 1)) * chartW,
    ySys: yOf(p.systolic),
    yDia: yOf(p.diastolic),
  }));

  const sysPath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.ySys.toFixed(1)}`)
    .join(' ');
  const diaPath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yDia.toFixed(1)}`)
    .join(' ');

  const labelStep = Math.max(1, Math.ceil(points.length / 6));
  const last = points[points.length - 1];

  return (
    <Box>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Mapa de pressão arterial com ${points.length} medições, última ${last.systolic}/${last.diastolic} mmHg`}
        style={{ width: '100%', maxHeight: 220, display: 'block' }}
      >
        {/* Grade horizontal e índices */}
        {yTicks.map((t, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={t.y}
              x2={w - padRight}
              y2={t.y}
              stroke="#cbd5e1"
              strokeOpacity="0.6"
              strokeWidth="1"
              strokeDasharray={idx === 0 ? undefined : '4 4'}
            />
            <text
              x={padLeft - 8}
              y={t.y + 4}
              textAnchor="end"
              fontSize="11"
              fill="#64748b"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {t.val}
            </text>
          </g>
        ))}

        {/* Linhas sutis de referência 120 e 80 mmHg */}
        <line
          x1={padLeft}
          y1={yOf(120)}
          x2={w - padRight}
          y2={yOf(120)}
          stroke="#2563eb"
          strokeOpacity="0.25"
          strokeDasharray="6 4"
        />
        <line
          x1={padLeft}
          y1={yOf(80)}
          x2={w - padRight}
          y2={yOf(80)}
          stroke="#0d9488"
          strokeOpacity="0.25"
          strokeDasharray="6 4"
        />

        {/* Linhas Sistólica e Diastólica */}
        <path d={sysPath} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d={diaPath} fill="none" stroke="#0d9488" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* Pontos e eixo X */}
        {coords.map((c, i) => (
          <g key={i}>
            <line x1={c.x} y1={c.ySys} x2={c.x} y2={c.yDia} stroke="#94a3b8" strokeOpacity="0.35" strokeWidth="1.5" />
            <circle cx={c.x} cy={c.ySys} r="4.5" fill="#2563eb" stroke="#ffffff" strokeWidth="2">
              <title>
                {c.label}: {c.systolic}/{c.diastolic} mmHg{c.pulse ? ` · Pulso ${c.pulse} bpm` : ''}
              </title>
            </circle>
            <circle cx={c.x} cy={c.yDia} r="4.5" fill="#0d9488" stroke="#ffffff" strokeWidth="2">
              <title>
                {c.label}: {c.systolic}/{c.diastolic} mmHg{c.pulse ? ` · Pulso ${c.pulse} bpm` : ''}
              </title>
            </circle>
            {(i % labelStep === 0 || i === coords.length - 1) && (
              <text
                x={c.x}
                y={h - 8}
                textAnchor="middle"
                fontSize="11"
                fill="#64748b"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {c.label}
              </text>
            )}
          </g>
        ))}
      </svg>

      <Group justify="space-between" mt={6} wrap="wrap" gap="xs">
        <Group gap="md">
          <Group gap={6}>
            <ColorSwatch color="#2563eb" size={10} />
            <Text size="xs" c="dimmed">Sistólica</Text>
          </Group>
          <Group gap={6}>
            <ColorSwatch color="#0d9488" size={10} />
            <Text size="xs" c="dimmed">Diastólica</Text>
          </Group>
        </Group>
        <Text size="xs" c="dimmed" className="tabular-nums">
          Última: <strong>{last.systolic}/{last.diastolic} mmHg</strong>
          {last.pulse ? ` · ${last.pulse} bpm` : ''} ({last.label})
        </Text>
      </Group>
    </Box>
  );
}

function RecordList({
  items,
  edit,
  remove,
}: {
  items: RecordItem[];
  edit: (kind: Kind, item: RecordItem) => void;
  remove: (item: RecordItem) => void;
}) {
  if (!items.length) {
    return (
      <Text size="sm" c="dimmed" ta="center" py="lg">
        Nenhum registro encontrado. Adicione um registro para começar.
      </Text>
    );
  }

  return (
    <Stack gap="xs">
      {items.map((r) => {
        const Icon = icons[r.kind];
        return (
          <Paper key={r.id} withBorder radius="md" p="sm">
            <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
              <Group gap="sm" align="flex-start" wrap="nowrap" style={{ minWidth: 0 }}>
                <ThemeIcon size={36} radius="md" variant="light" color={kindColors[r.kind]}>
                  <Icon size={18} />
                </ThemeIcon>
                <Box style={{ minWidth: 0 }}>
                  <Group gap="xs" wrap="wrap">
                    <Text fw={600} size="sm">
                      {categories[r.kind].label}
                    </Text>
                    <Text size="xs" c="dimmed" className="tabular-nums">
                      {new Date(r.at).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </Group>
                  <Text size="sm" mt={2}>
                    {describe(r) || 'Sem detalhes'}
                  </Text>
                  {r.data.notes && (
                    <Text size="xs" c="dimmed" mt={2}>
                      {r.data.notes}
                    </Text>
                  )}
                </Box>
              </Group>

              <Group gap={4} wrap="nowrap">
                <Tooltip label="Editar">
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    aria-label="Editar registro"
                    onClick={() => edit(r.kind, r)}
                  >
                    <Pencil size={15} />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label="Excluir">
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    aria-label="Excluir registro"
                    onClick={() => remove(r)}
                  >
                    <Trash2 size={15} />
                  </ActionIcon>
                </Tooltip>
              </Group>
            </Group>
          </Paper>
        );
      })}
    </Stack>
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
