import {getFortalezaDateKey,recordCalendarDate,recordHasOccurred,recordInPeriod,recordPlotTime,type RecordItem} from '../../domain';

export function dashboardSummary(records:RecordItem[],now=new Date()) {
  const today=getFortalezaDateKey(now),day=new Date(`${today}T12:00:00Z`),dow=day.getUTCDay();
  day.setUTCDate(day.getUTCDate()-((dow+6)%7));const monday=day.toISOString().slice(0,10);
  const past=records.filter(r=>recordHasOccurred(r,now)).sort((a,b)=>recordCalendarDate(b).localeCompare(recordCalendarDate(a)) || (!!a.dateOnly===!!b.dateOnly ? b.at.localeCompare(a.at) : a.dateOnly ? 1 : -1));
  const activities=past.filter(r=>r.kind==='exercise'&&recordCalendarDate(r)>=monday);
  const upcoming=records.filter(r=>(r.kind==='exam'||r.kind==='appointment')&&['Agendado','Pendente'].includes(r.data.status)).sort((a,b)=>a.at.localeCompare(b.at));
  return {glucose:past.find(r=>r.kind==='glucose'),pressure:past.find(r=>r.kind==='pressure'),activityMinutes:activities.reduce((sum,r)=>sum+(Number(r.data.duration?.replace(',','.'))||0),0),activityCount:activities.length,upcoming,recent:past.slice(0,5)};
}
export type ChartPoint={at:string;dateOnly?:boolean;values:number[]};
export function chartPoints(records:RecordItem[],kind:'glucose'|'pressure'|'weight',days:number,now=new Date()):ChartPoint[] {
  const names=kind==='pressure'?['systolic','diastolic']:kind==='weight'?['weight']:['value'];
  const category=kind==='weight'?'wellbeing':kind;
  return records.filter(r=>r.kind===category && recordInPeriod(r,days,now))
    .map(r=>({at:r.at,dateOnly:r.dateOnly,values:names.map(name=>{const value=r.data[name];return value?.trim()?Number(value.replace(',','.')):NaN})}))
    .filter(p=>p.values.every(v=>Number.isFinite(v)&&v>=0)).sort((a,b)=>recordPlotTime(a)-recordPlotTime(b));
}
