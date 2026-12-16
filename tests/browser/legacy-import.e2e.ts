import {test,expect} from '@playwright/test';
test('prévia do JSON exige confirmação e preserva agendado',async({page})=>{
 let writes=0;
 await page.route('http://127.0.0.1:54399/**',async route=>{
  if(new URL(route.request().url()).pathname.endsWith('/rpc/import_legacy_records')){
   const body=route.request().postDataJSON() as {p_preview:boolean;p_records:Array<{data:{status:string}}>};
   expect(body.p_records[0].data.status).toBe('Agendado');
   if(!body.p_preview)writes++;
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({new:1,unchanged:0,conflicts:0})});
  }
  return route.fulfill({status:200,contentType:'application/json',body:'[]'});
 });
 await page.addInitScript(()=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'}})));
 await page.goto('/');await page.getByRole('navigation',{name:'Navegação principal'}).getByRole('button',{name:'Backup e importação'}).click();
 await page.getByLabel('Arquivo JSON').setInputFiles({name:'ficticio.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({registros:[{id:'old-1',kind:'medication',at:'2026-01-01T12:00:00Z',data:{title:'Fictício',status:'Agendado'}}]}))});
 await expect(page.getByText('1 novos', {exact:false})).toBeVisible();expect(writes).toBe(0);
 await page.getByText('Revisar 1 registros').click();await expect(page.getByText(/Status: Agendado/)).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Importar registros'}).click();
 await expect(page.getByText('Importação concluída: 1 novos, 0 já importados.')).toBeVisible();expect(writes).toBe(1);
});
