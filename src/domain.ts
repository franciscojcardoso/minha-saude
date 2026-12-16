export type Kind =
  | 'glucose'
  | 'pressure'
  | 'appointment'
  | 'exam'
  | 'exercise'
  | 'medication'
  | 'wellbeing';

export type RecordItem = {
  id: string;
  kind: Kind;
  at: string;
  updatedAt?: string;
  data: Record<string, string>;
};

export type MedicationSchedule = {
  id: string;
  name: string;
  dose: string;
  times: string[]; // Ex: ['08:00', '20:00'] em America/Fortaleza
  notes?: string;
  active: boolean;
  updatedAt: string;
};

export type MedicationConfirmation = {
  id: string; // Chave idempotente: `${scheduleId}|${dateKey}|${time}`
  scheduleId: string;
  dateKey: string; // YYYY-MM-DD em America/Fortaleza
  time: string; // HH:MM
  confirmedAt: string; // ISO UTC
  recordId: string; // Referência atômica ao RecordItem de medication
};

export type HealthDocument = {
  id: string;
  title: string;
  category: 'Receita' | 'Exame' | 'Laudo' | 'Vacina' | 'Outro';
  date: string;
  summary: string;
  updatedAt: string;
};

export type AppStore = {
  version: 1;
  updatedAt: string;
  records: RecordItem[];
  schedules: MedicationSchedule[];
  confirmations: MedicationConfirmation[];
  documents: HealthDocument[];
  deletedIds: Record<string, string>; // id -> ISO timestamp de exclusão
};

type Field = {
  key: string;
  label: string;
  required?: boolean;
  type?: string;
  options?: string[];
};

export const categories: Record<Kind, { label: string; fields: Field[] }> = {
  glucose: {
    label: 'Diabetes',
    fields: [
      { key: 'value', label: 'Glicemia (mg/dL)', type: 'number', required: true },
      {
        key: 'context',
        label: 'Contexto',
        required: true,
        options: [
          'Em jejum',
          'Antes do café',
          'Após o café',
          'Antes do almoço',
          'Após o almoço',
          'Antes do jantar',
          'Após o jantar',
          'Ao deitar',
          'Outro',
        ],
      },
    ],
  },
  pressure: {
    label: 'Pressão arterial',
    fields: [
      { key: 'systolic', label: 'Sistólica (mmHg)', type: 'number', required: true },
      { key: 'diastolic', label: 'Diastólica (mmHg)', type: 'number', required: true },
      { key: 'pulse', label: 'Pulso (bpm)', type: 'number' },
      {
        key: 'context',
        label: 'Contexto',
        options: ['Em repouso', 'Após atividade', 'Ao acordar', 'Ao deitar', 'Outra'],
      },
    ],
  },
  appointment: {
    label: 'Consultas e check-ups',
    fields: [
      { key: 'title', label: 'Título', required: true },
      { key: 'specialty', label: 'Especialidade' },
      { key: 'professional', label: 'Profissional ou clínica' },
      {
        key: 'status',
        label: 'Status',
        required: true,
        options: ['Agendado', 'Realizado', 'Pendente', 'Cancelado'],
      },
      { key: 'followup', label: 'Orientações e próximos passos' },
    ],
  },
  exam: {
    label: 'Exames',
    fields: [
      { key: 'title', label: 'Exame', required: true },
      {
        key: 'status',
        label: 'Status',
        required: true,
        options: ['Agendado', 'Realizado', 'Pendente', 'Resultado recebido', 'Cancelado'],
      },
      { key: 'result', label: 'Resultado e unidade' },
      { key: 'location', label: 'Laboratório ou clínica' },
      { key: 'reference', label: 'Referência do laudo' },
    ],
  },
  exercise: {
    label: 'Atividade física',
    fields: [
      {
        key: 'activity',
        label: 'Atividade',
        required: true,
        options: [
          'Caminhada',
          'Musculação',
          'Alongamento',
          'Pausa do tempo sentado',
          'Bicicleta',
          'Corrida',
          'Natação',
          'Outro',
        ],
      },
      { key: 'duration', label: 'Duração (min)', type: 'number', required: true },
      {
        key: 'intensity',
        label: 'Intensidade',
        options: ['Leve', 'Moderada', 'Intensa', 'Não avaliada'],
      },
    ],
  },
  medication: {
    label: 'Medicamentos',
    fields: [
      { key: 'title', label: 'Medicamento', required: true },
      { key: 'quantity', label: 'Dose utilizada' },
      {
        key: 'status',
        label: 'Status',
        required: true,
        options: ['Tomado', 'Não tomado', 'Agendado'],
      },
    ],
  },
  wellbeing: {
    label: 'Bem-estar',
    fields: [
      { key: 'sleep', label: 'Sono (h)', type: 'number' },
      { key: 'weight', label: 'Peso (kg)', type: 'number' },
      {
        key: 'mood',
        label: 'Humor',
        options: ['Bem', 'Regular', 'Cansado', 'Com desconforto', 'Outro'],
      },
      { key: 'symptoms', label: 'Sintomas' },
    ],
  },
};

