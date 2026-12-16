import type { SupabaseClient } from '@supabase/supabase-js';
import { strToU8, zipSync } from 'fflate';
import { z } from 'zod';

const uuid = z.string().uuid();
const documentSchema = z.object({ id: uuid, filename: z.string(), mime: z.string(), size: z.number().int().positive().max(12582912), storage_path: z.string().min(1), uploaded_at: z.string() });
const snapshotSchema = z.object({ version: z.literal(1), exported_at: z.string(), timezone: z.literal('America/Fortaleza'), records: z.array(z.record(z.string(), z.unknown())), routines: z.array(z.record(z.string(), z.unknown())), doses: z.array(z.record(z.string(), z.unknown())), documents: z.array(documentSchema), document_links: z.array(z.record(z.string(), z.unknown())), legacy_imports: z.array(z.record(z.string(), z.unknown())).default([]) });
export type Snapshot = z.infer<typeof snapshotSchema>;
const maxBytes = 100 * 1024 * 1024;

/** Download every object before producing an archive; a partial archive is never offered. */
export async function createBackup(client: SupabaseClient, progress: (message: string) => void): Promise<Uint8Array> {
  const { data, error } = await client.rpc('export_health_backup');
  if (error) throw error;
  const snapshot = snapshotSchema.parse(data);
  if (snapshot.documents.reduce((sum, doc) => sum + doc.size, 0) > maxBytes) throw new Error('O conjunto de documentos ultrapassa o limite de 100 MB desta exportação.');
  if (snapshot.documents.length > 1000 || snapshot.records.length > 50000 || snapshot.routines.length > 5000 || snapshot.doses.length > 50000 || snapshot.document_links.length > 50000 || snapshot.legacy_imports.length > 50000) throw new Error('Quantidade de itens excede o limite desta exportação.');
  const entries: Record<string, Uint8Array> = {};
  for (const [index, doc] of snapshot.documents.entries()) {
    progress(`Baixando documento ${index + 1} de ${snapshot.documents.length}…`);
    const { data: blob, error: downloadError } = await client.storage.from('health-documents').download(doc.storage_path);
    if (downloadError || !blob || blob.size !== doc.size) throw new Error('Um documento mudou ou não pôde ser baixado. Tente gerar o backup novamente.');
    entries[`documents/${doc.id}`] = new Uint8Array(await blob.arrayBuffer());
  }
  const manifest = { ...snapshot, documents: snapshot.documents.map(({ id, filename, mime, size, uploaded_at }) => ({ id, filename, mime, size, uploaded_at })) };
  entries['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  if (entries['manifest.json'].length > 8 * 1024 * 1024) throw new Error('O índice do backup excede o limite desta exportação.');
  progress('Preparando arquivo…');
  return zipSync(entries, { level: 0 });
}

export function downloadBackup(bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
  const link = document.createElement('a'); link.href = url; link.download = `minha-saude-backup-${new Date().toISOString().slice(0, 10)}.zip`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
