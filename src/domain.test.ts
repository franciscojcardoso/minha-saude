import { describe, expect, it } from 'vitest';
import { parseImportedJson } from './storage';
import {
  categories,
  inPeriod,
  createEmptyStore,
  confirmDoseAtomic,
  undoConfirmDoseAtomic,
  getDailyDoseStatuses,
  getOverdueDosesCount,
  mergeStores,
  generateIcsForSchedules,
  partitionStoreByMonth,
  assembleStoreFromPartitions,
  computeGlucoseStats,
  computePressureStats,
  exportRecordsToCsv,
  type MedicationSchedule,
  type RecordItem,
} from './domain';

describe('regras de registros', () => {
  it('mantém campos essenciais de glicemia e pressão', () => {
    expect(categories.glucose.fields.filter((f) => f.required).map((f) => f.key)).toEqual([
      'value',
      'context',
    ]);
    expect(categories.pressure.fields.filter((f) => f.required).map((f) => f.key)).toEqual([
      'systolic',
      'diastolic',
    ]);
  });

  it('filtra apenas registros no período e não inclui futuro', () => {
    const now = Date.parse('2026-12-15T12:00:00Z');
    expect(inPeriod('2026-12-10T12:00:00Z', 7, now)).toBe(true);
    expect(inPeriod('2026-12-01T12:00:00Z', 7, now)).toBe(false);
    expect(inPeriod('2026-12-16T12:00:00Z', 7, now)).toBe(false);
  });

  it('confirma tomada de medicamento de forma atômica e idempotente', () => {
    const store = createEmptyStore();
    const sched: MedicationSchedule = {
      id: 'sched_1',
      name: 'Medicamento Exemplo',
      dose: '1 comprimido',
      times: ['08:00'],
      active: true,
      updatedAt: '2026-12-15T10:00:00Z',
    };
    const once = confirmDoseAtomic(store, sched, '2026-12-15', '08:00', new Date('2026-12-15T11:00:00Z'));
    expect(once.confirmations).toHaveLength(1);
    expect(once.records).toHaveLength(1);
    expect(once.records[0].kind).toBe('medication');

    // Segunda confirmação idêntica não duplica
    const twice = confirmDoseAtomic(once, sched, '2026-12-15', '08:00', new Date('2026-12-15T11:05:00Z'));
    expect(twice.confirmations).toHaveLength(1);
    expect(twice.records).toHaveLength(1);

    // Desfazer remove confirmação e registro de forma atômica
    const undone = undoConfirmDoseAtomic(twice, 'sched_1', '2026-12-15', '08:00', new Date('2026-12-15T11:10:00Z'));
    expect(undone.confirmations).toHaveLength(0);
    expect(undone.records).toHaveLength(0);
    expect(Object.keys(undone.deletedIds)).toHaveLength(2);
  });

  it('calcula corretamente os estados da agenda diária (confirmed, overdue, scheduled)', () => {
    const store = createEmptyStore();
    store.schedules = [
      {
        id: 's1',
        name: 'Remédio A',
        dose: '10 mg',
        times: ['07:00', '12:00', '20:00'],
        active: true,
        updatedAt: '2026-12-16T00:00:00Z',
      },
    ];
    // 14:00 em Fortaleza = 17:00 UTC
    const now = new Date('2026-12-16T17:00:00Z');
    const withOneConfirmed = confirmDoseAtomic(store, store.schedules[0], '2026-12-16', '07:00', new Date('2026-12-16T11:37:00Z'));
    const items = getDailyDoseStatuses(withOneConfirmed, '2026-12-16', now);
    expect(items.map((i) => i.status)).toEqual(['confirmed', 'overdue', 'scheduled']);
    expect(items[0].confirmedTimeLabel).toBe('08:37');
    expect(getOverdueDosesCount(withOneConfirmed, now)).toBe(1);
  });

  it('mescla stores JSON de dois dispositivos respeitando exclusões e versão mais recente', () => {
    const a = createEmptyStore();
    a.records = [
      { id: 'r1', kind: 'glucose', at: '2026-12-15T08:00:00Z', updatedAt: '2026-12-15T08:00:00Z', data: { value: '100', context: 'Em jejum' } },
      { id: 'r2', kind: 'glucose', at: '2026-12-15T09:00:00Z', updatedAt: '2026-12-15T09:00:00Z', data: { value: '110', context: 'Após o café' } },
    ];
    const b = createEmptyStore();
    b.records = [
      { id: 'r1', kind: 'glucose', at: '2026-12-15T08:00:00Z', updatedAt: '2026-12-15T08:30:00Z', data: { value: '105', context: 'Em jejum' } },
      { id: 'r3', kind: 'pressure', at: '2026-12-15T10:00:00Z', updatedAt: '2026-12-15T10:00:00Z', data: { systolic: '120', diastolic: '80' } },
    ];
    b.deletedIds = { r2: '2026-12-15T09:30:00Z' };

    const merged = mergeStores(a, b);
    expect(merged.records.map((r) => r.id)).toEqual(['r3', 'r1']);
    expect(merged.records.find((r) => r.id === 'r1')?.data.value).toBe('105');
  });

  it('gera arquivo .ics válido em America/Fortaleza', () => {
    const ics = generateIcsForSchedules([
      { id: 's1', name: 'Vitamina D', dose: '1 gota', times: ['08:00'], active: true, updatedAt: '2026-12-15T00:00:00Z' },
    ]);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('TZID=America/Fortaleza');
    expect(ics).toContain('SUMMARY:Medicamento: Vitamina D (1 gota)');
  });

  it('particiona e remonta o store por mês (YYYY-MM) sem perda de dados', () => {
    const store = createEmptyStore();
    store.records = [
      { id: 'r1', kind: 'glucose', at: '2026-11-28T12:00:00Z', updatedAt: '2026-11-28T12:00:00Z', data: { value: '98', context: 'Em jejum' } },
      { id: 'r2', kind: 'pressure', at: '2026-12-16T10:00:00Z', updatedAt: '2026-12-16T10:00:00Z', data: { systolic: '120', diastolic: '80' } },
    ];
    store.schedules = [
      { id: 's1', name: 'Vitamina D', dose: '1 gota', times: ['08:00'], active: true, updatedAt: '2026-12-01T00:00:00Z' },
    ];
    store.deletedIds = { old_1: '2026-12-02T00:00:00Z' };

    const { meta, months } = partitionStoreByMonth(store);
    expect(meta.months).toEqual(['2026-11', '2026-12']);
    expect(months['2026-11'].records.map((r) => r.id)).toEqual(['r1']);
    expect(months['2026-12'].records.map((r) => r.id)).toEqual(['r2']);

    const rebuilt = assembleStoreFromPartitions(meta, months);
    expect(rebuilt.records.map((r) => r.id)).toEqual(['r2', 'r1']);
    expect(rebuilt.schedules).toHaveLength(1);
    expect(rebuilt.deletedIds).toEqual({ old_1: '2026-12-02T00:00:00Z' });
  });

  it('importa JSON legado com chaves "registros" e "exportadoEm"', () => {
    const legacyJson = JSON.stringify({
      exportadoEm: '2026-12-16T15:00:00.000Z',
      registros: [
        {
          id: 'leg_1',
          kind: 'glucose',
          at: '2026-12-15T07:00',
          data: { value: '102', context: 'Em jejum' },
        },
      ],
    });
    const merged = parseImportedJson(legacyJson, createEmptyStore());
    expect(merged.records).toHaveLength(1);
    expect(merged.records[0].id).toBe('leg_1');
    expect(merged.records[0].at).toBe('2026-12-15T07:00:00-03:00');
  });

  it('calcula estatísticas de glicemia (TIR), pressão arterial e gera CSV válido', () => {
    const now = Date.parse('2026-12-16T15:00:00Z');
    const recs: RecordItem[] = [
      { id: 'g1', kind: 'glucose' as const, at: '2026-12-16T08:00:00Z', data: { value: '65', context: 'Em jejum' } },
      { id: 'g2', kind: 'glucose' as const, at: '2026-12-16T10:00:00Z', data: { value: '120', context: 'Em jejum' } },
      { id: 'g3', kind: 'glucose' as const, at: '2026-12-16T12:00:00Z', data: { value: '200', context: 'Após o almoço' } },
      { id: 'g4', kind: 'glucose' as const, at: '2026-12-16T14:00:00Z', data: { value: '135', context: 'Após o almoço' } },
      { id: 'p1', kind: 'pressure' as const, at: '2026-12-16T09:00:00Z', data: { systolic: '120', diastolic: '80', pulse: '70' } },
      { id: 'p2', kind: 'pressure' as const, at: '2026-12-16T13:00:00Z', data: { systolic: '130', diastolic: '84', pulse: '74' } },
    ];

    const gStats = computeGlucoseStats(recs, 30, 70, 180, now);
    expect(gStats.count).toBe(4);
    expect(gStats.belowPct).toBe(25);
    expect(gStats.inRangePct).toBe(50);
    expect(gStats.abovePct).toBe(25);
    expect(gStats.fastingAvg).toBe(93);

    const pStats = computePressureStats(recs, 30, now);
    expect(pStats.count).toBe(2);
    expect(pStats.avgSystolic).toBe(125);
    expect(pStats.avgDiastolic).toBe(82);
    expect(pStats.avgPulse).toBe(72);

    const csv = exportRecordsToCsv(recs, 30, now);
    expect(csv.startsWith('\uFEFF"Data/Hora";"Categoria"')).toBe(true);
    expect(csv).toContain('Diabetes');
    expect(csv).toContain('Pressão arterial');
  });
});
