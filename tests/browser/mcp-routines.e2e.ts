import {test,expect} from '@playwright/test';
test('revisão de rotina mostra antes e depois e exige confirmação',async({page})=>{
 let decisions=0;
 const before={title:'Nome antigo',quantity:'1',times:['08:00'],days:[1],start_date:'2026-01-01',end_date:null,active:false,notes:'Observação'};
 const after={...before,title:'Nome proposto',times:['09:00']};
 await page.route('http://127.0.0.1:54399/**',route=>{const path=new URL(route.request().url()).pathname;let data:unknown=[];
  if(path.endsWith('/rest/v1/mcp_routine_proposals'))data=decisions?[]:[{id:'70000000-0000-4000-8000-000000000001',changes:[{before,after}],created_at:'2026-01-01T12:00:00Z',expires_at:'2026-01-02T12:00:00Z'}];
  if(path.endsWith('/rpc/decide_mcp_routines')){expect(route.request().postDataJSON()).toMatchObject({p_approve:true});decisions++;data={status:'approved',applied:1}}
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.addInitScript(()=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'}})));
 await page.goto('/');await page.getByRole('navigation',{name:'Navegação principal'}).getByRole('button',{name:'Propostas para revisão'}).click();
 await expect(page.getByText('Nome antigo')).toBeVisible();await expect(page.getByText('Nome proposto')).toBeVisible();await expect(page.getByText('Pausada',{exact:true})).toHaveCount(2);
 page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('button',{name:'Aprovar rotinas'}).click();expect(decisions).toBe(0);
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Aprovar rotinas'}).click();await expect(page.getByText('Proposta aprovada: 1 rotina(s) aplicada(s).')).toBeVisible();expect(decisions).toBe(1);
});
