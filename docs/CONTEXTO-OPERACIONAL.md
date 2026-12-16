# Contexto operacional

Fonte de verdade: MINHA-SAUDE-ESPECIFICACAO-CODEX.md. Consultar a seção relevante antes de implementar; STATUS.md descreve o estado real.

- React/TypeScript/Vite; hospedagem estática no Pages; Supabase Auth, Postgres com RLS e Storage privado planejados.
- Dados atuais são locais ou enviados a Gist: não presumir que há autenticação ou sincronização segura. Preservar fontes para importação revisada.
- Não publicar dados reais, documentos, segredos ou prescrição; não migrar dados reais nem alterar o sistema antigo sem autorização.
- Medicamentos: America/Fortaleza; confirmação explícita, atômica, idempotente e reversível. Ausência de confirmação não prova omissão.
- Notificações e calendário devem ser genéricos. Não diagnosticar, prescrever, inferir causalidade ou salvar OCR/IA sem revisão.
- Visual clínico, objetivo e acessível; priorizar componentes testados. Validar teclado, zoom e celular.
- Para economizar contexto, ler somente os arquivos relevantes; não comprimir erros ou regras críticas. Agente adicional apenas para revisão independente quando necessário.
