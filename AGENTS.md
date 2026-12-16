# Minha Saúde — instruções para desenvolvimento

- Interface em pt-BR, React + TypeScript strict + Vite; hospedado no GitHub Pages sem tela de login (uso pessoal).
- Armazenamento local em IndexedDB (`src/idb.ts`) com migração automática de dados legados do `localStorage`.
- Sincronização multi-dispositivo diretamente na pasta `data/` do repositório Git (`data/meta.json` + `data/records/YYYY-MM.json`), com commits incrementais via GitHub Contents API e comparação por SHA para evitar trafegar meses antigos inalterados.
- Nunca salvar tokens (PAT) no código, testes, logs ou repositório; o token fica apenas no navegador de cada dispositivo.
- Não diagnosticar, sugerir doses, compensação ou registrar tomada sem confirmação explícita. Ausência de confirmação não significa que não tomou.
- Horários de medicamentos usam America/Fortaleza; confirmações e seu registro associado devem ser atômicos e idempotentes, preservando histórico.
- Manter acessibilidade, navegação por teclado, foco visível, layout responsivo e alternativas textuais para gráficos.
- Execute testes (`npm test`) e build (`npm run build`) após mudanças.
