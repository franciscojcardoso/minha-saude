import {describe,it,expect} from 'vitest';
import {dueSlots} from './reminders';
import type {Slot} from './model';
const s:Slot={key:'r@time',routineId:'r',scheduledAt:'2026-12-16T11:00:00.000Z',time:'08:00',title:'Exemplo',quantity:''};
describe('lembretes locais',()=>{it('avisa somente ocorrências sem confirmação e com atraso de até uma hora',()=>{expect(dueSlots([s],Date.parse('2026-12-16T10:59:00Z'))).toHaveLength(0);expect(dueSlots([s],Date.parse('2026-12-16T12:00:00Z'))).toHaveLength(1);expect(dueSlots([s],Date.parse('2026-12-16T12:01:00Z'))).toHaveLength(0);expect(dueSlots([{...s,dose:{id:'d',routine_id:'r',scheduled_at:s.scheduledAt,confirmed_at:s.scheduledAt,record_id:'x',title_snapshot:'',quantity_snapshot:''}}],Date.parse('2026-12-16T11:00:00Z'))).toHaveLength(0)})});
