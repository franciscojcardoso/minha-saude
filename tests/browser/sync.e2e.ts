import { test, expect, type BrowserContext, type Route } from '@playwright/test';

test('duas sessões sincronizam registros e recuperam após falha de rede', async ({ browser }) => {
 type Row = { id:string; kind:string; at:string|null; observed_date:string|null; data:Record<string,string>; updated_at:string };
 const rows: Row[] = [];
 let failReads=false;
 async function mock(route: Route) {
  const request=route.request();
  if (new URL(request.url()).pathname === '/rest/v1/health_records') {
   if (request.method()==='GET') {
    if(failReads) return route.abort('internetdisconnected');
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)});
   }
   if(request.method()==='POST') {
    const input=request.postDataJSON() as Pick<Row,'kind'|'at'|'observed_date'|'data'>;
    const row={...input,id:crypto.randomUUID(),updated_at:new Date().toISOString()};rows.push(row);
    return route.fulfill({status:201,contentType:'application/json',body:JSON.stringify(row)});
   }
  }
  return route.fulfill({status:200,contentType:'application/json',body:'[]'});
 }
 async function prepare(context: BrowserContext) {
  await context.route('http://127.0.0.1:54399/**', mock);
  await context.addInitScript(() => {
   const session={access_token:'test-token',token_type:'bearer',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'}};
   localStorage.setItem('sb-127-auth-token',JSON.stringify(session));
  });
 }
 const a=await browser.newContext(), b=await browser.newContext();
 try {
  await Promise.all([prepare(a),prepare(b)]);
  const first=await a.newPage(),second=await b.newPage();
  await Promise.all([first.goto('/'),second.goto('/')]);
  await expect(first.getByRole('heading',{name:'Cuide da sua saúde, todos os dias.'})).toBeVisible();
  await expect(second.getByRole('heading',{name:'Cuide da sua saúde, todos os dias.'})).toBeVisible();
  await first.getByRole('button',{name:'Novo registro'}).click();
  const dialog=first.getByRole('dialog',{name:'Novo registro'});
  await dialog.getByLabel('Tipo').selectOption('meal');
  await dialog.getByLabel('Refeição').fill('Almoço fictício');
  await dialog.getByRole('button',{name:'Salvar registro'}).click();
  await expect(first.getByText('Refeição: Almoço fictício')).toBeVisible();
  await second.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(second.getByText('Refeição: Almoço fictício')).toBeVisible();
  failReads=true;
  await second.getByRole('button',{name:'Atualizar',exact:true}).click();
  await expect(second.getByRole('alert')).toContainText('Não foi possível atualizar', {timeout: 20000});
  await expect(second.getByText('Refeição: Almoço fictício')).toBeVisible();
  failReads=false;
  await second.getByRole('button',{name:'Atualizar',exact:true}).click();
  await expect(second.getByRole('alert')).toHaveCount(0);
  await expect(second.getByText('Refeição: Almoço fictício')).toBeVisible();
 } finally { await Promise.all([a.close(),b.close()]); }
});
