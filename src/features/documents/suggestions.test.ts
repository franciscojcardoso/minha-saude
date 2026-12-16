import {describe,it,expect} from 'vitest';
import {detectSuggestions,detectedDate} from './suggestions';
describe('sugestões de laudo',()=>{
 it('extrai valores com unidade e data válida, sem usar referência',()=>{const items=detectSuggestions([{page:1,text:'Coleta: 15/12/2026\nGlicose: 98 mg/dL Valores de referência: 70 a 99 mg/dL\nHbA1c: 5,7 %\nPressão arterial: 120/80 mmHg'}]);expect(items.map(x=>x.kind)).toEqual(['exam','exam','pressure']);expect(items[0].data.result).toBe('98 mg/dL');expect(items[0].date).toBe('2026-12-15');expect(items[2].page).toBe(1)});
 it('não inventa unidade nem lê intervalo de referência como resultado',()=>{expect(detectSuggestions([{page:1,text:'Glicose: referência 70 mg/dL\nUreia: 30\nCreatinina: 1,2 mg/L'}])).toEqual([]);expect(detectedDate('Coleta: 31/02/2026')).toBeNull()});
 it('não transfere data entre páginas nem escolhe entre datas conflitantes',()=>{const pages=[{page:1,text:'Coleta: 15/12/2026\nGlicose: 98 mg/dL'},{page:2,text:'HDL: 45 mg/dL'},{page:3,text:'Coleta: 14/12/2026\nColeta: 15/12/2026\nUreia: 30 mg/dL'}];const items=detectSuggestions(pages);expect(items.map(x=>x.date)).toEqual(['2026-12-15',null,null])});
 it('deixa data ausente para o usuário preencher',()=>{expect(detectSuggestions([{page:2,text:'HDL 45 mg/dL'}])[0].date).toBeNull()});
});
