import { slotsForDate, type Dose, type Routine } from '../../../src/features/medication/model.ts';
/** Shared schedule calculation preserves confirmed snapshots even when a routine changes. */
export function formatAgenda(day:string,routines:Routine[],doses:Dose[]) {
 if(routines.length>500 || doses.length>500)throw new Error('Agenda excede limite');
 return {data:day,timezone:'America/Fortaleza',ocorrencias:slotsForDate(day,routines,doses).map(s=>({horario:s.time,medicamento:s.title,dose:s.quantity,agendado_em:s.scheduledAt,confirmado_em:s.dose?.confirmed_at??null}))};
}
