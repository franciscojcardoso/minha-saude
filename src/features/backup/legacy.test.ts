import {describe,expect,it} from 'vitest';
import {parseLegacy} from './legacy';
const record={id:'rec_1',kind:'medication',at:'2026-01-01T12:00:00Z',data:{title:'Fictício',status:'Agendado'}};
describe('importação de JSON antigo',()=>{
 it('preserva status agendado e informa elementos não importados',()=>{const data=parseLegacy(JSON.stringify({version:1,records:[record],schedules:[{}],confirmations:[{}],documents:[{}]}));expect(data.records[0].data.status).toBe('Agendado');expect([data.routines,data.confirmations,data.documents]).toEqual([1,1,1])});
 it('aceita exportação de histórico e não importa itens excluídos',()=>{const data=parseLegacy(JSON.stringify({registros:[record],deletedIds:{rec_1:'2026-01-02'}}));expect(data.records).toEqual([]);expect(data.skippedDeleted).toBe(1)});
 it('rejeita duplicados, data sem fuso e tipos desconhecidos',()=>{expect(()=>parseLegacy(JSON.stringify({registros:[record,record]}))).toThrow();expect(()=>parseLegacy(JSON.stringify({registros:[{...record,at:'2026-01-01T12:00'}]}))).toThrow();expect(()=>parseLegacy(JSON.stringify({registros:[{...record,kind:'unknown'}]}))).toThrow()});
});
