import {useId,useMemo,useState} from 'react';
import {formatRecordDate,recordPlotTime,type RecordItem} from '../../domain';
import {chartPoints} from './summary';

type ChartKind='glucose'|'pressure'|'weight';
export function MeasurementChart({records,initial='glucose',allowSwitch=false}:{records:RecordItem[];initial?:ChartKind;allowSwitch?:boolean}) {
 const [kind,setKind]=useState<ChartKind>(initial),[days,setDays]=useState(30),id=useId();
 const points=useMemo(()=>chartPoints(records,kind,days),[records,kind,days]);
 const labels=kind==='pressure'?['Sistólica','Diastólica']:kind==='weight'?['Peso']:['Glicemia'];
 const unit=kind==='pressure'?'mmHg':kind==='weight'?'kg':'mg/dL';
 const all=points.flatMap(p=>p.values),min=all.length?Math.min(...all):0,max=all.length?Math.max(...all):1,pad=Math.max((max-min)*.1,1),low=Math.max(0,min-pad),high=max+pad;
 const first=points.length?recordPlotTime(points[0]):0,last=points.length?recordPlotTime(points[points.length-1]):0;
 const x=(i:number)=>first===last?300:35+(recordPlotTime(points[i])-first)*530/(last-first),y=(value:number)=>170-(value-low)/(high-low)*140;
 return <section className="card section"><div className="chart-head"><div><h2>{kind==='weight'?'Evolução do peso':'Evolução das medições'}</h2><p>{points.length} {points.length===1?'medição':'medições'} · {unit}</p></div><div className="chart-controls">{allowSwitch&&<label>Medição<select value={kind} onChange={e=>setKind(e.target.value as ChartKind)}><option value="glucose">Glicemia</option><option value="pressure">Pressão arterial</option></select></label>}<label>Período<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option></select></label></div></div>
 {points.length?<><svg className="measurement-chart" viewBox="0 0 600 200" role="img" aria-labelledby={`${id}-title`}><title id={`${id}-title`}>Gráfico de {labels.join(' e ')}. Os valores estão listados abaixo.</title><line x1="35" y1="170" x2="565" y2="170" stroke="#dce5e5"/>{labels.map((name,index)=><g key={name}><polyline fill="none" stroke={index?'#8b5cf6':kind==='pressure'?'#0369a1':'#007e69'} strokeWidth="3" points={points.map((p,i)=>`${x(i)},${y(p.values[index])}`).join(' ')}/>{points.map((p,i)=><circle key={`${p.at}-${i}`} cx={x(i)} cy={y(p.values[index])} r="4" fill={index?'#8b5cf6':kind==='pressure'?'#0369a1':'#007e69'}/>)}</g>)}</svg><div className="chart-axis"><span>{formatRecordDate(points[0])}</span><span>{first!==last?formatRecordDate(points[points.length-1]):''}</span></div><p>{labels.join(' · ')} ({unit})</p><details><summary>Ver valores individuais</summary><ul className="chart-values">{points.map((point,i)=><li key={`${point.at}-${i}`}><time dateTime={point.at}>{formatRecordDate(point)}</time> — {point.values.map((v,j)=>`${labels[j]}: ${v.toLocaleString('pt-BR')} ${unit}`).join(' · ')}</li>)}</ul></details></>:<p className="empty">Nenhuma medição neste período.</p>}</section>;
}
