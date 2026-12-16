import {createClient} from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import {timingSafeEqual} from 'node:crypto';

const title='Minha Saúde · Lembrete de medicamento';
const body='Há um horário na sua agenda. Clique para conferir e confirmar.';
const respond=(origin:string,status:number,value:Record<string,unknown>)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'}});
function sameSecret(left:string,right:string){const a=new TextEncoder().encode(left),b=new TextEncoder().encode(right);return a.length===b.length && a.length>=32 && timingSafeEqual(a,b)}
Deno.serve(async req=>{
 const origin=Deno.env.get('SITE_ORIGIN')||'', incoming=req.headers.get('origin')||'';
 if(!origin || (incoming && incoming!==origin))return new Response('Forbidden',{status:403});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'}});
 if(req.method!=='POST')return respond(origin,405,{error:'Método não permitido.'});
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 const publicKey=Deno.env.get('VAPID_PUBLIC_KEY'),privateKey=Deno.env.get('VAPID_PRIVATE_KEY'),subject=Deno.env.get('VAPID_SUBJECT');
 if(!url||!anon||!service||!publicKey||!privateKey||!subject)return respond(origin,503,{error:'Push não configurado.'});
 let payload:Record<string,unknown>;try{payload=await req.json()}catch{return respond(origin,400,{error:'Pedido inválido.'})}
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 try {webpush.setVapidDetails(subject,publicKey,privateKey)}catch{return respond(origin,503,{error:'Push não configurado.'})}
 if(payload.action==='dispatch') {
   if(!sameSecret(req.headers.get('x-cron-secret')||'',Deno.env.get('PUSH_CRON_SECRET')||''))return respond(origin,401,{error:'Não autorizado.'});
   const {data:claims,error}=await admin.rpc('claim_due_push',{p_limit:100});
   if(error)return respond(origin,500,{error:'Não foi possível processar as tentativas.'});
   let sent=0,failed=0;
   for(const claim of claims??[]) {
     const {data:eligible,error:eligibilityError}=await admin.rpc('push_delivery_is_eligible',{p_delivery:claim.delivery_id});
     if(eligibilityError){await admin.from('notification_deliveries').update({status:claim.attempts<3?'pending':'failed',next_attempt_at:new Date(Date.now()+60000).toISOString(),error_code:'eligibility_error'}).eq('id',claim.delivery_id).eq('status','attempting');failed++;continue}
     if(!eligible){await admin.from('notification_deliveries').update({status:'cancelled',error_code:null}).eq('id',claim.delivery_id).eq('status','attempting');continue}
     try {
       await webpush.sendNotification({endpoint:claim.endpoint,keys:{p256dh:claim.p256dh,auth:claim.auth_key}},JSON.stringify({title,body,routineId:claim.routine_id,scheduledAt:claim.scheduled_at}),{TTL:300,urgency:'normal'});
       await admin.from('notification_deliveries').update({status:'sent',sent_at:new Date().toISOString(),error_code:null}).eq('id',claim.delivery_id).eq('status','attempting');sent++;
     } catch(e) {
       const status=typeof e==='object'&&e!==null&&'statusCode' in e?Number(e.statusCode):0;
       const expired=status===404||status===410,transient=status===429||status>=500||status===0;
       if(expired)await admin.from('push_subscriptions').update({enabled:false}).eq('id',claim.subscription_id).eq('owner_id',claim.owner_id);
       await admin.from('notification_deliveries').update({status:expired?'expired':transient && claim.attempts<3?'pending':'failed',next_attempt_at:new Date(Date.now()+60000).toISOString(),error_code:status?String(status):'network'}).eq('id',claim.delivery_id).eq('status','attempting');failed++;
     }
   }
   return respond(origin,200,{attempted:sent+failed,sent,failed});
 }
 if(payload.action==='test' && typeof payload.subscription_id==='string' && /^[0-9a-f-]{36}$/i.test(payload.subscription_id)) {
   const token=req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];if(!token)return respond(origin,401,{error:'Autenticação obrigatória.'});
   const userClient=createClient(url,anon,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false}});
   const {data:{user},error:authError}=await userClient.auth.getUser(token);if(authError||!user)return respond(origin,401,{error:'Sessão inválida.'});
   const {data:subscription,error:subError}=await userClient.from('push_subscriptions').select('id,endpoint,p256dh,auth_key,enabled').eq('id',payload.subscription_id).maybeSingle();
   if(subError||!subscription||!subscription.enabled)return respond(origin,404,{error:'Dispositivo não encontrado ou desativado.'});
   const {data:allowed,error:limitError}=await userClient.rpc('claim_push_test');if(limitError||!allowed)return respond(origin,429,{error:'Aguarde antes de solicitar outro teste.'});
   try {await webpush.sendNotification({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth_key}},JSON.stringify({title,body,test:true}),{TTL:300});return respond(origin,200,{attempted:true})}
   catch(e){const status=typeof e==='object'&&e!==null&&'statusCode' in e?Number(e.statusCode):0;if(status===404||status===410)await admin.from('push_subscriptions').update({enabled:false}).eq('id',subscription.id).eq('owner_id',user.id);return respond(origin,502,{error:'Não foi possível enviar o teste.'})}
 }
 return respond(origin,400,{error:'Pedido inválido.'});
});
