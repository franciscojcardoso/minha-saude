import {useCallback,useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {worker} from './reminders';

type Device={id:string;endpoint:string;device_label:string;enabled:boolean;created_at:string};
export type PushState='loading'|'active'|'inactive'|'unavailable'|'error';
function decodeKey(value:string):Uint8Array<ArrayBuffer> {
 const padded=(value+'='.repeat((4-value.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/');
 const binary=atob(padded),bytes=new Uint8Array(new ArrayBuffer(binary.length));
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes;
}
export function PushControls({client,onState}:{client:SupabaseClient;onState:(value:PushState)=>void}) {
 const [devices,setDevices]=useState<Device[]>([]),[current,setCurrent]=useState<string|null>(null),[status,setStatus]=useState<PushState>('loading'),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const publicKey=import.meta.env.VITE_VAPID_PUBLIC_KEY as string|undefined;
 const load=useCallback(async()=>{
   if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)||!publicKey){setStatus('unavailable');onState('unavailable');return}
   try {
     const base=new URL(import.meta.env.BASE_URL,location.href),registration=await navigator.serviceWorker.getRegistration(base.pathname),sub=await registration?.pushManager.getSubscription();
     const {data,error}=await client.from('push_subscriptions').select('id,endpoint,device_label,enabled,created_at').order('created_at',{ascending:false});if(error)throw error;
     const list=data as Device[],match=sub?list.find(d=>d.endpoint===sub.endpoint):undefined;
     setDevices(list);setCurrent(match?.id??null);const next=match?.enabled && Notification.permission==='granted'?'active':'inactive';setStatus(next);onState(next);
   }catch{setStatus('error');onState('error');setError('Não foi possível verificar o estado do push neste dispositivo.')}
 },[client,onState,publicKey]);
 useEffect(()=>{void load();const timer=window.setInterval(()=>void load(),60000);const focus=()=>void load();window.addEventListener('focus',focus);return()=>{clearInterval(timer);window.removeEventListener('focus',focus)}},[load]);
 const enable=async()=>{if(!publicKey||busy)return;setBusy(true);setError('');let created:PushSubscription|null=null;try{
   if(Notification.permission!=='granted' && await Notification.requestPermission()!=='granted')throw new Error('Permissão não concedida.');
   const registration=await worker();let existing=await registration.pushManager.getSubscription();const serverKey=decodeKey(publicKey);
   if(existing?.options.applicationServerKey){const old=new Uint8Array(existing.options.applicationServerKey);if(old.length!==serverKey.length||old.some((byte,i)=>byte!==serverKey[i])){const {error}=await client.from('push_subscriptions').delete().eq('endpoint',existing.endpoint);if(error)throw error;await existing.unsubscribe();existing=null;}}
   const subscription=existing??await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:serverKey});if(!existing)created=subscription;
   const keys=subscription.toJSON().keys;if(!keys?.p256dh||!keys.auth)throw new Error('Inscrição incompleta.');
   const {error}=await client.rpc('register_push_subscription',{p_endpoint:subscription.endpoint,p_p256dh:keys.p256dh,p_auth:keys.auth,p_label:'Este dispositivo'});if(error)throw error;
   setMessage('Push ativado neste dispositivo. A entrega depende do navegador, sistema e conexão.');await load();
 }catch{if(created)await created.unsubscribe().catch(()=>false);setError('Não foi possível ativar o push. Confira a permissão, a instalação do aplicativo e a configuração.')}finally{setBusy(false)}};
 const remove=async(d:Device)=>{if(busy||!confirm('Remover este dispositivo dos avisos push?'))return;setBusy(true);setError('');try{
   const {data,error}=await client.from('push_subscriptions').delete().eq('id',d.id).select('id');if(error||!data?.length)throw error??new Error();
   if(d.id===current){const registration=await navigator.serviceWorker.getRegistration(new URL(import.meta.env.BASE_URL,location.href).pathname);const sub=await registration?.pushManager.getSubscription();await sub?.unsubscribe()}
   setMessage('Dispositivo removido.');await load();
 }catch{setError('Não foi possível remover o dispositivo.')}finally{setBusy(false)}};
 const test=async()=>{if(!current||busy)return;setBusy(true);setError('');try{const {error}=await client.functions.invoke('push-notifications',{body:{action:'test',subscription_id:current}});if(error)throw error;setMessage('Tentativa de envio aceita pelo serviço push; isso não confirma a entrega.')}catch{setError('Não foi possível enviar o teste. Aguarde um minuto e tente novamente.')}finally{setBusy(false)}};
 return <div className="push-controls"><h3>Push neste dispositivo</h3><p>{status==='loading'?'Verificando…':status==='active'?'Ativo neste dispositivo.':status==='inactive'?'Não ativado neste dispositivo.':status==='unavailable'?'Indisponível ou não configurado neste navegador.':'Estado indisponível; tente atualizar.'} Em iPhone, pode ser necessário instalar o aplicativo na Tela de Início. Avisos podem atrasar ou não chegar.</p>{error&&<p role="alert" className="alert">{error}</p>}{message&&<p role="status">{message}</p>}<div className="quick"><button className="secondary" disabled={busy||status==='loading'||status==='unavailable'} onClick={()=>void enable()}>{status==='active'?'Reconfigurar push':'Ativar push neste dispositivo'}</button><button className="secondary" disabled={busy||status!=='active'} onClick={()=>void test()}>Testar push</button><button className="text-button" disabled={busy} onClick={()=>void load()}>Atualizar estado</button></div>{devices.length>0&&<><h4>Dispositivos cadastrados</h4><ul className="device-list">{devices.map(d=><li key={d.id}><span>{d.device_label}{d.id===current?' · este dispositivo':''} · {d.enabled?'ativo':'desativado'} · {new Date(d.created_at).toLocaleDateString('pt-BR')}</span><button className="text-button" disabled={busy} onClick={()=>void remove(d)}>Remover</button></li>)}</ul></>}</div>;
}
