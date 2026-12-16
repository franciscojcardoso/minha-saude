import { describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createBackup } from './export';
import { inspectBackup } from './inspect';

const id = '00000000-0000-4000-8000-000000000001';
function client(blob: Blob | null) {
 const snapshot = { version: 1, exported_at: '2026-12-16T00:00:00Z', timezone: 'America/Fortaleza', records: [{ id, kind: 'medication', at: '2026-12-16T00:00:00Z', observed_date: null, data: { title: 'Teste', status: 'Agendado' } }], routines: [], doses: [], document_links: [], legacy_imports:[{source_id:'antigo',fingerprint:'a'.repeat(32),record_id:null,imported_at:'2026-12-16T00:00:00Z'}], documents: [{ id, filename: 'teste.pdf', mime: 'application/pdf', size: 5, storage_path: 'private/path', uploaded_at: '2026-12-16T00:00:00Z' }] };
 return { rpc: vi.fn().mockResolvedValue({ data: snapshot, error: null }), storage: { from: () => ({ download: vi.fn().mockResolvedValue({ data: blob, error: null }) }) } } as unknown as SupabaseClient;
}
describe('backup', () => {
 it('preserves records and originals without exporting private storage paths or inventing doses', async () => {
  const archive = await createBackup(client(new Blob(['%PDF-'])), () => {});
  expect(inspectBackup(archive).records).toHaveLength(1);
  const files = unzipSync(archive);
  const manifest = JSON.parse(strFromU8(files['manifest.json']));
  expect(manifest.records[0].data.status).toBe('Agendado'); expect(manifest.doses).toEqual([]);
  expect(manifest.legacy_imports[0]).toMatchObject({source_id:'antigo',record_id:null});
  expect(manifest.documents[0].storage_path).toBeUndefined(); expect(strFromU8(files[`documents/${id}`])).toBe('%PDF-');
 });
 it('fails instead of producing a partial archive when an object changes', async () => {
  await expect(createBackup(client(new Blob(['a'])), () => {})).rejects.toThrow();
 });
});
