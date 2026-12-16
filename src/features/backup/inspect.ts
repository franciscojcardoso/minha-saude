import { strFromU8, unzipSync } from 'fflate';
import { z } from 'zod';
import { detectDocumentType } from '../../../supabase/functions/health-documents/magic';

const uuid = z.string().uuid();
const record = z.object({ id: uuid, kind: z.string(), at: z.string().nullable(), observed_date: z.string().nullable(), data: z.record(z.string(), z.string()) }).passthrough();
const routine = z.object({ id: uuid, title: z.string(), quantity: z.string(), times: z.array(z.string()), days: z.array(z.number()), start_date: z.string(), end_date: z.string().nullable(), active: z.boolean(), notes: z.string() }).passthrough();
const dose = z.object({ id: uuid, routine_id: uuid, record_id: uuid, scheduled_at: z.string(), confirmed_at: z.string(), title_snapshot: z.string(), quantity_snapshot: z.string() }).passthrough();
const doc = z.object({ id: uuid, filename: z.string(), mime: z.enum(['application/pdf','image/jpeg','image/png','image/webp']), size: z.number().int().positive().max(12582912), uploaded_at: z.string() }).passthrough();
const link = z.object({ id: uuid, record_id: uuid, document_id: uuid.nullable(), page_number: z.number().int().min(1).max(10).nullable(), source_excerpt: z.string().max(500) }).passthrough();
const legacy = z.object({source_id:z.string().min(1).max(300),fingerprint:z.string().regex(/^[0-9a-f]{32}$/),record_id:uuid.nullable(),imported_at:z.string()}).strict();
const manifestSchema = z.object({ version: z.literal(1), exported_at: z.string(), timezone: z.literal('America/Fortaleza'), records: z.array(record).max(50000), routines: z.array(routine).max(5000), doses: z.array(dose).max(50000), documents: z.array(doc).max(1000), document_links: z.array(link).max(50000), legacy_imports:z.array(legacy).max(50000).default([]) }).strict();
export type BackupManifest = z.infer<typeof manifestSchema>;
export function parseCurrentSnapshot(value: unknown): BackupManifest { return manifestSchema.parse(value); }
const limit = 110 * 1024 * 1024;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => { let n=value; for(let bit=0;bit<8;bit++) n=(n&1) ? (n>>>1)^0xedb88320 : n>>>1; return n>>>0; });
function crc32(bytes: Uint8Array): number { let crc=0xffffffff; for(const byte of bytes) crc=crcTable[(crc^byte)&255]^(crc>>>8); return (crc^0xffffffff)>>>0; }
const fail = (): never => { throw new Error('Arquivo de backup inválido ou não compatível.'); };

/** Only the uncompressed ZIP format produced by this application is accepted.
 * Inspect headers before decompression to bound memory and reject paths and duplicates. */
function readArchive(bytes: Uint8Array): Record<string, Uint8Array> {
 if (bytes.length > limit || bytes.length < 22) return fail();
 const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
 const u16 = (i: number) => view.getUint16(i, true), u32 = (i: number) => view.getUint32(i, true);
 // Exported archives have no ZIP comment, multiple disks or ZIP64 records.
 const end = bytes.length - 22;
 if (u32(end) !== 0x06054b50 || u16(end+4) || u16(end+6) || u16(end+20) || u16(end+8)!==u16(end+10)) return fail();
 const count = u16(end+10), directorySize = u32(end+12), directoryStart = u32(end+16);
 if (count > 1001 || directoryStart + directorySize !== end) return fail();
 let pos = directoryStart, total = 0;
 const names = new Set<string>();
 const ranges: Array<[number,number]> = [];
 for (let i = 0; i < count; i++) {
  if (pos + 46 > end || u32(pos) !== 0x02014b50) return fail();
  const flags=u16(pos+8), method=u16(pos+10), checksum=u32(pos+16), compressed=u32(pos+20), size=u32(pos+24), nameLength=u16(pos+28), extra=u16(pos+30), comment=u16(pos+32), local=u32(pos+42);
  const next=pos+46+nameLength+extra+comment;
  if (next > end || flags & 9 || method !== 0 || compressed !== size || local+30 > directoryStart || u32(local)!==0x04034b50) return fail();
  const name = strFromU8(bytes.subarray(pos+46,pos+46+nameLength));
  if (!(name === 'manifest.json' || /^documents\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(name)) || names.has(name)) return fail();
  if ((name === 'manifest.json' && size > 8*1024*1024) || (name !== 'manifest.json' && size > 12582912)) return fail();
  const localNameLength=u16(local+26), localExtra=u16(local+28), dataStart=local+30+localNameLength+localExtra;
  if (u16(local+6)!==flags || u16(local+8)!==method || u32(local+14)!==checksum || u32(local+18)!==compressed || u32(local+22)!==size || dataStart+size>directoryStart || strFromU8(bytes.subarray(local+30,local+30+localNameLength))!==name) return fail();
  if (ranges.some(([start,end]) => local<end && start<dataStart+size) || crc32(bytes.subarray(dataStart,dataStart+size))!==checksum) return fail();
  ranges.push([local,dataStart+size]);
  total+=size; if (total>limit) return fail();
  names.add(name); pos=next;
 }
 if (pos!==end || !names.has('manifest.json')) return fail();
 const result=unzipSync(bytes);
 if (Object.keys(result).length!==names.size || [...names].some(name=>!result[name])) return fail();
 return result;
}

