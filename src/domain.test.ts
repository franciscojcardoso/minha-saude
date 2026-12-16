import { describe, expect, it } from 'vitest';
import {
  categories,
  inPeriod,
  createEmptyStore,
  confirmDoseAtomic,
  mergeStores,
  generateIcsForSchedules,
  type MedicationSchedule,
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
    expect(ics).toContain('SUMMARY:Minha Saúde · Lembrete de medicamento');
    expect(ics).toContain('CLASS:PRIVATE');
    expect(ics).not.toContain('Vitamina D');
    expect(ics).not.toContain('1 gota');
  });
});

describe('registros com data sem hora',()=>{
 it('respeita o dia informado e não considera atrasado no próprio dia',async()=>{
  const {recordCalendarDate,recordHasOccurred,recordIsOverdue,recordInPeriod,formatRecordDate}=await import('./domain');
  const record={at:'2026-12-14',dateOnly:true}, now=new Date('2026-12-15T01:00:00Z');
  expect(recordCalendarDate(record)).toBe('2026-12-14');expect(recordHasOccurred(record,now)).toBe(true);
  expect(recordIsOverdue(record,now)).toBe(false);expect(recordInPeriod(record,7,now)).toBe(true);
  expect(formatRecordDate(record)).toBe('14/12/2026 · hora não informada');
  expect(recordHasOccurred({at:'2026-12-15',dateOnly:true},now)).toBe(false);
  expect(recordIsOverdue(record,new Date('2026-12-15T03:00:00Z'))).toBe(true);
 });
});
