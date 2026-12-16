export type Kind =
  | 'glucose'
  | 'pressure'
  | 'appointment'
  | 'exam'
  | 'exercise'
  | 'medication'
  | 'wellbeing'
  | 'meal';

export type RecordItem = {
  id: string;
  kind: Kind;
  at: string;
  updatedAt?: string;
  dateOnly?: boolean;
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
  meal: {
    label: 'Alimentação',
    fields: [{ key: 'description', label: 'Refeição', required: true }],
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

/** A date-only record has no implied hour or timezone. */
export function formatRecordDate(record:Pick<RecordItem,'at'|'dateOnly'>):string {
  if(record.dateOnly) { const [year,month,day]=record.at.split('-'); return `${day}/${month}/${year} · hora não informada`; }
  return new Date(record.at).toLocaleString('pt-BR');
}

/** Date-only values are calendar days, not midnight instants. */
export function recordCalendarDate(record: Pick<RecordItem, 'at' | 'dateOnly'>): string {
  return record.dateOnly ? record.at : getFortalezaDateKey(new Date(record.at));
}
export function recordHasOccurred(record: Pick<RecordItem, 'at' | 'dateOnly'>, now = new Date()): boolean {
  return record.dateOnly ? record.at <= getFortalezaDateKey(now) : new Date(record.at).getTime() <= now.getTime();
}
export function recordIsOverdue(record: Pick<RecordItem, 'at' | 'dateOnly'>, now = new Date()): boolean {
  return record.dateOnly ? record.at < getFortalezaDateKey(now) : new Date(record.at).getTime() < now.getTime();
}
export function recordInPeriod(record: Pick<RecordItem, 'at' | 'dateOnly'>, days: number, now = new Date()): boolean {
  if (!days) return true;
  if (!record.dateOnly) return inPeriod(record.at, days, now.getTime());
  return record.at >= getFortalezaDateKey(new Date(now.getTime() - days * 86400000)) && record.at <= getFortalezaDateKey(now);
}
/** Date-only observations are plotted at the beginning of their calendar day for layout only. */
export function recordPlotTime(record: Pick<RecordItem, 'at' | 'dateOnly'>): number {
  return Date.parse(record.dateOnly ? `${record.at}T03:00:00Z` : record.at);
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
        'SUMMARY:Minha Saúde · Lembrete de medicamento',
        'CLASS:PRIVATE',
        'DESCRIPTION:Há um horário na sua agenda. Abra o Minha Saúde para conferir.',
        `DTSTART;TZID=America/Fortaleza:${today}T${hhmm}00`,
        'RRULE:FREQ=DAILY',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'DESCRIPTION:Há um horário na sua agenda.',
        'TRIGGER:-PT0M',
        'END:VALARM',
        'END:VEVENT'
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