export function loadBackup(bytes: Uint8Array): { manifest: BackupManifest; files: Record<string, Uint8Array>; includesLegacyHistory:boolean } {
 const files=readArchive(bytes);
 let parsed: unknown;
 try { parsed=JSON.parse(strFromU8(files['manifest.json'])); } catch { return fail(); }
 const includesLegacyHistory=!!parsed && typeof parsed==='object' && !Array.isArray(parsed) && Object.hasOwn(parsed,'legacy_imports');
 const result=manifestSchema.safeParse(parsed); if (!result.success) return fail();
 const m=result.data;
 for (const group of [m.records,m.routines,m.doses,m.documents,m.document_links]) if (new Set(group.map(item=>item.id)).size!==group.length) return fail();
 const records=new Map(m.records.map(item=>[item.id,item])); const routines=new Set(m.routines.map(item=>item.id)); const documents=new Set(m.documents.map(item=>item.id));
 const seenOccurrences=new Set<string>(), seenRecords=new Set<string>();
 for (const d of m.doses) {
  const r=records.get(d.record_id), occurrence=`${d.routine_id}|${d.scheduled_at}`;
  if (!r || r.kind!=='medication' || r.data.status!=='Tomado' || !routines.has(d.routine_id) || seenOccurrences.has(occurrence) || seenRecords.has(d.record_id)) return fail();
  seenOccurrences.add(occurrence); seenRecords.add(d.record_id);
 }
 if(new Set(m.legacy_imports.map(item=>item.source_id)).size!==m.legacy_imports.length || m.legacy_imports.some(item=>item.record_id!==null && !records.has(item.record_id))) return fail();
 for (const l of m.document_links) if (!records.has(l.record_id) || (l.document_id && !documents.has(l.document_id))) return fail();
 for (const d of m.documents) if (!files[`documents/${d.id}`] || files[`documents/${d.id}`].length!==d.size || detectDocumentType(files[`documents/${d.id}`])!==d.mime) return fail();
 if (Object.keys(files).length!==m.documents.length+1) return fail();
 return { manifest: m, files, includesLegacyHistory };
}

export function inspectBackup(bytes: Uint8Array): BackupManifest { return loadBackup(bytes).manifest; }

export function backupConflicts(backup: BackupManifest, current: BackupManifest) {
 const count = <T extends {id:string}>(incoming:T[], existing:T[]) => { const ids=new Set(existing.map(x=>x.id)); return incoming.filter(x=>ids.has(x.id)).length; };
 const titles=new Set(current.routines.map(r=>r.title.trim().toLocaleLowerCase('pt-BR')));
 return { records:count(backup.records,current.records), routines:count(backup.routines,current.routines), doses:count(backup.doses,current.doses), documents:count(backup.documents,current.documents), documentLinks:count(backup.document_links,current.document_links), routineNames:backup.routines.filter(r=>titles.has(r.title.trim().toLocaleLowerCase('pt-BR'))).length };
}
