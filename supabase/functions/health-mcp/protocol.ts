/** MCP can create proposals; applying them requires a separate user decision in the app. */
export type Reader = {
 structure(): Promise<unknown>;
 records(kind?:string): Promise<unknown>;
 documents(): Promise<unknown>;
 routines(): Promise<unknown>;
 agenda(date?:string): Promise<unknown>;
 propose(id:string,records:unknown[]): Promise<unknown>;
 proposeRoutines(id:string,routines:unknown[]): Promise<unknown>;
};
const kinds=['glucose','pressure','appointment','exam','exercise','medication','wellbeing','meal'];
const empty={type:'object',properties:{},additionalProperties:false};
export const tools=[
 {name:'consultar_estrutura',description:'Consulta categorias e campos de registros de saúde.',inputSchema:empty,annotations:{readOnlyHint:true,destructiveHint:false}},
 {name:'listar_registros',description:'Lista até 500 registros pertencentes à conta autenticada.',inputSchema:{type:'object',properties:{kind:{type:'string',enum:kinds}},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}},
 {name:'listar_documentos',description:'Lista até 100 metadados de documentos próprios, sem conteúdo ou caminho de armazenamento.',inputSchema:empty,annotations:{readOnlyHint:true,destructiveHint:false}},
 {name:'listar_rotinas_medicamentos',description:'Lista rotinas próprias, sem confirmar tomadas ou orientar doses.',inputSchema:empty,annotations:{readOnlyHint:true,destructiveHint:false}},
 {name:'propor_registros',description:'Cria proposta de 1 a 50 registros para revisão e confirmação no Minha Saúde. Não grava registros nem confirma tomadas. Reutilize request_id em tentativas do mesmo pedido.',inputSchema:{type:'object',properties:{request_id:{type:'string',format:'uuid'},registros:{type:'array',minItems:1,maxItems:50,items:{type:'object',properties:{kind:{type:'string',enum:kinds},at:{type:'string',format:'date-time'},data:{type:'object',additionalProperties:{type:'string'}}},required:['kind','at','data'],additionalProperties:false}}},required:['request_id','registros'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true}},
 {name:'propor_rotinas_medicamentos',description:'Propõe de 1 a 20 rotinas para revisão no aplicativo; nunca confirma tomadas. Informe startDate em novas rotinas; para alterar, informe id. Campos opcionais ausentes são preservados.',inputSchema:{type:'object',properties:{request_id:{type:'string',format:'uuid'},rotinas:{type:'array',minItems:1,maxItems:20,items:{type:'object',properties:{id:{type:'string',format:'uuid'},title:{type:'string',minLength:1,maxLength:200},quantity:{type:'string',maxLength:150},times:{type:'array',minItems:1,maxItems:24,items:{type:'string',pattern:'^([01][0-9]|2[0-3]):[0-5][0-9]$'}},days:{type:'array',minItems:1,maxItems:7,items:{type:'integer',minimum:0,maximum:6}},startDate:{type:'string',format:'date'},endDate:{anyOf:[{type:'string',format:'date'},{type:'null'}]},notes:{type:'string',maxLength:1000}},required:['title','quantity','times','days'],additionalProperties:false}}},required:['request_id','rotinas'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true}},
 {name:'consultar_agenda_medicamentos',description:'Consulta horários e confirmações de uma data em America/Fortaleza, sem registrar tomada.',inputSchema:{type:'object',properties:{data:{type:'string',format:'date',description:'Data YYYY-MM-DD; padrão é hoje em Fortaleza.'}},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}},
];
const validDate=(value:unknown):value is string=>{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'0100-01-01'||value>'9998-12-31')return false;const time=Date.parse(`${value}T12:00:00Z`);return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value};
const failure=(id:unknown,code:number,message:string)=>({jsonrpc:'2.0',id:id??null,error:{code,message}});
export async function processMessage(value:unknown,reader:Reader):Promise<{status:number;body:unknown|null}> {
 if(!value||typeof value!=='object'||Array.isArray(value))return {status:400,body:failure(null,-32600,'Pedido inválido')};
 const req=value as Record<string,unknown>,id=req.id;
 if(req.jsonrpc!=='2.0'||typeof req.method!=='string'||(id!==undefined&&id!==null&&typeof id!=='string'&&!(typeof id==='number'&&Number.isSafeInteger(id))))return {status:400,body:failure(null,-32600,'Pedido inválido')};
 if(id===undefined){return req.method==='notifications/initialized'?{status:202,body:null}:{status:400,body:failure(null,-32600,'Notificação não suportada')};}
 const ok=(result:unknown)=>({status:200,body:{jsonrpc:'2.0',id,result}});
 if(req.method==='initialize')return ok({protocolVersion:'2025-11-25',capabilities:{tools:{listChanged:false}},serverInfo:{name:'minha-saude',version:'0.1.0'},instructions:'Dados pessoais de saúde. Não interprete clinicamente nem compartilhe sem autorização.'});
 if(req.method==='ping')return ok({});
 if(req.method==='tools/list')return ok({tools});
 if(req.method!=='tools/call')return {status:200,body:failure(id,-32601,'Método não encontrado')};
 const params=req.params;
 if(!params||typeof params!=='object'||Array.isArray(params))return {status:200,body:failure(id,-32602,'Parâmetros inválidos')};
 const {name,arguments:args={}}=params as Record<string,unknown>;
 if(typeof name!=='string'||!args||typeof args!=='object'||Array.isArray(args))return {status:200,body:failure(id,-32602,'Parâmetros inválidos')};
 const a=args as Record<string,unknown>;
 if(!tools.some(tool=>tool.name===name))return {status:200,body:failure(id,-32602,'Ferramenta desconhecida')};
 if(Object.keys(a).some(k=>!(name==='listar_registros'&&k==='kind')&&!(name==='consultar_agenda_medicamentos'&&k==='data')&&!(name==='propor_registros'&&(k==='request_id'||k==='registros'))&&!(name==='propor_rotinas_medicamentos'&&(k==='request_id'||k==='rotinas')))||(a.kind!==undefined&&(typeof a.kind!=='string'||!kinds.includes(a.kind)))||(a.data!==undefined&&!validDate(a.data)))return {status:200,body:failure(id,-32602,'Argumentos inválidos')};
 if(name==='propor_rotinas_medicamentos') {
  if(typeof a.request_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.request_id)||!Array.isArray(a.rotinas)||a.rotinas.length<1||a.rotinas.length>20)return {status:200,body:failure(id,-32602,'Argumentos inválidos')};
  for(const value of a.rotinas){
   if(!value||typeof value!=='object'||Array.isArray(value))return {status:200,body:failure(id,-32602,'Rotina inválida')};
   const r=value as Record<string,unknown>;
   if(Object.keys(r).some(k=>!['id','title','quantity','times','days','startDate','endDate','notes'].includes(k))||(r.id!==undefined&&(typeof r.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.id)))||typeof r.title!=='string'||!r.title.trim()||r.title.length>200||typeof r.quantity!=='string'||r.quantity.length>150||!Array.isArray(r.times)||r.times.length<1||r.times.length>24||new Set(r.times).size!==r.times.length||r.times.some(t=>typeof t!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(t))||!Array.isArray(r.days)||r.days.length<1||r.days.length>7||new Set(r.days).size!==r.days.length||r.days.some(d=>!Number.isInteger(d)||d<0||d>6)||(!r.id&&r.startDate===undefined)||(r.startDate!==undefined&&!validDate(r.startDate))||(r.endDate!==undefined&&r.endDate!==null&&!validDate(r.endDate))||(r.notes!==undefined&&(typeof r.notes!=='string'||r.notes.length>1000)))return {status:200,body:failure(id,-32602,'Rotina inválida')};
  }
 }
 if(name==='propor_registros') {
  if(typeof a.request_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.request_id)||!Array.isArray(a.registros)||a.registros.length<1||a.registros.length>50)return {status:200,body:failure(id,-32602,'Argumentos inválidos')};
  for(const record of a.registros){
   if(!record||typeof record!=='object'||Array.isArray(record))return {status:200,body:failure(id,-32602,'Registro inválido')};
   const r=record as Record<string,unknown>;
   if(Object.keys(r).some(k=>!['kind','at','data'].includes(k))||typeof r.kind!=='string'||!kinds.includes(r.kind)||typeof r.at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(r.at)||!Number.isFinite(Date.parse(r.at))||!r.data||typeof r.data!=='object'||Array.isArray(r.data)||Object.values(r.data).some(v=>typeof v!=='string'||v.length>4000))return {status:200,body:failure(id,-32602,'Registro inválido')};
  }
 }
 try {
  const result=name==='consultar_estrutura'?await reader.structure():name==='listar_registros'?await reader.records(a.kind as string|undefined):name==='listar_documentos'?await reader.documents():name==='listar_rotinas_medicamentos'?await reader.routines():name==='consultar_agenda_medicamentos'?await reader.agenda(a.data as string|undefined):name==='propor_registros'?await reader.propose(a.request_id as string,a.registros as unknown[]):await reader.proposeRoutines(a.request_id as string,a.rotinas as unknown[]);
  return ok({content:[{type:'text',text:JSON.stringify(result)}],isError:false});
 }catch{return ok({content:[{type:'text',text:'Não foi possível concluir a operação. Confira os dados e tente novamente.'}],isError:true});}
}
