import {useCallback,useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';

type RoutineView={title:string;quantity:string;times:string[];days:number[];start_date:string;end_date:string|null;notes:string;active:boolean};
type Proposal={id:string;changes:Array<{before:RoutineView|null;after:RoutineView}>;created_at:string;expires_at:string};
const weekdays=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
function Details({value}:{value:RoutineView}) {return <dl><dt>Nome</dt><dd>{value.title}</dd><dt>Dose informada</dt><dd>{value.quantity||'Não informada'}</dd><dt>Horários em Fortaleza</dt><dd>{value.times.join(', ')}</dd><dt>Dias</dt><dd>{value.days.map(day=>weekdays[day]??String(day)).join(', ')}</dd><dt>Vigência</dt><dd>{value.start_date} até {value.end_date??'sem data final'}</dd><dt>Situação</dt><dd>{value.active?'Ativa':'Pausada'}</dd><dt>Observações</dt><dd>{value.notes||'Nenhuma'}</dd></dl>}
export function RoutineProposals({client}:{client:SupabaseClient}) {
 const [items,setItems]=useState<Proposal[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const load=useCallback(async()=>{const {data,error:fetchError}=await client.from('mcp_routine_proposals').select('id,changes,created_at,expires_at').eq('status','pending').order('created_at',{ascending:false}).limit(100);if(fetchError)throw fetchError;setItems(data as Proposal[])},[client]);
 useEffect(()=>{let active=true;void load().catch(()=>{if(active)setError('Não foi possível carregar propostas de rotinas.')}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[load]);
 async function decide(item:Proposal,approve:boolean){
  if(busy||!window.confirm(approve?'Aplicar todas as rotinas apresentadas? Novas rotinas ficarão ativas e poderão gerar lembretes.':'Rejeitar esta proposta de rotinas?'))return;
  setBusy(true);setError('');setMessage('');try{
   const {data,error:rpcError}=await client.rpc('decide_mcp_routines',{p_id:item.id,p_approve:approve});if(rpcError)throw rpcError;
   if(data?.status!=='approved'&&data?.status!=='rejected')throw new Error();
   setMessage(data.status==='approved'?`Proposta aprovada: ${data.applied} rotina(s) aplicada(s).`:'Proposta rejeitada.');await load();
  }catch{setError('Não foi possível confirmar a decisão. A rotina pode ter mudado desde a proposta; confira a agenda e solicite uma nova revisão.')}
  finally{setBusy(false)}
 }
 return <section className="card section"><div className="section-head"><div><h2>Propostas de rotinas</h2><p>Confira as informações anteriores e propostas. A aprovação não registra nenhuma tomada.</p></div><button className="secondary" disabled={busy} onClick={()=>void load().catch(()=>setError('Não foi possível atualizar propostas de rotinas.'))}>Atualizar rotinas</button></div>{error&&<p role="alert" className="alert">{error}</p>}{message&&<p role="status" className="notice">{message}</p>}{loading?<p>Carregando…</p>:items.length?items.map(item=><article key={item.id}><h3>Proposta com {item.changes.length} rotina(s)</h3><p>Recebida em {new Date(item.created_at).toLocaleString('pt-BR')} · Expira em {new Date(item.expires_at).toLocaleString('pt-BR')}</p>{item.changes.map((change,index)=><div className="routine-change" key={index}><h4>{change.before?'Alterar rotina':'Nova rotina'}</h4>{change.before&&<><h5>Antes</h5><Details value={change.before}/></>}<h5>Proposta</h5><Details value={change.after}/></div>)}<p>Novas rotinas serão ativadas e poderão gerar lembretes. Rotinas existentes mantêm sua situação ativa ou pausada.</p><div className="quick"><button disabled={busy} onClick={()=>void decide(item,true)}>Aprovar rotinas</button><button className="secondary" disabled={busy} onClick={()=>void decide(item,false)}>Rejeitar rotinas</button></div></article>):<p>Nenhuma proposta de rotina pendente.</p>}</section>;
}
