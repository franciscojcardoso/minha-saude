import {describe,it,expect} from 'vitest';
import {recordsCsv,recordsJson} from './export';
import type {RecordItem} from '../../domain';
const item:RecordItem={id:'x',kind:'meal',at:'2026-12-16T12:00:00.000Z',data:{description:'=FORMULA("x")',notes:'linha 1\nlinha 2'}};
describe('exportação de registros',()=>{it('protege planilhas de fórmulas e escapa aspas e quebras',()=>{const csv=recordsCsv([item]);expect(csv.startsWith('\uFEFF')).toBe(true);expect(csv).toContain("\"'=FORMULA(\"\"x\"\")\"");expect(csv).toContain('linha 1\nlinha 2')});it('exporta somente o histórico no formato documentado',()=>{const value=JSON.parse(recordsJson([item],new Date('2026-12-16T00:00:00Z')));expect(value.exportadoEm).toBe('2026-12-16T00:00:00.000Z');expect(value.registros).toEqual([item]);expect(value.rotinas).toBeUndefined()})});
it('preserva precisão de data sem inventar horário',()=>{const dated:RecordItem={id:'y',kind:'exam',at:'2026-12-15',dateOnly:true,data:{title:'Exemplo',status:'Resultado recebido'}};const data=JSON.parse(recordsJson([dated]));expect(data.registros[0].dateOnly).toBe(true);expect(recordsCsv([dated])).toContain('15/12/2026 · hora não informada')});
