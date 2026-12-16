import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function enter(page: Page) {
 await page.route('http://127.0.0.1:54399/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: new URL(route.request().url()).pathname.endsWith('/rpc/open_document_restore') ? 'null' : '[]' }));
 await page.addInitScript(() => {
  const session={ access_token:'test-token', token_type:'bearer', refresh_token:'test-refresh', expires_at:Math.floor(Date.now()/1000)+3600, expires_in:3600, user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@example.invalid'} };
  localStorage.setItem('sb-127-auth-token',JSON.stringify(session));
 });
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Cuide da sua saúde, todos os dias.'})).toBeVisible();
}
for (const width of [360, 768, 1440]) test(`painel e formulário acessíveis em ${width}px`, async ({page}) => {
 await page.setViewportSize({width,height:900}); await enter(page);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()).violations).toEqual([]);
 await page.getByRole('button',{name:'Novo registro'}).click();
 const dialog=page.getByRole('dialog',{name:'Novo registro'}); await expect(dialog).toBeVisible();
 await dialog.getByLabel('Tipo').selectOption('glucose');
 const select=dialog.getByLabel('Contexto');
 expect(await select.evaluate(el=>parseFloat(getComputedStyle(el).paddingRight))).toBeGreaterThanOrEqual(40);
 expect((await new AxeBuilder({page}).include('[role="dialog"]').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()).violations).toEqual([]);
 await page.keyboard.press('Escape'); await expect(dialog).toBeHidden();
});
test('menu móvel fechado não recebe foco e pode ser aberto',async({page})=>{
 await page.setViewportSize({width:360,height:800});await enter(page);
 const menu=page.getByRole('navigation',{name:'Navegação principal'});
 await expect(menu).toBeHidden(); const opener=page.getByRole('button',{name:'Abrir menu'}); await opener.click(); await expect(menu).toBeVisible();
 await expect(page.getByRole('button',{name:'Fechar menu'}).first()).toBeFocused(); await page.keyboard.press('Escape'); await expect(menu).toBeHidden(); await expect(opener).toBeFocused();
});
for (const width of [360, 1440]) test(`módulos e navegação acessíveis em ${width}px`, async ({page})=>{
 await page.setViewportSize({width,height:900}); await enter(page);
 for (const [label,heading] of [['Medicamentos','Medicamentos'],['Documentos','Documentos'],['Histórico completo','Histórico completo'],['Backup e importação','Backup e importação'],['Propostas para revisão','Propostas para revisão']] as const) {
  if(width===360) await page.getByRole('button',{name:'Abrir menu'}).click();
  await page.getByRole('navigation',{name:'Navegação principal'}).getByRole('button',{name:label,exact:true}).click();
  await expect(page.getByRole('heading',{name:heading,level:1})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()).violations).toEqual([]);
 }
});
