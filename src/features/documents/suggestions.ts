export type TextPage={page:number;text:string};
export type Suggestion={id:string;kind:'exam'|'pressure';page:number;excerpt:string;date:string|null;data:Record<string,string>};
const labs: {label:string;pattern:RegExp;unit:'%'|'mg/dL'}[]=[
 {label:'Hemoglobina glicada (HbA1c)',pattern:/\b(?:hba1c|hemoglobina\s+glicada)\b/i,unit:'%'},
 {label:'Glicose',pattern:/\b(?:glicose|glicemia)\b/i,unit:'mg/dL'},
 {label:'Colesterol total',pattern:/\bcolesterol\s+total\b/i,unit:'mg/dL'},
 {label:'HDL',pattern:/\b(?:colesterol\s+)?hdl\b/i,unit:'mg/dL'},
 {label:'LDL',pattern:/\b(?:colesterol\s+)?ldl\b/i,unit:'mg/dL'},
 {label:'Triglicerídeos',pattern:/\btriglicer[ií]deos\b/i,unit:'mg/dL'},
 {label:'Creatinina',pattern:/\bcreatinina\b/i,unit:'mg/dL'},
 {label:'Ureia',pattern:/\bur[eé]ia\b/i,unit:'mg/dL'},
];
export function detectedDate(text:string):string|null {
 const dates=new Set<string>();
 const pattern=/(?:coleta|medi[cç][aã]o|exame|realizado\s+em)\s*(?:em|:)?\s*(\d{2})\/(\d{2})\/(\d{4})/gi;
 for(const match of text.matchAll(pattern)) {
  const [day,month,year]=match.slice(1).map(Number),date=new Date(Date.UTC(year,month-1,day));
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null;
  dates.add(`${match[3]}-${match[2]}-${match[1]}`);
 }
 return dates.size===1 ? [...dates][0] : null;
}
export function detectSuggestions(pages:TextPage[]):Suggestion[] {
 const output:Suggestion[]=[];
 for(const page of pages) {
  const date=detectedDate(page.text);
  for(const original of page.text.split(/\r?\n/)) {
   const line=original.trim();if(!line)continue;
   // Only consider the segment before a reference range. Never use a reference value as a measurement.
   const measured=line.split(/(?:valores?\s+de\s+refer[eê]ncia|refer[eê]ncia|intervalo\s+de\s+refer[eê]ncia)/i)[0];
   const bp=measured.match(/(?:press[aã]o\s+arterial|\bpa\b)\s*[:=]?\s*(\d{2,3})\s*\/\s*(\d{2,3})\s*mm\s*hg\b/i);
   if(bp)output.push({id:`${page.page}:${output.length}`,kind:'pressure',page:page.page,excerpt:line.slice(0,500),date,data:{systolic:bp[1],diastolic:bp[2]}});
   for(const lab of labs){const found=lab.pattern.exec(measured);if(!found)continue;const tail=measured.slice(found.index+found[0].length);const unit=lab.unit==='%'?'%':'mg\\s*\\/\\s*d[lL]';const value=tail.match(new RegExp(`^\\s*(?::|=|resultado\\s*:?)?\\s*(\\d+(?:[.,]\\d+)?)\\s*(${unit})(?![a-zA-Z])`,'i'));if(value)output.push({id:`${page.page}:${output.length}`,kind:'exam',page:page.page,excerpt:line.slice(0,500),date,data:{title:lab.label,status:'Resultado recebido',result:`${value[1]} ${lab.unit}`}})}
  }
 }
 return output;
}
