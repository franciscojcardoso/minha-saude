import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, fortalezaInstant, type Dose, type Routine } from './model';

export function medicationService(client:SupabaseClient) {
  return {
    async routines():Promise<Routine[]> {
      const {data,error}=await client.from('medication_routines').select('id,title,quantity,times,days,start_date,end_date,active,notes').order('title');
      if(error) throw error; return data as Routine[];
    },
    async doses(date:string):Promise<Dose[]> {
      const start=fortalezaInstant(date,'00:00'), end=fortalezaInstant(addDays(date,1),'00:00');
      const {data,error}=await client.from('medication_doses').select('id,routine_id,scheduled_at,confirmed_at,record_id,title_snapshot,quantity_snapshot').gte('scheduled_at',start).lt('scheduled_at',end).order('scheduled_at');
      if(error) throw error; return data as Dose[];
    },
    async save(r:Omit<Routine,'id'>,id?:string):Promise<void> {
      const payload={...r,title:r.title.trim(),quantity:r.quantity.trim(),notes:r.notes.trim()};
      const result=id ? await client.from('medication_routines').update(payload).eq('id',id).select('id').single() : await client.from('medication_routines').insert(payload).select('id').single();
      if(result.error) throw result.error;
    },
    async setActive(id:string,active:boolean):Promise<void> {
      const {error}=await client.from('medication_routines').update({active}).eq('id',id).select('id').single(); if(error) throw error;
    },
    async confirm(routineId:string,scheduledAt:string,early:boolean):Promise<void> {
      const {error}=await client.rpc('confirm_medication_dose',{p_routine_id:routineId,p_scheduled_at:scheduledAt,p_confirm_early:early}); if(error) throw error;
    },
    async undo(doseId:string):Promise<void> {
      const {data,error}=await client.rpc('undo_medication_dose',{p_dose_id:doseId}); if(error) throw error; if(!data) throw new Error('Confirmação não encontrada.');
    },
  };
}
