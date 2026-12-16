import { detectDocumentType } from './magic.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const LIMIT=12*1024*1024;
const sha256=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const headers=(origin:string)=>({'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'});
const reply=(origin:string,status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{...headers(origin),'Content-Type':'application/json'}});
Deno.serve(async req=>{
  const allowed=Deno.env.get('SITE_ORIGIN')||'';
  const origin=req.headers.get('origin')||'';
  if(!allowed || (origin && origin!==allowed)) return new Response('Origin not allowed',{status:403});
  if(req.method==='OPTIONS') return new Response(null,{status:204,headers:headers(allowed)});
  if(req.method!=='POST') return reply(allowed,405,{error:'Método não permitido.'});
  const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!anon||!secret) return reply(allowed,503,{error:'Serviço não configurado.'});
  const token=req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if(!token) return reply(allowed,401,{error:'Autenticação obrigatória.'});
  const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await auth.auth.getUser(token);
  if(authError||!user) return reply(allowed,401,{error:'Sessão inválida.'});
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  try {
    const type=req.headers.get('content-type')||'';
    if(type.startsWith('multipart/form-data')) {
      const declared=Number(req.headers.get('content-length')||0);
      if(declared>LIMIT+65536) return reply(allowed,413,{error:'Arquivo excede 12 MB.'});
      const form=await req.formData(),file=form.get('file');
      if(!(file instanceof File)||file.size<1||file.size>LIMIT) return reply(allowed,400,{error:'Selecione um arquivo de até 12 MB.'});
      const bytes=new Uint8Array(await file.arrayBuffer()),detected=detectDocumentType(bytes);
      if(!detected||file.type!==detected) return reply(allowed,415,{error:'Conteúdo ou tipo do arquivo não permitido.'});
      const filename=file.name.replace(/[\u0000-\u001f\u007f/\\]/g,'_').slice(0,255)||'documento';
      const id=crypto.randomUUID(),path=`${user.id}/${id}`;
      if(form.get('action')==='stage-restore') {
        const batch=form.get('batch'),source=form.get('source'),uploadedAt=form.get('uploaded_at');
        const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if(typeof batch!=='string'||!uuid.test(batch)||typeof source!=='string'||!uuid.test(source)||typeof uploadedAt!=='string'||!Number.isFinite(Date.parse(uploadedAt))) return reply(allowed,400,{error:'Lote ou metadados inválidos.'});
        const {error:reserveError}=await admin.rpc('register_restore_file_v2',{p_batch:batch,p_owner:user.id,p_source:source,p_document:id,p_filename:filename,p_mime:detected,p_size:file.size,p_uploaded_at:uploadedAt,p_sha256:await sha256(bytes)});
        if(reserveError)return reply(allowed,409,{error:'Não foi possível reservar o arquivo no lote.'});
        const {error:stageError}=await admin.storage.from('health-documents').upload(path,bytes,{contentType:detected,upsert:false});
        if(stageError){
          const {error:removeError}=await admin.storage.from('health-documents').remove([path]);
          if(!removeError)await admin.rpc('drop_restore_reservation',{p_batch:batch,p_owner:user.id,p_document:id});
          return reply(allowed,503,{error:'Não foi possível guardar o arquivo temporário.'});
        }
        const {data:ready,error:readyError}=await admin.rpc('complete_restore_upload',{p_batch:batch,p_owner:user.id,p_document:id});
        if(readyError||!ready)return reply(allowed,503,{error:'Não foi possível confirmar o envio temporário.'});
        return reply(allowed,201,{id});
      }
      const {error:uploadError}=await admin.storage.from('health-documents').upload(path,bytes,{contentType:detected,upsert:false});
      if(uploadError) return reply(allowed,500,{error:'Não foi possível guardar o arquivo.'});
      const {error:metadataError}=await admin.from('health_documents').insert({id,owner_id:user.id,filename,mime:detected,size:file.size,storage_path:path});
      if(metadataError){await admin.storage.from('health-documents').remove([path]);return reply(allowed,500,{error:'Não foi possível registrar o documento.'});}
      return reply(allowed,201,{id});
    }
    if(type.startsWith('application/json')) {
      const body=await req.json();
      if(typeof body?.id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id)) return reply(allowed,400,{error:'Pedido inválido.'});
      if(body.action==='reconcile-restore') {
        const doc=body.document;
        if(typeof doc!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(doc))return reply(allowed,400,{error:'Pedido inválido.'});
        const {data:batch,error:batchError}=await admin.from('restore_batches').select('id,status').eq('id',body.id).eq('owner_id',user.id).maybeSingle();
        if(batchError||!batch||batch.status!=='active')return reply(allowed,404,{error:'Lote não encontrado.'});
        const {data:item,error:itemError}=await admin.from('restore_staged_files').select('document_id,storage_path,mime,size,state,sha256').eq('batch_id',body.id).eq('owner_id',user.id).eq('document_id',doc).maybeSingle();
        if(itemError||!item||item.storage_path!==`${user.id}/${doc}`)return reply(allowed,404,{error:'Arquivo não encontrado.'});
        if(item.state==='ready')return reply(allowed,200,{ready:true});
        const {data:blob,error:downloadError}=await admin.storage.from('health-documents').download(item.storage_path);
        if(downloadError||!blob||blob.size!==item.size)return reply(allowed,200,{ready:false});
        const bytes=new Uint8Array(await blob.arrayBuffer());
        if(detectDocumentType(bytes)!==item.mime || (item.sha256 && await sha256(bytes)!==item.sha256))return reply(allowed,200,{ready:false});
        const {data:ready,error:readyError}=await admin.rpc('complete_restore_upload',{p_batch:body.id,p_owner:user.id,p_document:doc});
        if(readyError||!ready)return reply(allowed,409,{error:'Não foi possível reconciliar o envio.'});
        return reply(allowed,200,{ready:true});
      }
      if(body.action==='cleanup-restore') {
        const userClient=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${token}`}}});
        const {data:paths,error:prepareError}=await userClient.rpc('prepare_document_restore_cleanup',{p_batch:body.id});
        if(prepareError || !Array.isArray(paths) || paths.some((p:unknown)=>typeof p!=='string'||!p.startsWith(`${user.id}/`))) return reply(allowed,409,{error:'Não foi possível preparar a limpeza. Um envio pode ainda estar em andamento.'});
        if(paths.length){const {error:removeError}=await admin.storage.from('health-documents').remove(paths);if(removeError)return reply(allowed,503,{error:'A limpeza não foi concluída. Tente novamente.'});}
        const {data:done,error:finishError}=await admin.rpc('complete_document_restore_cleanup',{p_batch:body.id,p_owner:user.id});
        if(finishError || !done)return reply(allowed,503,{error:'A limpeza não foi concluída. Tente novamente.'});
        return reply(allowed,200,{ok:true});
      }
      if(body.action!=='delete')return reply(allowed,400,{error:'Pedido inválido.'});
      const {data:doc,error:readError}=await admin.from('health_documents').select('id,storage_path').eq('id',body.id).eq('owner_id',user.id).maybeSingle();
      if(readError||!doc||doc.storage_path!==`${user.id}/${doc.id}`) return reply(allowed,404,{error:'Documento não encontrado.'});
      const {error:removeError}=await admin.storage.from('health-documents').remove([doc.storage_path]);
      if(removeError) return reply(allowed,500,{error:'Não foi possível excluir o arquivo.'});
      const {error:deleteError}=await admin.from('health_documents').delete().eq('id',doc.id).eq('owner_id',user.id);
      if(deleteError) return reply(allowed,500,{error:'Arquivo excluído, mas o cadastro não foi removido. Tente novamente.'});
      return reply(allowed,200,{ok:true});
    }
    return reply(allowed,415,{error:'Formato de pedido inválido.'});
  } catch {return reply(allowed,400,{error:'Não foi possível processar o pedido.'});}
});