export const kinds = Object.keys(categories) as Kind[];

export function createEmptyStore(): AppStore {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    records: [],
    schedules: [],
    confirmations: [],
    documents: [],
    deletedIds: {},
  };
}

export function newId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function describe(r: RecordItem): string {
  return categories[r.kind].fields
    .map((f) => (r.data[f.key] ? `${f.label}: ${r.data[f.key]}` : ''))
    .filter(Boolean)
    .join(' · ');
}

export function inPeriod(at: string, days: number, now = Date.now()): boolean {
  const t = new Date(at).getTime();
  return !days || (t <= now && t >= now - days * 86400000);
}

/** Retorna YYYY-MM-DD no fuso America/Fortaleza (UTC-3 fixo, sem horário de verão). */
export function getFortalezaDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Fortaleza',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function getFortalezaHHMM(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Fortaleza',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${h}:${m}`;
}

export function makeConfirmationKey(scheduleId: string, dateKey: string, time: string): string {
  return `${scheduleId}|${dateKey}|${time}`;
}

/**
 * Confirma uma tomada de medicamento de forma atômica e idempotente.
 * Nunca duplica se a tomada (scheduleId + dateKey + time) já foi confirmada.
 */
export function confirmDoseAtomic(
  store: AppStore,
  schedule: MedicationSchedule,
  dateKey: string,
  time: string,
  now = new Date()
): AppStore {
  const key = makeConfirmationKey(schedule.id, dateKey, time);
  if (store.confirmations.some((c) => c.id === key)) {
    return store;
  }
  const iso = now.toISOString();
  const recordId = newId('med');
  const rec: RecordItem = {
    id: recordId,
    kind: 'medication',
    at: iso,
    updatedAt: iso,
    data: {
      title: schedule.name,
      quantity: schedule.dose,
      status: 'Tomado',
      notes: `Confirmado na agenda (${time} · America/Fortaleza)`,
    },
  };
  const conf: MedicationConfirmation = {
    id: key,
    scheduleId: schedule.id,
    dateKey,
    time,
    confirmedAt: iso,
    recordId,
  };
  return {
    ...store,
    updatedAt: iso,
    records: [rec, ...store.records].sort((a, b) => b.at.localeCompare(a.at)),
    confirmations: [conf, ...store.confirmations],
  };
}

/**
 * Desfaz uma confirmação de tomada de forma atômica, removendo tanto a confirmação
 * quanto o registro associado no histórico e registrando tombstones para sync.
 */
export function undoConfirmDoseAtomic(
  store: AppStore,
  scheduleId: string,
  dateKey: string,
  time: string,
  now = new Date()
): AppStore {
  const key = makeConfirmationKey(scheduleId, dateKey, time);
  const existing = store.confirmations.find((c) => c.id === key);
  if (!existing) return store;
  const iso = now.toISOString();
  const nextDeleted: Record<string, string> = {
    ...store.deletedIds,
    [existing.id]: iso,
  };
  if (existing.recordId) {
    nextDeleted[existing.recordId] = iso;
  }
  return {
    ...store,
    updatedAt: iso,
    confirmations: store.confirmations.filter((c) => c.id !== key),
    records: store.records.filter((r) => r.id !== existing.recordId),
    deletedIds: nextDeleted,
  };
}

export type DoseStatus = 'confirmed' | 'overdue' | 'scheduled';

export type DailyDoseItem = {
  key: string;
  schedule: MedicationSchedule;
  dateKey: string;
  time: string;
  status: DoseStatus;
  confirmedAt?: string;
  confirmedTimeLabel?: string;
};

/**
 * Retorna a agenda completa de um dia (dateKey YYYY-MM-DD em America/Fortaleza)
 * com o estado de cada tomada: confirmed, overdue (sem confirmação) ou scheduled.
 */
export function getDailyDoseStatuses(
  store: AppStore,
  dateKey: string,
  now = new Date()
): DailyDoseItem[] {
  const todayKey = getFortalezaDateKey(now);
  const nowHHMM = getFortalezaHHMM(now);
  const list: DailyDoseItem[] = [];

  for (const s of store.schedules) {
    if (!s.active) continue;
    for (const t of s.times) {
      const key = makeConfirmationKey(s.id, dateKey, t);
      const conf = store.confirmations.find((c) => c.id === key);
      let status: DoseStatus;
      let confirmedTimeLabel: string | undefined;

      if (conf) {
        status = 'confirmed';
        confirmedTimeLabel = getFortalezaHHMM(new Date(conf.confirmedAt));
      } else if (dateKey < todayKey || (dateKey === todayKey && t <= nowHHMM)) {
        status = 'overdue';
      } else {
        status = 'scheduled';
      }

      list.push({
        key,
        schedule: s,
        dateKey,
        time: t,
        status,
        confirmedAt: conf?.confirmedAt,
        confirmedTimeLabel,
      });
    }
  }

  return list.sort((a, b) => a.time.localeCompare(b.time) || a.schedule.name.localeCompare(b.schedule.name));
}

/** Conta quantos horários de hoje já passaram sem confirmação em America/Fortaleza. */
export function getOverdueDosesCount(store: AppStore, now = new Date()): number {
  const todayKey = getFortalezaDateKey(now);
  return getDailyDoseStatuses(store, todayKey, now).filter((d) => d.status === 'overdue').length;
}

/** Merge determinístico de dois AppStores por id + updatedAt, respeitando exclusões. */
export function mergeStores(local: AppStore, remote: AppStore): AppStore {
  const deletedIds: Record<string, string> = { ...local.deletedIds };
  for (const [id, ts] of Object.entries(remote.deletedIds || {})) {
    if (!deletedIds[id] || ts > deletedIds[id]) {
      deletedIds[id] = ts;
    }
  }

  function mergeById<T extends { id: string; updatedAt?: string; at?: string; confirmedAt?: string }>(
    a: T[],
    b: T[]
  ): T[] {
    const map = new Map<string, T>();
    const tsOf = (x: T) => x.updatedAt || x.confirmedAt || x.at || '';
    for (const item of [...a, ...b]) {
      const delTs = deletedIds[item.id];
      const itemTs = tsOf(item);
      if (delTs && delTs >= itemTs) continue;
      const prev = map.get(item.id);
      if (!prev || itemTs >= tsOf(prev)) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  }

  const records = mergeById(local.records || [], remote.records || []).sort((a, b) =>
    b.at.localeCompare(a.at)
  );
  const schedules = mergeById(local.schedules || [], remote.schedules || []);
  const confirmations = mergeById(local.confirmations || [], remote.confirmations || []);
  const documents = mergeById(local.documents || [], remote.documents || []).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    records,
    schedules,
    confirmations,
    documents,
    deletedIds,
  };
}

/** Gera arquivo .ics (RFC 5545) em America/Fortaleza para alarmes nativos no celular/PC. */
export function generateIcsForSchedules(schedules: MedicationSchedule[]): string {
  const active = schedules.filter((s) => s.active && s.times.length > 0);
  const today = getFortalezaDateKey().replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Minha Saude//Agenda de Medicamentos//PT-BR',
    'CALSCALE:GREGORIAN',
  ];
  for (const s of active) {
    for (const t of s.times) {
      const hhmm = t.replace(':', '');
      if (hhmm.length !== 4) continue;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${s.id}-${hhmm}@minha-saude`,
        `SUMMARY:Medicamento: ${s.name}${s.dose ? ' (' + s.dose + ')' : ''}`,
        `DESCRIPTION:${(s.notes || 'Lembrete de medicação - confirme no Minha Saúde após tomar.').replace(/\n/g, '\\n')}`,
        `DTSTART;TZID=America/Fortaleza:${today}T${hhmm}00`,
        'RRULE:FREQ=DAILY',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:Horário de ${s.name}`,
        'TRIGGER:-PT0M',
        'END:VALARM',
        'END:VEVENT'
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export type MetaPartition = {
  version: 1;
  updatedAt: string;
  months: string[];
  schedules: MedicationSchedule[];
  documents: HealthDocument[];
  deletedIds: Record<string, string>;
};

export type MonthlyPartition = {
  version: 1;
  month: string; // YYYY-MM em America/Fortaleza
  updatedAt: string;
  records: RecordItem[];
  confirmations: MedicationConfirmation[];
};

/** Extrai YYYY-MM no fuso America/Fortaleza a partir de uma data ISO ou YYYY-MM-DD. */
export function getMonthKey(isoOrDateKey: string): string {
  if (/^\d{4}-\d{2}/.test(isoOrDateKey) && isoOrDateKey.length <= 10) {
    return isoOrDateKey.slice(0, 7);
  }
  const d = new Date(isoOrDateKey);
  if (Number.isNaN(d.getTime())) {
    return getFortalezaDateKey().slice(0, 7);
  }
  return getFortalezaDateKey(d).slice(0, 7);
}

/** Particiona um AppStore em meta.json + arquivos mensais (YYYY-MM.json). */
export function partitionStoreByMonth(store: AppStore): {
  meta: MetaPartition;
  months: Record<string, MonthlyPartition>;
} {
  const months: Record<string, MonthlyPartition> = {};

  const ensureMonth = (monthKey: string): MonthlyPartition => {
    if (!months[monthKey]) {
      months[monthKey] = {
        version: 1,
        month: monthKey,
        updatedAt: store.updatedAt,
        records: [],
        confirmations: [],
      };
    }
    return months[monthKey];
  };

  for (const r of store.records) {
    const key = getMonthKey(r.at);
    ensureMonth(key).records.push(r);
  }

  for (const c of store.confirmations) {
    const key = getMonthKey(c.dateKey || c.confirmedAt);
    ensureMonth(key).confirmations.push(c);
  }

  const monthKeys = Object.keys(months).sort();
  for (const key of monthKeys) {
    months[key].records.sort((a, b) => b.at.localeCompare(a.at));
    months[key].confirmations.sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt));
  }

  const meta: MetaPartition = {
    version: 1,
    updatedAt: store.updatedAt,
    months: monthKeys,
    schedules: [...store.schedules].sort((a, b) => a.id.localeCompare(b.id)),
    documents: [...store.documents].sort((a, b) => b.date.localeCompare(a.date)),
    deletedIds: store.deletedIds || {},
  };

  return { meta, months };
}

/** Reconstrói um AppStore a partir do meta.json e das partições mensais. */
export function assembleStoreFromPartitions(
  meta: Partial<MetaPartition>,
  partitions: Record<string, Partial<MonthlyPartition>>
): AppStore {
  const records: RecordItem[] = [];
  const confirmations: MedicationConfirmation[] = [];

  for (const part of Object.values(partitions)) {
    if (Array.isArray(part.records)) records.push(...part.records);
    if (Array.isArray(part.confirmations)) confirmations.push(...part.confirmations);
  }

  records.sort((a, b) => b.at.localeCompare(a.at));
  confirmations.sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt));

  return {
    version: 1,
    updatedAt: meta.updatedAt || new Date().toISOString(),
    records,
    schedules: Array.isArray(meta.schedules) ? meta.schedules : [],
    confirmations,
    documents: Array.isArray(meta.documents) ? meta.documents : [],
    deletedIds: meta.deletedIds && typeof meta.deletedIds === 'object' ? meta.deletedIds : {},
  };
}

export type GlucoseStats = {
  count: number;
  avg: number;
  min: number;
  max: number;
  stdDev: number;
  belowCount: number;
  inRangeCount: number;
  aboveCount: number;
  belowPct: number;
  inRangePct: number;
  abovePct: number;
  fastingAvg: number | null;
  otherAvg: number | null;
};

/** Estatísticas descritivas de glicemia (padrão Nightscout TIR 70-180 mg/dL). */
export function computeGlucoseStats(
  records: RecordItem[],
  days: number,
  targetMin = 70,
  targetMax = 180,
  now = Date.now()
): GlucoseStats {
  const items = records.filter(
    (r) => r.kind === 'glucose' && inPeriod(r.at, days, now) && Number(r.data.value) > 0
  );
  const values = items.map((r) => Number(r.data.value));
  const count = values.length;
  if (count === 0) {
    return {
      count: 0,
      avg: 0,
      min: 0,
      max: 0,
      stdDev: 0,
      belowCount: 0,
      inRangeCount: 0,
      aboveCount: 0,
      belowPct: 0,
      inRangePct: 0,
      abovePct: 0,
      fastingAvg: null,
      otherAvg: null,
    };
  }
  const sum = values.reduce((a, b) => a + b, 0);
  const avg = Math.round(sum / count);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const variance = values.reduce((acc, v) => acc + (v - avg) ** 2, 0) / count;
  const stdDev = Math.round(Math.sqrt(variance));

  const belowCount = values.filter((v) => v < targetMin).length;
  const aboveCount = values.filter((v) => v > targetMax).length;
  const inRangeCount = count - belowCount - aboveCount;

  const belowPct = Math.round((belowCount / count) * 100);
  const abovePct = Math.round((aboveCount / count) * 100);
  const inRangePct = Math.max(0, 100 - belowPct - abovePct);

  const fastingVals = items
    .filter((r) => r.data.context === 'Em jejum')
    .map((r) => Number(r.data.value));
  const otherVals = items
    .filter((r) => r.data.context !== 'Em jejum')
    .map((r) => Number(r.data.value));

  return {
    count,
    avg,
    min,
    max,
    stdDev,
    belowCount,
    inRangeCount,
    aboveCount,
    belowPct,
    inRangePct,
    abovePct,
    fastingAvg: fastingVals.length
      ? Math.round(fastingVals.reduce((a, b) => a + b, 0) / fastingVals.length)
      : null,
    otherAvg: otherVals.length
      ? Math.round(otherVals.reduce((a, b) => a + b, 0) / otherVals.length)
      : null,
  };
}

export type PressureStats = {
  count: number;
  avgSystolic: number;
  avgDiastolic: number;
  avgPulse: number | null;
  minSystolic: number;
  maxSystolic: number;
  minDiastolic: number;
  maxDiastolic: number;
};

/** Estatísticas descritivas de pressão arterial no período. */
export function computePressureStats(
  records: RecordItem[],
  days: number,
  now = Date.now()
): PressureStats {
  const items = records.filter(
    (r) =>
      r.kind === 'pressure' &&
      inPeriod(r.at, days, now) &&
      Number(r.data.systolic) > 0 &&
      Number(r.data.diastolic) > 0
  );
  const count = items.length;
  if (count === 0) {
    return {
      count: 0,
      avgSystolic: 0,
      avgDiastolic: 0,
      avgPulse: null,
      minSystolic: 0,
      maxSystolic: 0,
      minDiastolic: 0,
      maxDiastolic: 0,
    };
  }
  const sys = items.map((r) => Number(r.data.systolic));
  const dia = items.map((r) => Number(r.data.diastolic));
  const pulses = items.map((r) => Number(r.data.pulse)).filter((p) => p > 0);

  return {
    count,
    avgSystolic: Math.round(sys.reduce((a, b) => a + b, 0) / count),
    avgDiastolic: Math.round(dia.reduce((a, b) => a + b, 0) / count),
    avgPulse: pulses.length ? Math.round(pulses.reduce((a, b) => a + b, 0) / pulses.length) : null,
    minSystolic: Math.min(...sys),
    maxSystolic: Math.max(...sys),
    minDiastolic: Math.min(...dia),
    maxDiastolic: Math.max(...dia),
  };
}

/** Exporta registros do período para CSV (UTF-8 com BOM para Excel/Sheets). */
export function exportRecordsToCsv(records: RecordItem[], days: number, now = Date.now()): string {
  const filtered = records.filter((r) => inPeriod(r.at, days, now));
  const esc = (s: string) => `"${(s || '').replace(/"/g, '""')}"`;
  const header = ['Data/Hora', 'Categoria', 'Detalhes', 'Observações'].map(esc).join(';');
  const rows = filtered.map((r) => {
    const dt = new Date(r.at).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' });
    return [dt, categories[r.kind].label, describe(r), r.data.notes ?? ''].map(esc).join(';');
  });
  return '\uFEFF' + [header, ...rows].join('\r\n');
}
