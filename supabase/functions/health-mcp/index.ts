import { createClient } from 'npm:@supabase/supabase-js@2';
import { categories, getFortalezaDateKey } from '../../../src/domain.ts';
import { type Dose, type Routine } from '../../../src/features/medication/model.ts';
import { formatAgenda } from './agenda.ts';
import { processMessage } from './protocol.ts';

const maxBytes=16384;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
Deno.serve(async req=>{
 const origin=req.headers.get('origin');
 const allow=(Deno.env.get('MCP_ALLOWED_ORIGINS')||'').split(',').map(x=>x.trim()).filter(Boolean);
 if(origin&&!allow.includes(origin))return new Response('Origem não permitida',{status:403,headers});
 const url=Deno.env.get('SUPABASE_URL'),serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!serviceKey)return new Response('Serviço não configurado',{status:503,headers});
 const token=req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token||!/^ms_mcp_[A-Za-z0-9_-]{43}$/.test(token))return new Response('Autenticação obrigatória',{status:401,headers:{...headers,'WWW-Authenticate':'Bearer'}});
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 const hash=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');
 const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:identity,error:identityError}=await db.rpc('resolve_mcp_token',{p_hash:hash});
 if(identityError||!identity||typeof identity.owner_id!=='string'||typeof identity.can_propose!=='boolean')return new Response('Credencial inválida ou expirada',{status:401,headers:{...headers,'WWW-Authenticate':'Bearer'}});
 const canPropose=identity.can_propose as boolean;
 if(req.method==='GET')return new Response(null,{status:405,headers:{...headers,Allow:'POST'}});
 if(req.method!=='POST')return new Response('Método não permitido',{status:405,headers:{...headers,Allow:'POST'}});
 if(!(req.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))return new Response('JSON obrigatório',{status:415,headers});
 if(Number(req.headers.get('content-length')||0)>maxBytes)return new Response('Pedido grande demais',{status:413,headers});
 // Limit actual bytes even when Content-Length is absent or incorrect.
 if(!req.body)return new Response('JSON obrigatório',{status:400,headers});
 const stream=req.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 while(true){const {done,value}=await stream.read();if(done)break;total+=value.length;if(total>maxBytes){await stream.cancel();return new Response('Pedido grande demais',{status:413,headers})}chunks.push(value)}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
 let input:unknown;try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{return new Response(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'JSON inválido'}}),{status:400,headers:{...headers,'Content-Type':'application/json'}})}
 const checked=async<T>(query:PromiseLike<{data:T|null;error:unknown}>):Promise<T>=>{const {data,error}=await query;if(error||data===null)throw new Error('Consulta indisponível');return data};
 const response=await processMessage(input,{
  structure:async()=>categories,
  records:async kind=>checked(db.rpc('read_mcp_scoped',{p_hash:hash,p_operation:'records',p_kind:kind??null})),
  documents:async()=>checked(db.rpc('read_mcp_scoped',{p_hash:hash,p_operation:'documents'})),
  routines:async()=>checked(db.rpc('read_mcp_scoped',{p_hash:hash,p_operation:'routines'})),
  propose:async(id,records)=>{if(!canPropose)throw new Error('Permissão insuficiente');const result=await checked(db.rpc('propose_mcp_records_scoped',{p_hash:hash,p_id:id,p_records:records}));return {proposta:result,instrucoes:'A proposta não foi aplicada. Revise e decida no aplicativo Minha Saúde.'}},
  proposeRoutines:async(id,routines)=>{if(!canPropose)throw new Error('Permissão insuficiente');const result=await checked(db.rpc('propose_mcp_routines_scoped',{p_hash:hash,p_id:id,p_routines:routines}));return {proposta:result,instrucoes:'A proposta não foi aplicada. Revise e decida no aplicativo Minha Saúde.'}},
  agenda:async date=>{
   const day=date??getFortalezaDateKey();
   const result=await checked(db.rpc('read_mcp_scoped',{p_hash:hash,p_operation:'agenda',p_date:day}));
   if(!result||!Array.isArray(result.routines)||!Array.isArray(result.doses))throw new Error('Agenda indisponível');
   return formatAgenda(day,result.routines as Routine[],result.doses as Dose[]);
  },
 });
 if(response.body===null)return new Response(null,{status:response.status,headers});
 return new Response(JSON.stringify(response.body),{status:response.status,headers:{...headers,'Content-Type':'application/json'}});
});
