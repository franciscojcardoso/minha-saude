import {useCallback,useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {categories,describe,formatRecordDate,type Kind} from '../../domain';
import {AccessPanel} from './AccessPanel';
import {RoutineProposals} from './RoutineProposals';

type ProposedRecord={kind:Kind;at:string;data:Record<string,string>};
type Proposal={id:string;records:ProposedRecord[];created_at:string;expires_at:string};
export function ProposalPanel({client,onChanged}:{client:SupabaseClient;onChanged:()=>Promise<void>}) {
 const [items,setItems]=useState<Proposal[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const load=useCallback(async()=>{const {data,error:fetchError}=await client.from('mcp_record_proposals').select('id,records,created_at,expires_at').eq('status','pending').order('created_at',{ascending:false}).limit(100);if(fetchError)throw fetchError;setItems(data as Proposal[])},[client]);
 useEffect(()=>{let active=true;void load().catch(()=>{if(active)setError('Não foi possível carregar as propostas.')}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[load]);
 async function decide(item:Proposal,approve:boolean){
  if(busy||!window.confirm(approve?'Aprovar e gravar todos os registros desta proposta? Confira os valores antes de continuar.':'Rejeitar esta proposta? Nenhum dos registros será gravado.'))return;
  setBusy(true);setError('');setMessage('');try{
   const {data,error:rpcError}=await client.rpc('decide_mcp_records',{p_id:item.id,p_approve:approve});if(rpcError)throw rpcError;
   if(data?.status!=='approved'&&data?.status!=='rejected')throw new Error();
   setMessage(data.status==='approved'?`Proposta aprovada: ${data.inserted} registro(s) gravado(s).`:'Proposta rejeitada.');await Promise.all([load(),onChanged()]);
  }catch{setError('Não foi possível confirmar a decisão. Atualize a lista e confira os registros antes de tentar novamente.')}
  finally{setBusy(false)}
 }
 return <><div className="page-title"><div><h1>Propostas para revisão</h1><p>Revise cada valor antes de aceitar registros enviados por uma integração.</p></div><button className="secondary" disabled={busy} onClick={()=>void load().catch(()=>setError('Não foi possível atualizar as propostas.'))}>Atualizar propostas</button></div>{error&&<p className="alert" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}{loading?<p>Carregando propostas…</p>:items.length?items.map(item=><section className="card section" key={item.id}><h2>Proposta com {item.records.length} registro(s)</h2><p>Recebida em {new Date(item.created_at).toLocaleString('pt-BR')} · Expira em {new Date(item.expires_at).toLocaleString('pt-BR')}</p><ul>{item.records.map((record,index)=><li key={index}><strong>{categories[record.kind]?.label??record.kind}</strong> · {formatRecordDate(record)} · {categories[record.kind]?describe({...record,id:String(index)}):'Categoria não reconhecida'}{record.data.notes ? ` · ${record.data.notes}` : ''}</li>)}</ul><p>É possível aprovar ou rejeitar o conjunto completo. Revise todos os dados; valores inválidos impedem a gravação.</p><div className="quick"><button disabled={busy} onClick={()=>void decide(item,true)}>Aprovar registros</button><button className="secondary" disabled={busy} onClick={()=>void decide(item,false)}>Rejeitar proposta</button></div></section>):<p className="empty">Nenhuma proposta pendente.</p>}<RoutineProposals client={client}/><AccessPanel client={client}/></>;
}
