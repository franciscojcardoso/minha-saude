import {test,expect} from '@playwright/test';
test('data sem hora permanece no dia informado no painel e histórico',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-15T01:00:00Z'));
 await page.route('http://127.0.0.1:54399/**',route=>{
  const path=new URL(route.request().url()).pathname;
  const rows=path.endsWith('/rest/v1/health_records')?[
   {id:'70000000-0000-4000-8000-000000000001',kind:'appointment',at:null,observed_date:'2026-12-14',data:{title:'Consulta fictícia',status:'Pendente'},updated_at:'2026-12-14T12:00:00Z'},
   {id:'70000000-0000-4000-8000-000000000002',kind:'medication',at:null,observed_date:'2026-12-14',data:{title:'Registro fictício',status:'Agendado'},updated_at:'2026-12-14T12:00:00Z'}
  ]:[];
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)});
 });
 await page.addInitScript(()=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:'test-token',token_type:'bearer',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'}})));
 await page.goto('/');const appointment=page.locator('article').filter({hasText:'Consulta fictícia'}).first();
 await expect(appointment).toContainText('14/12/2026 · hora não informada');await expect(appointment).not.toContainText('Data já passou');
 await page.getByRole('navigation',{name:'Navegação principal'}).getByRole('button',{name:'Medicamentos',exact:true}).click();
 await page.getByRole('button',{name:'Histórico de tomadas'}).click();
 const medication=page.locator('article').filter({hasText:'Registro fictício'});await expect(medication).toContainText('14/12/2026 · hora não informada');
});
