import {test,expect} from '@playwright/test';

test('OCR local permite revisar resultado fictício antes de salvar',async({page})=>{
 test.setTimeout(90000);
 const documentId='70000000-0000-4000-8000-000000000001';let saved:Record<string,unknown>|null=null;
 await page.route('http://127.0.0.1:54399/**',route=>{
  const path=new URL(route.request().url()).pathname;let data:unknown=[];
  if(path.endsWith('/functions/v1/health-documents'))data={id:documentId};
  if(path.endsWith('/rpc/save_document_suggestion')){saved=route.request().postDataJSON();data='80000000-0000-4000-8000-000000000001';}
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.addInitScript(()=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'}})));
 await page.goto('/');await page.getByRole('navigation',{name:'Navegação principal'}).getByRole('button',{name:'Documentos',exact:true}).click();
 const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=500;const context=canvas.getContext('2d')!;context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);context.fillStyle='black';context.font='bold 70px Arial';context.fillText('Coleta: 15/12/2026',80,150);context.fillText('Glicose: 98 mg/dL',80,280);return canvas.toDataURL('image/png').split(',')[1]});
 await page.locator('#document-file').setInputFiles({name:'ficticio.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.getByRole('button',{name:'Enviar e extrair texto'}).click();
 await expect(page.getByRole('heading',{name:'Texto reconhecido'})).toBeVisible({timeout:70000});
 await expect(page.getByLabel('Página 1')).toHaveValue(/Glicose/i);expect(saved).toBeNull();
 const suggestion=page.locator('article').filter({hasText:'Glicose'});await expect(suggestion).toContainText('98 mg/dL');
 await suggestion.getByRole('button',{name:'Revisar e salvar'}).click();const dialog=page.getByRole('dialog',{name:'Revisar sugestão'});
 await expect(dialog.getByLabel('Data')).toHaveValue('2026-12-15');expect(saved).toBeNull();
 await dialog.getByRole('button',{name:'Salvar registro'}).click();await expect(page.getByText('Registro salvo e vinculado ao documento.')).toBeVisible();
 expect(saved).toMatchObject({p_document_id:documentId,p_at:null,p_date:'2026-12-15',p_kind:'exam',p_page:1,p_data:{title:'Glicose',status:'Resultado recebido',result:'98 mg/dL'}});
});
