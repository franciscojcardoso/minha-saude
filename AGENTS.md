# Minha Saúde — instruções para desenvolvimento

A fonte de verdade é [docs/MINHA-SAUDE-ESPECIFICACAO-CODEX.md](docs/MINHA-SAUDE-ESPECIFICACAO-CODEX.md). Leia-a integralmente antes de alterar requisitos. Veja também docs/STATUS.md para o estado real da implementação; não declare recursos não testados como concluídos.

- Interface em pt-BR, React + TypeScript strict + Vite; GitHub Pages para conteúdo estático. O usuário solicitou acesso direto sem Supabase; a entrada padrão é local. Sincronização automática entre dispositivos ainda não foi configurada.
- Não incluir registros reais, documentos, prescrições ou segredos no código, testes, logs ou repositório. Nunca expor service role ou chaves privadas no frontend.
- RLS e validação no servidor são obrigatórias; isolamento por proprietário deve ser testado com duas contas e sem sessão antes de produção.
- Não diagnosticar, sugerir doses, compensação ou registrar tomada sem confirmação explícita. Ausência de confirmação não significa que não tomou.
- Horários de medicamentos usam America/Fortaleza; confirmações e seu registro associado devem ser atômicos e idempotentes, preservando histórico.
- Não modificar o site antigo, automações existentes ou migrar dados reais sem autorização. Não publicar antes de revisar segurança e configuração.
- Manter acessibilidade, navegação por teclado, foco visível, layout responsivo e alternativas textuais para gráficos.
- Execute testes e build após mudanças; documente limitações, configurações externas e verificações realmente realizadas.
