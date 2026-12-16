import {test,expect} from '@playwright/test';
test('credencial MCP é exibida uma vez e apenas o hash é enviado',async({page})=>{
 let body:{p_hash:string;p_can_propose:boolean}|null=null;
 await page.route('http://127.0.0.1:54399/**',route=>{const path=new URL(route.request().url()).pathname;let data:unknown=[];
  if(path.endsWith('/rpc/issue_mcp_token')){body=route.request().postDataJSON();data='70000000-0000-4000-8000-000000000001'}
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.addInitScript(()=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'}})));
 await page.goto('/');await page.getByRole('navigation',{name:'Navegação principal'}).getByRole('button',{name:'Propostas para revisão'}).click();
 await page.getByLabel('Nome da integração').fill('Cliente fictício');await page.getByRole('button',{name:'Criar credencial'}).click();
 const field=page.getByLabel('Credencial',{exact:true});await expect(field).toBeVisible();const value=await field.inputValue();
 expect(value).toMatch(/^ms_mcp_[A-Za-z0-9_-]{43}$/);expect(body).toMatchObject({p_can_propose:false});expect(body!.p_hash).toMatch(/^[a-f0-9]{64}$/);expect(JSON.stringify(body)).not.toContain(value);
 await page.getByRole('button',{name:'Já copiei'}).click();await expect(field).toHaveCount(0);
});
