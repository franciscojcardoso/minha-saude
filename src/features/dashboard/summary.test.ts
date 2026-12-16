import {describe,it,expect} from 'vitest';
import {dashboardSummary,chartPoints} from './summary';
import type {RecordItem} from '../../domain';
const r=(id:string,kind:RecordItem['kind'],at:string,data:Record<string,string>):RecordItem=>({id,kind,at,data});
describe('resumo pessoal',()=>{
 it('soma a semana a partir de segunda em Fortaleza e inclui pendências antigas',()=>{const items=[r('1','exercise','2026-12-14T02:30:00Z',{duration:'10'}),r('2','exercise','2026-12-14T03:30:00Z',{duration:'15'}),r('3','exercise','2026-12-15T12:00:00Z',{duration:'20'}),r('4','appointment','2026-12-01T12:00:00Z',{status:'Pendente',title:'Consulta'}),r('5','glucose','2026-12-18T00:00:00Z',{value:'150',context:'Outro'})];const result=dashboardSummary(items,new Date('2026-12-16T12:00:00Z'));expect(result.activityMinutes).toBe(35);expect(result.activityCount).toBe(2);expect(result.upcoming).toHaveLength(1);expect(result.glucose).toBeUndefined()});
 it('usa valores reais, preserva zero, ordena e não inventa dados',()=>{const items=[r('1','wellbeing','2026-12-15T12:00:00Z',{weight:'70,5'}),r('2','wellbeing','2026-12-14T12:00:00Z',{weight:'0'}),r('3','wellbeing','2026-12-14T11:00:00Z',{})];expect(chartPoints(items,'weight',7,new Date('2026-12-16T12:00:00Z')).map(x=>x.values[0])).toEqual([0,70.5])});
});
it('trata data sem hora como dia em Fortaleza, inclusive na virada UTC',()=>{
 const now=new Date('2026-12-15T01:00:00Z'); // Ainda é segunda-feira, dia 14, em Fortaleza.
 const dateOnly=(id:string,kind:RecordItem['kind'],at:string,data:Record<string,string>):RecordItem=>({id,kind,at,dateOnly:true,data});
 const items=[dateOnly('1','exercise','2026-12-14',{duration:'30'}),dateOnly('2','glucose','2026-12-14',{value:'99',context:'Outro'}),dateOnly('3','glucose','2026-12-15',{value:'110',context:'Outro'}),dateOnly('4','appointment','2026-12-14',{title:'Consulta',status:'Pendente'})];
 const result=dashboardSummary(items,now);
 expect(result.activityMinutes).toBe(30);expect(result.glucose?.id).toBe('2');
 expect(chartPoints(items,'glucose',7,now).map(p=>p.values[0])).toEqual([99]);
});
