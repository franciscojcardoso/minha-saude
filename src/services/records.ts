import type { SupabaseClient } from '@supabase/supabase-js';
import type { Kind, RecordItem } from '../domain';

type RecordRow = { id: string; kind: Kind; at: string | null; observed_date: string | null; data: Record<string, string>; updated_at: string };
const map = (row: RecordRow): RecordItem => ({ id: row.id, kind: row.kind, at: row.at ?? row.observed_date ?? '', dateOnly: row.at === null, data: row.data, updatedAt: row.updated_at });

/** RLS supplies the owner boundary; writes never accept a client-supplied owner. */
export function recordsService(client: SupabaseClient) {
  return {
    async list(): Promise<RecordItem[]> {
      const rows: RecordRow[] = [];
      const pageSize = 1000;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await client.from('health_records').select('id,kind,at,observed_date,data,updated_at').order('at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + pageSize - 1);
        if (error) throw error;
        rows.push(...(data as RecordRow[]));
        if (data.length < pageSize) break;
      }
      return rows.map(map).sort((a,b)=>b.at.localeCompare(a.at));
    },
    async create(record: Pick<RecordItem, 'kind' | 'at' | 'data' | 'dateOnly'>): Promise<RecordItem> {
      const { data, error } = await client.from('health_records').insert({kind:record.kind,at:record.dateOnly?null:record.at,observed_date:record.dateOnly?record.at:null,data:record.data}).select('id,kind,at,observed_date,data,updated_at').single();
      if (error) throw error;
      return map(data as RecordRow);
    },
    async update(record: RecordItem): Promise<RecordItem> {
      const { data, error } = await client.from('health_records').update({ kind: record.kind, at: record.dateOnly?null:record.at, observed_date:record.dateOnly?record.at:null, data: record.data }).eq('id', record.id).select('id,kind,at,observed_date,data,updated_at').single();
      if (error) throw error;
      return map(data as RecordRow);
    },
    async remove(id: string): Promise<void> {
      const { data, error } = await client.from('health_records').delete().eq('id', id).select('id');
      if (error) throw error;
      if (!data.length) throw new Error('Registro não encontrado ou acesso negado.');
    },
  };
}
