# Implantação em ambiente de teste

Não utilizar dados reais até concluir as verificações de segurança e ponta a ponta. O frontend é estático; o Supabase é responsável por autenticação, banco, arquivos e funções.

1. Criar um projeto de teste, desativar cadastro público e criar explicitamente as contas fictícias de teste. Configurar a URL oficial do aplicativo e a URL exata de redirecionamento de autenticação. Um link de medicamento pode incluir parâmetros de navegação; permitir apenas os padrões necessários e conferir o comportamento do provedor.
2. Aplicar as migrações SQL em ordem. Verificar RLS com duas contas e sem sessão. O bucket `health-documents` deve permanecer privado. O código do cliente nunca recebe a chave service role.
3. Configurar localmente `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` com os valores publicáveis do projeto. As variáveis Vite ficam visíveis no build. Não preencher nem versionar segredos, dados médicos ou credenciais administrativas.
4. Implantar a Edge Function `health-documents` no projeto de teste. Definir `SITE_ORIGIN` como a origem exata do frontend (esquema e domínio, sem caminho). A função usa as variáveis Supabase de servidor e verifica o JWT antes de acessar a chave service role. Testar CORS, limites de tamanho, assinatura dos arquivos, acesso entre proprietários, upload, download e exclusão. Não há política de upload direto no bucket.
5. Executar `npm ci`, `npm test`, `npm run build` e os testes de banco em ambiente descartável. Validar os fluxos com dados fictícios em duas sessões e em navegadores e dispositivos suportados.
6. Para Pages, revisar a configuração da origem, base relativa, redirecionamentos, HTTPS e políticas de uso; o workflow de publicação é manual. Antes de produção, revisar custos, privacidade, segurança, recuperação e limitações de push.

A função de documentos e as migrações ainda não foram validadas em Supabase real. O fluxo completo de OCR ainda precisa de testes em navegador. Web Push, backup integral e MCP ainda necessitam de validação ponta a ponta. A função MCP experimental usa credenciais opacas específicas e oferece propostas revisáveis de registros. Sua função usa service role no servidor e delega leituras a uma função SQL que valida a credencial e filtra pelo proprietário; audite todos os filtros e teste isolamento e revogação com contas reais de teste antes de disponibilizar. Credenciais expiram em 30 dias, são exibidas uma vez e devem ser tratadas como segredos. A função exige verify_jwt=false conforme supabase/config.toml e valida a credencial internamente; nunca exponha a service role. OAuth não foi implementado, as propostas de rotinas não foram verificadas em Supabase real e nem todo cliente MCP aceita credencial opaca. Não conectar como integração pronta. Não substituir o sistema anterior nem migrar dados reais sem autorização específica.

O build prepara em `public/ocr/` os arquivos locais do worker Tesseract, do núcleo WASM e do idioma português a partir das dependências instaladas. A pasta é gerada e não deve conter documentos de usuários. O OCR não envia o texto a provedores externos; os originais são enviados ao Storage privado quando o usuário solicita o upload.

## Web Push em ambiente de teste

- Gere um par VAPID para este projeto. Configure a chave pública como `VITE_VAPID_PUBLIC_KEY` no frontend e `VAPID_PUBLIC_KEY` na função; mantenha `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` e `PUSH_CRON_SECRET` exclusivamente nos segredos da função. O segredo de cron deve ser aleatório, exclusivo e ter pelo menos 32 caracteres.
- Implante `push-notifications` com a configuração de `supabase/config.toml`: a função valida o JWT do usuário para testes e o segredo exclusivo no cabeçalho `x-cron-secret` para despacho. Não exponha o segredo em JavaScript, URLs ou repositórios.
- No Vault do projeto de teste, guarde a URL HTTPS da função como `minha_saude_push_url` e o segredo correspondente como `minha_saude_push_cron_secret`. Configure pg_cron e pg_net somente depois de verificar extensão, permissões e limites do projeto. Exemplo para o editor SQL administrativo, sem valores de segredo no texto:

```sql
select cron.schedule('minha-saude-push', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'minha_saude_push_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'minha_saude_push_cron_secret')),
    body := '{"action":"dispatch"}'::jsonb,
    timeout_milliseconds := 30000
  );
$$);
```

- Verifique o status das execuções, janela de cinco minutos, reenvios limitados, revogação, pausa e confirmação antes do envio. Uma aceitação pelo serviço push não prova entrega, leitura ou tomada. Uma confirmação simultânea ao envio pode ocorrer depois da última verificação. O push pode atrasar ou ser bloqueado; use o calendário ou alarme do dispositivo como redundância.
- Em iOS, verifique suporte do navegador e instalação na Tela de Início em um dispositivo real. Teste também aba fechada, conexão indisponível, permissão negada e dispositivo revogado. Esta implementação ainda não foi validada ponta a ponta no Supabase real.
- O workflow manual de Pages recebe `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e opcionalmente `VAPID_PUBLIC_KEY` por variáveis do repositório. São valores públicos no frontend; jamais use a chave service role como chave publicável.
