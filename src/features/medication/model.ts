import { getFortalezaDateKey } from '../../domain.ts';

export type Routine = { id:string; title:string; quantity:string; times:string[]; days:number[]; start_date:string; end_date:string|null; active:boolean; notes:string };
export type Dose = { id:string; routine_id:string; scheduled_at:string; confirmed_at:string; record_id:string; title_snapshot:string; quantity_snapshot:string };
export type Slot = { key:string; routineId:string; scheduledAt:string; time:string; title:string; quantity:string; dose?:Dose };

// America/Fortaleza has used UTC-03:00 without daylight saving since 2002.
export function fortalezaInstant(date:string,time:string):string { return new Date(`${date}T${time}:00-03:00`).toISOString(); }
export function dateFromFortaleza(instant:string):string { return getFortalezaDateKey(new Date(instant)); }
export function timeFromFortaleza(instant:string):string {
  return new Intl.DateTimeFormat('en-GB',{timeZone:'America/Fortaleza',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(instant));
}
export function addDays(date:string, days:number):string {
  const d=new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10);
}
export function slotsForDate(date:string, routines:Routine[], doses:Dose[]):Slot[] {
  const weekday=new Date(`${date}T12:00:00Z`).getUTCDay();
  const slots=new Map<string,Slot>();
  for(const r of routines) {
    if(!r.active || date<r.start_date || (r.end_date && date>r.end_date) || !r.days.includes(weekday)) continue;
    for(const time of r.times) {
      const scheduledAt=fortalezaInstant(date,time), key=`${r.id}@${scheduledAt}`;
      slots.set(key,{key,routineId:r.id,scheduledAt,time,title:r.title,quantity:r.quantity});
    }
  }
  for(const dose of doses) {
    if(dateFromFortaleza(dose.scheduled_at)!==date) continue;
    const scheduledAt=new Date(dose.scheduled_at).toISOString(), key=`${dose.routine_id}@${scheduledAt}`;
    slots.set(key,{key,routineId:dose.routine_id,scheduledAt,time:timeFromFortaleza(scheduledAt),title:dose.title_snapshot,quantity:dose.quantity_snapshot,dose});
  }
  return [...slots.values()].sort((a,b)=>a.time.localeCompare(b.time)||a.title.localeCompare(b.title,'pt-BR'));
}
export function validateRoutine(r:Omit<Routine,'id'>):string | null {
  if(!r.title.trim() || r.title.trim().length>200) return 'Informe um nome de até 200 caracteres.';
  if(r.quantity.length>150 || r.notes.length>1000) return 'Dose ou observações excedem o limite permitido.';
  if(r.times.length<1 || r.times.length>24 || new Set(r.times).size!==r.times.length || r.times.some(t=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return 'Informe de 1 a 24 horários válidos e distintos.';
  if(!r.days.length || r.days.some(d=>!Number.isInteger(d)||d<0||d>6) || new Set(r.days).size!==r.days.length) return 'Selecione ao menos um dia da semana.';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(r.start_date) || (r.end_date && (r.end_date<r.start_date || !/^\d{4}-\d{2}-\d{2}$/.test(r.end_date)))) return 'Confira as datas de início e fim.';
  return null;
}

/** Calendar reminders contain no name, dose, or notes. Imported calendars are not automatically updated. */
export function createMedicationCalendar(routines:Routine[], agendaUrl:string, now=new Date()):string {
  const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Minha Saude//Lembretes//PT-BR','CALSCALE:GREGORIAN'];
  const weekdays=['SU','MO','TU','WE','TH','FR','SA'];
  const utc=(date:Date)=>date.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  const escape=(value:string)=>value.replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
  for(const r of routines.filter(item=>item.active && !validateRoutine(item))) {
    let first=r.start_date;
    for(let i=0;i<7 && !r.days.includes(new Date(`${first}T12:00:00Z`).getUTCDay());i++) first=addDays(first,1);
    if(r.end_date && first>r.end_date) continue;
    for(const time of r.times) {
      const start=new Date(fortalezaInstant(first,time)), end=new Date(start.getTime()+300000);
      const freq=r.days.length===7?'FREQ=DAILY':`FREQ=WEEKLY;BYDAY=${[...r.days].sort((a,b)=>a-b).map(d=>weekdays[d]).join(',')}`;
      const until=r.end_date?`;UNTIL=${utc(new Date(new Date(fortalezaInstant(addDays(r.end_date,1),'00:00')).getTime()-1000))}`:'';
      lines.push('BEGIN:VEVENT',`UID:${r.id}-${time.replace(':','')}@minha-saude`,`DTSTAMP:${stamp}`,`DTSTART:${utc(start)}`,`DTEND:${utc(end)}`,`RRULE:${freq}${until}`,'CLASS:PRIVATE','SUMMARY:Minha Saúde · Lembrete de medicamento','DESCRIPTION:Há um horário na sua agenda. Abra o Minha Saúde para conferir.',`URL:${escape(agendaUrl)}`,'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Há um horário na sua agenda.','TRIGGER:PT0S','END:VALARM','END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  // RFC 5545 folding is measured in UTF-8 octets, not JS string length.
  const encoder=new TextEncoder();
  return lines.flatMap(line=>{const parts:string[]=[];let current='';for(const char of line){if(encoder.encode(current+char).length>75){parts.push(current);current=' '+char}else current+=char}parts.push(current);return parts}).join('\r\n')+'\r\n';
}
