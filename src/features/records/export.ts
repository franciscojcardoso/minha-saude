import {categories,describe,formatRecordDate,type RecordItem} from '../../domain';
/** CSV is deliberately a history export, not a full backup. */
function cell(value:string):string {
  const safe=/^[\s\uFEFF]*[=+\-@]/.test(value) || /^[\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g,'""')}"`;
}
export function recordsCsv(records:RecordItem[]):string {
  const rows=[['Tipo','Data','Registro','Detalhes','Observações'],...records.map(r=>[categories[r.kind].label,formatRecordDate(r),r.data.title||r.data.activity||r.data.description||categories[r.kind].label,describe(r),r.data.notes||''])];
  return '\uFEFF'+rows.map(row=>row.map(value=>cell(value)).join(';')).join('\r\n')+'\r\n';
}
export function recordsJson(records:RecordItem[],now=new Date()):string {
  return JSON.stringify({exportadoEm:now.toISOString(),registros:records.map(({id,kind,at,data,dateOnly})=>({id,kind,at,data,...(dateOnly?{dateOnly:true}:{})}))},null,2);
}
export function downloadText(filename:string,contents:string,mime:string):void {
  const url=URL.createObjectURL(new Blob([contents],{type:mime}));const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
