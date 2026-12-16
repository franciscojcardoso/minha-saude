import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createBackup, downloadBackup } from './export';
import { LegacyImportPanel } from './LegacyImport';
import { DocumentRestore } from './DocumentRestore';
import { backupConflicts, loadBackup, parseCurrentSnapshot, type BackupManifest } from './inspect';

export function BackupPanel({ client, onRestored }: { client: SupabaseClient; onRestored: () => Promise<void> }) {
  const [busy, setBusy] = useState(false), [progress, setProgress] = useState(''), [error, setError] = useState('');
  const [preview, setPreview] = useState<{ manifest: BackupManifest; conflicts: ReturnType<typeof backupConflicts>; empty: boolean; file: File; includesLegacyHistory: boolean } | null>(null);
  async function inspect(file: File | undefined) {
    setPreview(null); setError(''); setProgress(''); if (!file) return;
    if (file.size > 110 * 1024 * 1024) { setError('O arquivo excede o limite de 110 MB.'); return; }
    setBusy(true);
    try {
      const {manifest,includesLegacyHistory} = loadBackup(new Uint8Array(await file.arrayBuffer()));
      const { data, error: fetchError } = await client.rpc('export_health_backup');
      if (fetchError) throw fetchError;
      const current = parseCurrentSnapshot(data);
      const empty = [current.records, current.routines, current.doses, current.documents, current.document_links, current.legacy_imports].every(items => items.length === 0);
      setPreview({ manifest, conflicts: backupConflicts(manifest, current), empty, file, includesLegacyHistory });
    } catch { setError('Não foi possível validar o arquivo ou comparar com a conta. Confira o backup e a conexão.'); }
    finally { setBusy(false); }
  }
  async function restore() {
    if (!preview || busy || !preview.empty || preview.manifest.documents.length) return;
    if (!window.confirm('Restaurar os dados deste arquivo na conta vazia? Esta ação gravará os registros, rotinas e confirmações existentes no backup.')) return;
    setBusy(true); setError(''); setProgress('Restaurando dados…');
    try {
      const { error: restoreError } = await client.rpc('restore_structured_backup', { p_backup: preview.manifest });
      if (restoreError) throw restoreError;
      setPreview(null); setProgress('Dados restaurados.'); await onRestored();
    } catch { setProgress(''); setError('Não foi possível confirmar o resultado da restauração. Atualize a conta e confira os registros antes de tentar novamente.'); }
    finally { setBusy(false); }
  }
  async function exportBackup() {
    setBusy(true); setError(''); setProgress('Reunindo dados…');
    try { downloadBackup(await createBackup(client, setProgress)); setProgress('Backup preparado para download.'); }
    catch (e) { setProgress(''); setError(e instanceof Error && (e.message.includes('limite') || e.message.includes('100 MB')) ? e.message : 'Não foi possível gerar o backup completo. Confira a conexão e tente novamente.'); }
    finally { setBusy(false); }
  }
  return <><div className="page-title"><div><h1>Backup e importação</h1><p>Guarde uma cópia dos seus dados de saúde.</p></div></div><section className="card section"><h2>Backup completo</h2><p>O arquivo ZIP contém registros, rotinas, confirmações e documentos, incluindo os vínculos disponíveis. Limite de 100 MB em documentos por exportação.</p><p>O arquivo não é criptografado. Guarde-o em um local seguro.</p><button disabled={busy} onClick={() => void exportBackup()}>{busy ? 'Gerando backup…' : 'Baixar backup'}</button>{progress && <p role="status">{progress}</p>}{error && <p role="alert">{error}</p>}</section><section className="card section"><h2>Restaurar ou importar</h2><p>Selecione um backup deste aplicativo para conferir seu conteúdo e comparar identificadores com a conta atual. Nenhum dado será gravado nesta prévia.</p><label>Arquivo ZIP<input type="file" accept=".zip,application/zip" disabled={busy} onChange={e => void inspect(e.target.files?.[0])}/></label>{preview && <div role="status"><p>Conteúdo: {preview.manifest.records.length} registros, {preview.manifest.routines.length} rotinas, {preview.manifest.doses.length} confirmações, {preview.manifest.documents.length} documentos e {preview.manifest.document_links.length} vínculos e {preview.manifest.legacy_imports.length} referências de importação.</p><p>Identificadores já presentes nesta conta: {preview.conflicts.records} registros, {preview.conflicts.routines} rotinas, {preview.conflicts.doses} confirmações, {preview.conflicts.documents} documentos e {preview.conflicts.documentLinks} vínculos. Nomes de rotina já presentes: {preview.conflicts.routineNames}.</p>{!preview.includesLegacyHistory && <p className="alert">Este backup antigo não inclui o histórico de importações. Após restaurar, reimportar JSONs antigos pode duplicar ou recuperar registros excluídos.</p>}{!preview.empty ? <p>A restauração exige uma conta vazia; seus dados atuais serão preservados.</p> : preview.manifest.documents.length ? <p>Revise a seção de documentos abaixo para restaurar este arquivo.</p> : <><p>Este backup sem documentos pode ser restaurado em sua conta vazia. Os identificadores serão recriados, preservando os vínculos internos.</p><button disabled={busy} onClick={() => void restore()}>Restaurar backup</button></>}</div>}<DocumentRestore client={client} manifest={preview?.manifest ?? null} file={preview?.file ?? null} empty={preview?.empty ?? false} onRestored={async()=>{setPreview(null);await onRestored()}}/></section><LegacyImportPanel client={client} onImported={onRestored}/></>;
}
