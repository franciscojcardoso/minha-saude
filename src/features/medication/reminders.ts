import type {Slot} from './model';
export const REMINDER_TITLE='Minha Saúde · Lembrete de medicamento';
export const REMINDER_BODY='Há um horário na sua agenda. Clique para conferir e confirmar.';
export function dueSlots(slots:Slot[],now:number):Slot[] {
  return slots.filter(s=>!s.dose && now>=Date.parse(s.scheduledAt) && now-Date.parse(s.scheduledAt)<=60*60000);
}
export function notificationUrl(base:string, slot?:Slot):string {
  const url=new URL(base,window.location.href);url.searchParams.set('view','medication');
  if(slot)url.searchParams.set('dose',`${slot.routineId}@${slot.scheduledAt}`);
  return url.href;
}
export async function worker():Promise<ServiceWorkerRegistration> {
  if(!('serviceWorker' in navigator)) throw new Error('Notificações indisponíveis neste navegador.');
  const base=new URL(import.meta.env.BASE_URL,window.location.href);
  return navigator.serviceWorker.register(new URL('medication-sw.js',base),{scope:base.pathname});
}
export async function notifyReminder(slot?:Slot):Promise<void> {
  const registration=await worker();
  await registration.showNotification(REMINDER_TITLE,{body:REMINDER_BODY,tag:slot?`med-${slot.key}`:'med-test',data:{url:notificationUrl(import.meta.env.BASE_URL,slot)}});
}
