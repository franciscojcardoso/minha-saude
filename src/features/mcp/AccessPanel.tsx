import {useCallback,useEffect,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';

type Access={id:string;label:string;can_propose:boolean;created_at:string;expires_at:string;revoked_at:string|null};
export function AccessPanel({client}:{client:SupabaseClient}) {
 const [items,setItems]=useState<Access[]>([]),[label,setLabel]=useState(''),[canPropose,setCanPropose]=useState(false),[secret,setSecret]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const load=useCallback(async()=>{const {data,error:fetchError}=await client.from('mcp_access_tokens').select('id,label,can_propose,created_at,expires_at,revoked_at').order('created_at',{ascending:false}).limit(100);if(fetchError)throw fetchError;setItems(data as Access[])},[client]);
 useEffect(()=>{let active=true;void load().catch(()=>{if(active)setError('Não foi possível carregar os acessos.')});return()=>{active=false}},[load]);
 async function create(event:FormEvent){
  event.preventDefault();if(busy||!label.trim())return;
  setBusy(true);setError('');setMessage('');setSecret('');try{
   const bytes=crypto.getRandomValues(new Uint8Array(32));
   const token='ms_mcp_'+btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
   const hash=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');
   const {error:rpcError}=await client.rpc('issue_mcp_token',{p_hash:hash,p_label:label.trim(),p_can_propose:canPropose});if(rpcError)throw rpcError;
   setSecret(token);setLabel('');setCanPropose(false);setMessage('Acesso criado. Copie a credencial agora.');await load();
  }catch{setError('Não foi possível confirmar a criação. Atualize a lista antes de tentar novamente.')}
  finally{setBusy(false)}
 }
 async function revoke(item:Access){if(busy||!window.confirm(`Revogar o acesso “${item.label}”?`))return;setBusy(true);setError('');try{const {error:rpcError}=await client.rpc('revoke_mcp_token',{p_id:item.id});if(rpcError)throw rpcError;await load();setMessage('Acesso revogado.') }catch{setError('Não foi possível confirmar a revogação. Atualize a lista.') }finally{setBusy(false)}}
 return <section className="card section"><h2>Acesso para integrações</h2><p>Uma credencial permite ler seus dados de saúde. Se autorizado, também pode enviar propostas para sua revisão; ela não permite aprová-las. Cada credencial expira em 30 dias e pode ser revogada.</p><form onSubmit={create}><label>Nome da integração<input maxLength={80} required value={label} onChange={e=>setLabel(e.target.value)} /></label><label className="access-checkbox"><input type="checkbox" checked={canPropose} onChange={e=>setCanPropose(e.target.checked)}/> Permitir envio de propostas para revisão</label><button disabled={busy}>Criar credencial</button></form>{secret&&<div className="notice"><p>Copie e guarde esta credencial com segurança. Ela será mostrada somente agora.</p><label>Credencial<input readOnly value={secret} onFocus={e=>e.currentTarget.select()}/></label><button className="secondary" onClick={()=>setSecret('')}>Já copiei</button></div>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}<h3>Credenciais criadas</h3>{items.length?<ul>{items.map(item=><li key={item.id}>{item.label} · {item.can_propose?'leitura e propostas':'somente leitura'} · {item.revoked_at?'revogada':`expira em ${new Date(item.expires_at).toLocaleDateString('pt-BR')}`} {!item.revoked_at&&<button className="text-button" disabled={busy} onClick={()=>void revoke(item)}>Revogar</button>}</li>)}</ul>:<p>Nenhuma credencial criada.</p>}</section>;
}
