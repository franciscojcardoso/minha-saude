import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { categories, describe, formatRecordDate } from '../../domain';
import { parseLegacy, type LegacyImport } from './legacy';

type Counts={new:number;unchanged:number;conflicts:number};
export function LegacyImportPanel({client,onImported}:{client:SupabaseClient;onImported:()=>Promise<void>}) {
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [preview,setPreview]=useState<{data:LegacyImport;counts:Counts}|null>(null);
 async function select(file:File|undefined) {
  setPreview(null);setError('');setMessage('');if(!file)return;
  if(file.size>4*1024*1024){setError('O arquivo excede 4 MB.');return}
  setBusy(true);try{
   const data=parseLegacy(await file.text());
   const {data:counts,error:rpcError}=await client.rpc('import_legacy_records',{p_records:data.records,p_preview:true});
   if(rpcError || !counts || !['new','unchanged','conflicts'].every(k=>Number.isSafeInteger(counts[k])&&counts[k]>=0))throw new Error();
   setPreview({data,counts:counts as Counts});
  }catch{setError('Não foi possível validar o JSON ou comparar com a conta. Confira o arquivo e a conexão.')}finally{setBusy(false)}
 }
 async function save(){
  if(!preview || busy || preview.counts.conflicts || !preview.counts.new)return;
  if(!window.confirm(`Importar até ${preview.counts.new} registro(s) para esta conta? O arquivo original não será alterado.`))return;
  setBusy(true);setError('');setMessage('');try{
   const {data,error:rpcError}=await client.rpc('import_legacy_records',{p_records:preview.data.records,p_preview:false});if(rpcError)throw rpcError;
   setPreview(null);setMessage(`Importação concluída: ${data.new} novos, ${data.unchanged} já importados.`);await onImported();
  }catch{setError('Não foi possível confirmar a importação. Atualize e faça uma nova prévia antes de tentar novamente.')}finally{setBusy(false)}
 }
 return <section className="card section"><h2>Importar JSON anterior</h2><p>Escolha um JSON exportado da versão anterior. A prévia não altera o arquivo nem grava dados.</p><label>Arquivo JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={e=>void select(e.target.files?.[0])}/></label>{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}{preview&&<><p role="status">{preview.counts.new} novos · {preview.counts.unchanged} já importados · {preview.counts.conflicts} conflitos · {preview.data.skippedDeleted} excluídos na origem.</p><p>Serão importados somente registros. Rotinas ({preview.data.routines}), confirmações ({preview.data.confirmations}) e documentos ({preview.data.documents}) deste arquivo não serão importados por este fluxo; preserve o original para migração posterior.</p><p>Registros agendados permanecem agendados. A validação completa ocorre no servidor durante a importação.</p><details><summary>Revisar {preview.data.records.length} registros</summary><ul>{preview.data.records.map(r=><li key={r.id}><strong>{categories[r.kind].label}</strong> · {formatRecordDate(r)} · {describe(r)}{r.data.notes ? ` · ${r.data.notes}` : ''}</li>)}</ul></details>{preview.counts.conflicts>0&&<p>Há identificadores já importados com conteúdo diferente. Nenhum registro será alterado; resolva os conflitos antes de importar.</p>}<button disabled={busy||preview.counts.conflicts>0||preview.counts.new===0} onClick={()=>void save()}>Importar registros</button></>}</section>;
}
