import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { backupConflicts, inspectBackup, loadBackup } from './inspect';
const id='00000000-0000-4000-8000-000000000001';
const manifest={version:1,exported_at:'2026-12-16T00:00:00Z',timezone:'America/Fortaleza',records:[{id,kind:'meal',at:'2026-12-16T00:00:00Z',observed_date:null,data:{description:'Café'}}],routines:[],doses:[],documents:[],document_links:[]};
const archive=(data:unknown, extra:Record<string,Uint8Array>={})=>zipSync({'manifest.json':strToU8(JSON.stringify(data)),...extra},{level:0});
describe('prévia de backup',()=>{
 it('abre o formato exportado e encontra conflitos da conta',()=>{const result=inspectBackup(archive(manifest));expect(result.records).toHaveLength(1);expect(backupConflicts(result,result).records).toBe(1)});
 it('rejeita arquivos extras e compressão não suportada',()=>{expect(()=>inspectBackup(archive(manifest,{'../outside':strToU8('x')}))).toThrow();expect(()=>inspectBackup(zipSync({'manifest.json':strToU8(JSON.stringify(manifest))},{level:6}))).toThrow()});
 it('rejeita confirmação sem registro e rotina vinculados',()=>{const invalid={...manifest,doses:[{id,routine_id:id,record_id:id,scheduled_at:'2026-12-16T00:00:00Z',confirmed_at:'2026-12-16T00:01:00Z',title_snapshot:'X',quantity_snapshot:''}]};expect(()=>inspectBackup(archive(invalid))).toThrow()});
 it('rejeita alteração de bytes mesmo com tamanho inalterado',()=>{const bytes=archive(manifest); bytes[bytes.indexOf(0x43)]^=1; expect(()=>inspectBackup(bytes)).toThrow()});
 it('aceita backup anterior sem histórico e rejeita vínculo de importação inexistente',()=>{expect(inspectBackup(archive(manifest)).legacy_imports).toEqual([]);expect(loadBackup(archive(manifest)).includesLegacyHistory).toBe(false);expect(loadBackup(archive({...manifest,legacy_imports:[]})).includesLegacyHistory).toBe(true);const legacy_imports=[{source_id:'origem',fingerprint:'a'.repeat(32),record_id:'10000000-0000-4000-8000-000000000001',imported_at:'2026-12-16T00:00:00Z'}];expect(()=>inspectBackup(archive({...manifest,legacy_imports}))).toThrow()});
 it('rejeita documento ausente e ids duplicados',()=>{const document={id,filename:'a.pdf',mime:'application/pdf',size:3,uploaded_at:'2026-12-16'};expect(()=>inspectBackup(archive({...manifest,documents:[document]}))).toThrow();expect(()=>inspectBackup(archive({...manifest,records:[...manifest.records,...manifest.records]}))).toThrow()});
});
