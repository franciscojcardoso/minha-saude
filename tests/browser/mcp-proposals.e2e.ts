import {test,expect} from '@playwright/test';
test('proposta só é gravada após revisão e confirmação',async({page})=>{
 let decided=0;
 const proposal={id:'70000000-0000-4000-8000-000000000001',records:[{kind:'meal',at:'2026-01-01T12:00:00Z',data:{description:'Refeição fictícia'}}],created_at:'2026-01-01T12:00:00Z',expires_at:'2026-01-02T12:00:00Z'};
 await page.route('http://127.0.0.1:54399/**',async route=>{const path=new URL(route.request().url()).pathname;let data:unknown=[];
  if(path.endsWith('/rest/v1/mcp_record_proposals'))data=decided?[]:[proposal];
  if(path.endsWith('/rpc/decide_mcp_records')){expect(route.request().postDataJSON()).toMatchObject({p_id:proposal.id,p_approve:true});decided++;data={status:'approved',inserted:1};}
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.addInitScript(()=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'}})));
 await page.goto('/');await page.getByRole('navigation',{name:'Navegação principal'}).getByRole('button',{name:'Propostas para revisão'}).click();
 await expect(page.getByText(/Refeição: Refeição fictícia/)).toBeVisible();expect(decided).toBe(0);
 page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('button',{name:'Aprovar registros'}).click();expect(decided).toBe(0);
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Aprovar registros'}).click();
 await expect(page.getByRole('status')).toContainText('Proposta aprovada');expect(decided).toBe(1);
});
