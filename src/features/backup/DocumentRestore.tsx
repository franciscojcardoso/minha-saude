import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadBackup, type BackupManifest } from './inspect';

type Batch={id:string;status:'active'|'cleaning';uploading:number;ready:number};
export function DocumentRestore({client,manifest,file,empty,onRestored}:{client:SupabaseClient;manifest:BackupManifest|null;file:File|null;empty:boolean;onRestored:()=>Promise<void>}) {
 const [batch,setBatch]=useState<Batch|null>(null),[checking,setChecking]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const refresh=useCallback(async()=>{const {data,error:rpcError}=await client.rpc('open_document_restore');if(rpcError)throw rpcError;setBatch(data as Batch|null);},[client]);
 useEffect(()=>{let live=true;void refresh().catch(()=>{if(live)setError('Não foi possível verificar lotes pendentes.')}).finally(()=>{if(live)setChecking(false)});return()=>{live=false}},[refresh]);
 async function cleanup(){
  if(!batch||busy||!window.confirm('Limpar os arquivos temporários deste lote de restauração?'))return;
  setBusy(true);setError('');setMessage('');try{
   if(batch.status==='active'&&batch.uploading){
    const {data:pending,error:pendingError}=await client.rpc('pending_restore_uploads',{p_batch:batch.id});if(pendingError)throw pendingError;
    for(const row of pending as Array<{document_id:string}>){
     const {data:result,error:reconcileError}=await client.functions.invoke('health-documents',{body:{action:'reconcile-restore',id:batch.id,document:row.document_id}});if(reconcileError)throw reconcileError;
     if(!result?.ready)throw new Error('Um envio ainda não foi confirmado. Aguarde e tente novamente; se persistir, procure o administrador.');
    }
   }
   const {error:cleanupError}=await client.functions.invoke('health-documents',{body:{action:'cleanup-restore',id:batch.id}});if(cleanupError)throw cleanupError;
   await refresh();setMessage('Arquivos temporários removidos.');
  }catch(e){await refresh().catch(()=>{});setError(e instanceof Error && e.message.startsWith('Um envio ainda') ? e.message : 'Não foi possível concluir a limpeza. Confira o backup original e tente novamente; se o problema persistir, procure o administrador.')}
  finally{setBusy(false)}
 }
 async function restore(){
  if(!manifest||!file||!empty||batch||busy||!window.confirm('Restaurar registros e documentos deste backup na conta vazia?'))return;
  setBusy(true);setError('');setMessage('Preparando documentos…');
  try{
   const loaded=loadBackup(new Uint8Array(await file.arrayBuffer()));
   if(JSON.stringify(loaded.manifest)!==JSON.stringify(manifest))throw new Error('Arquivo alterado');
   const {data:batchId,error:beginError}=await client.rpc('begin_document_restore');if(beginError||typeof batchId!=='string')throw beginError??new Error();
   for(const [index,doc] of loaded.manifest.documents.entries()){
    setMessage(`Enviando documento ${index+1} de ${loaded.manifest.documents.length}…`);
    const form=new FormData();form.set('action','stage-restore');form.set('batch',batchId);form.set('source',doc.id);form.set('uploaded_at',doc.uploaded_at);
    form.set('file',new Blob([new Uint8Array(loaded.files[`documents/${doc.id}`])],{type:doc.mime}),doc.filename);
    const {error:uploadError}=await client.functions.invoke('health-documents',{body:form});if(uploadError)throw uploadError;
   }
   setMessage('Concluindo restauração…');
   const {error:finishError}=await client.rpc('finish_document_restore',{p_backup:loaded.manifest,p_batch:batchId});if(finishError)throw finishError;
   await refresh();await onRestored();setMessage('Restauração concluída.');
  }catch{setMessage('');await refresh().catch(()=>{});setError('Não foi possível confirmar a restauração. Atualize os registros e verifique se há um lote pendente antes de tentar novamente.')}
  finally{setBusy(false)}
 }
 return <><h3>Documentos no backup</h3>{checking?<p>Verificando lotes pendentes…</p>:batch?<><p>Há um lote {batch.status==='cleaning'?'em limpeza':'inacabado'}: {batch.ready} arquivo(s) preparado(s), {batch.uploading} envio(s) pendente(s).</p><button className="secondary" disabled={busy} onClick={()=>void cleanup()}>Limpar lote pendente</button></>:manifest?.documents.length ? <><p>Os arquivos serão enviados a um lote privado e vinculados somente quando a restauração for concluída.</p><button disabled={busy||!empty} onClick={()=>void restore()}>Restaurar backup com documentos</button></>:<p>Nenhum lote de documentos pendente.</p>}{message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}</>;
}
