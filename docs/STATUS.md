# Estado do projeto

## Arquitetura atual (sem login · sem Supabase)
- **Frontend:** React 19 + TypeScript strict + Vite, hospedado no GitHub Pages (`base: './'`).
- **Armazenamento local:** IndexedDB (`minha_saude_db`) com migração automática única do `localStorage` legado.
- **Sincronização multi-dispositivo:** arquivos JSON particionados por mês diretamente em `data/` no repositório Git (`data/meta.json` e `data/records/YYYY-MM.json`), sincronizados via GitHub Contents API com cache de SHA para baixar/enviar apenas arquivos modificados.
- **Deploy GitHub Pages:** workflow `.github/workflows/deploy-pages.yml` configurado com `paths-ignore: ['data/**']` para que commits de medições não disparem rebuilds desnecessários.

## Funcionalidades entregues
- Shell responsivo em pt-BR sem tela de login.
- CRUD de registros de saúde (glicemia, pressão, consultas, exames, atividade física, medicamentos, bem-estar).
- Agenda de medicamentos em `America/Fortaleza` com confirmação atômica/idempotente, notificações locais e exportação `.ics`.
- Cadastro de resumos de documentos/laudos.
- Exportação e importação manual de backup `.json` com merge determinístico.
- Sincronização incremental no repositório Git (pasta `data/`).
