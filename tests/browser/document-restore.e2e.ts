import {test,expect} from '@playwright/test';
import {strToU8,zipSync} from 'fflate';
test('restauração de documento exige confirmação e conclui após envio',async({page})=>{
 const id='70000000-0000-4000-8000-000000000002', batch='80000000-0000-4000-8000-000000000001';
 const manifest={version:1,exported_at:'2026-01-01T12:00:00Z',timezone:'America/Fortaleza',records:[],routines:[],doses:[],documents:[{id,filename:'ficticio.pdf',mime:'application/pdf',size:5,uploaded_at:'2026-01-01T12:00:00Z'}],document_links:[]};
 let active=false,uploads=0,finished=0;
 await page.route('http://127.0.0.1:54399/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  let data:unknown=[];
  if(path.endsWith('/rpc/open_document_restore')) data=active?{id:batch,status:'active',uploading:0,ready:uploads}:null;
  else if(path.endsWith('/rpc/export_health_backup')) data={...manifest,documents:[]};
  else if(path.endsWith('/rpc/begin_document_restore')){active=true;data=batch;}
  else if(path.endsWith('/functions/v1/health-documents')){uploads++;data={id:'90000000-0000-4000-8000-000000000001'};}
  else if(path.endsWith('/rpc/finish_document_restore')){expect(uploads).toBe(1);active=false;finished++;data={records:0};}
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.addInitScript(()=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'}})));
 await page.goto('/');await page.getByRole('navigation',{name:'Navegação principal'}).getByRole('button',{name:'Backup e importação'}).click();
 const zip=zipSync({'manifest.json':strToU8(JSON.stringify(manifest)),[`documents/${id}`]:strToU8('%PDF-')},{level:0});
 await page.getByLabel('Arquivo ZIP').setInputFiles({name:'ficticio.zip',mimeType:'application/zip',buffer:Buffer.from(zip)});
 await expect(page.getByRole('button',{name:'Restaurar backup com documentos'})).toBeEnabled();expect(uploads).toBe(0);
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Restaurar backup com documentos'}).click();
 await expect(page.getByText('Restauração concluída.')).toBeVisible();expect(finished).toBe(1);
});
test('limpeza aguarda quando o envio não pode ser confirmado',async({page})=>{
 const batch='80000000-0000-4000-8000-000000000001', doc='90000000-0000-4000-8000-000000000001';let cleaned=false;
 await page.route('http://127.0.0.1:54399/**',async route=>{
  const path=new URL(route.request().url()).pathname;let data:unknown=[];
  if(path.endsWith('/rpc/open_document_restore'))data={id:batch,status:'active',uploading:1,ready:0};
  else if(path.endsWith('/rpc/pending_restore_uploads'))data=[{document_id:doc,source_id:'70000000-0000-4000-8000-000000000002'}];
  else if(path.endsWith('/functions/v1/health-documents')){const body=route.request().postData()||'';if(body.includes('cleanup-restore'))cleaned=true;data={ready:false};}
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.addInitScript(()=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'}})));
 await page.goto('/');await page.getByRole('navigation',{name:'Navegação principal'}).getByRole('button',{name:'Backup e importação'}).click();
 await expect(page.getByText(/Há um lote inacabado/)).toBeVisible();page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Limpar lote pendente'}).click();
 await expect(page.getByRole('alert')).toContainText('Um envio ainda não foi confirmado');expect(cleaned).toBe(false);
});
