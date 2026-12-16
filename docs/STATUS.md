# Estado do projeto

Implementação inicial. A especificação integral está em MINHA-SAUDE-ESPECIFICACAO-CODEX.md.

Entregue nesta etapa: shell responsivo, autenticação por link mágico do Supabase, CRUD de registros, painel básico e migração inicial de tabelas e políticas RLS. O banco é a fonte de verdade; atualizações são buscadas ao abrir, focar e após gravações.

Ainda necessário antes de uso real: validação completa de campos no banco, testes de isolamento com duas contas e sem sessão, rotina/agenda de medicamentos e transações, notificações locais e Web Push com scheduler, ICS, documentos e validação de conteúdo, OCR/revisão, IA consentida, MCP autenticado, gráficos acessíveis, exportação/backup e restauração, testes ponta a ponta e revisão de segurança. Não use para dados de saúde até essas etapas e revisão de segurança estarem concluídas.

Configuração futura: criar projeto Supabase, desativar cadastro público, autorizar conta, configurar URL de redirecionamento exata e aplicar migrações. Preencher .env local com URL e chave publicável; valores VITE são públicos. Hospedagem e serviços podem ter custos. A implantação não foi realizada. A instalação de dependências e a execução de build/testes estão pendentes: o registro npm não respondeu no ambiente e o cache não contém o cliente Supabase. O workflow requer package-lock.json gerado por npm install.
