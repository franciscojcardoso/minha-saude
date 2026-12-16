import { z } from 'zod';
import { kinds } from '../../domain';

const recordSchema=z.object({id:z.string().min(1).max(300),kind:z.enum(kinds as [typeof kinds[number], ...typeof kinds[number][]]),at:z.string().max(40),dateOnly:z.boolean().optional(),data:z.record(z.string(),z.string().max(4000))}).strip();
export type LegacyRecord=z.infer<typeof recordSchema>;
export type LegacyImport={records:LegacyRecord[]; skippedDeleted:number; routines:number; confirmations:number; documents:number};
export function parseLegacy(text:string):LegacyImport {
 if(new TextEncoder().encode(text).length>4*1024*1024)throw new Error('O JSON excede 4 MB.');
 const raw:unknown=JSON.parse(text);
 if(!raw || typeof raw!=='object' || Array.isArray(raw)) throw new Error('Formato não reconhecido.');
 const obj=raw as Record<string,unknown>;
 if(Array.isArray(obj.registros) === Array.isArray(obj.records)) throw new Error('Formato não reconhecido.');
 const parsed=z.array(recordSchema).max(1000).parse(obj.registros??obj.records);
 if(new Set(parsed.map(r=>r.id)).size!==parsed.length)throw new Error('O arquivo contém identificadores duplicados.');
 for(const r of parsed) {
  const valid=r.dateOnly ? /^\d{4}-\d{2}-\d{2}$/.test(r.at) : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(r.at);
  if(!valid || !Number.isFinite(Date.parse(r.at)))throw new Error('Data inválida ou sem fuso explícito.');
 }
 const deleted=obj.deletedIds && typeof obj.deletedIds==='object' && !Array.isArray(obj.deletedIds) ? obj.deletedIds as Record<string,unknown> : {};
 const records=parsed.filter(r=>!Object.hasOwn(deleted,r.id));
 const count=(key:string)=>Array.isArray(obj[key]) ? obj[key].length : 0;
 return {records,skippedDeleted:parsed.length-records.length,routines:count('schedules'),confirmations:count('confirmations'),documents:count('documents')};
}
