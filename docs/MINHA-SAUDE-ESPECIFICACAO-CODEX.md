# Minha Saúde — especificação funcional e técnica para reconstrução no Codex

**Versão de referência:** Minha Saúde, publicação v3, consultada em 15/12/2026.  
**Finalidade:** reproduzir, com alta fidelidade, o aplicativo pessoal de acompanhamento de saúde existente e fazê-lo funcionar de forma independente, com frontend publicado no GitHub Pages, dados privados sincronizados entre dispositivos e lembretes confiáveis.  
**Projeto existente:** Minha Saúde (ChatGPT Sites). Este documento resulta da inspeção do código-fonte da versão publicada e do histórico de desenvolvimento. Não é um prontuário, não contém registros médicos reais nem credenciais, e não deve ser usado para prescrever tratamento. As funcionalidades marcadas como **propostas** são aprimoramentos para a migração, não funcionalidades já confirmadas no site.

## 1. Contexto, objetivo e escopo

O sistema foi criado para facilitar o acompanhamento cotidiano de saúde, especialmente para quem trabalha e estuda sentado durante longos períodos. O objetivo é centralizar informações de diabetes, pressão, medicações, consultas, exames, check-ups, atividades físicas, bem-estar e documentos de saúde, reduzindo o esforço de digitação. Deve ser simples de usar em qualquer computador ou celular, sem depender do computador pessoal ligado.

O sistema tem duas formas de alimentação complementares:
1. Cadastro manual com formulários estruturados, validação e histórico.
2. Importação de fotos e PDFs com reconhecimento de texto, sugestões de registros e revisão humana; adicionalmente o ChatGPT conectado ao aplicativo consegue registrar dados fornecidos pelo usuário por meio de ferramentas MCP.

O sistema não é dispositivo médico nem serviço de urgência. Não classificar a gravidade de resultados, não sugerir doses, não recomendar compensação de medicamento esquecido, não interpretar resultados como diagnóstico e nunca marcar uma tomada sem declaração explícita do usuário.

## 2. Inventário das funcionalidades da versão atual

| Módulo | Funcionalidade existente | Observação para migração |
|---|---|---|
| Visão geral | Indicadores, registros rápidos, gráfico de medições, próximos compromissos e últimos registros | Preservar cálculo a partir dos dados reais |
| Diabetes | Cadastro, edição, exclusão e histórico de glicemia em mg/dL, contexto e gráfico | Sem metas ou diagnóstico automático |
| Pressão arterial | Sistólica, diastólica, pulso opcional, contexto, histórico e gráfico | Unidades mmHg e bpm |
| Consultas e check-ups | Compromissos, especialidade, profissional, status, orientações | Não agenda diretamente com clínicas |
| Exames | Cadastro, resultados, referência do laudo, laboratório, status e histórico | Um resultado por registro |
| Atividade física | Tipo, minutos, intensidade percebida; soma semanal; pausas do tempo sentado | Não inclui prescrição de treino ou notificação automática de pausa |
| Bem-estar | Sono, peso, humor e sintomas/observações | Sem diagnóstico |
| Medicamentos | Rotinas recorrentes; agenda por dia; confirmação, desfazer, histórico, pausar/reativar | Configuração expressa de horários e dosagem |
| Lembretes do painel | Banner, notificação do navegador, som opcional e teste | Dependem de painel em execução, permissões e dispositivo |
| Lembretes com painel fechado | Exportação de calendário ICS e automações ChatGPT já configuradas fora do site | Push remoto próprio é **proposto** para migração |
| Documentos | Upload privado PDF/JPG/PNG/WEBP, download, releitura e exclusão | Até 12 MB; OCR local |
| Importação | PDF.js, Tesseract.js em português, sugestões por regras e revisão | LLM direto no site é **proposto**, não existe chamada à API no código atual |
| Histórico completo | Busca textual, filtros de categoria e período, edição e exclusão | Preservar ligação da agenda com histórico |
| Exportação | CSV e JSON dos registros de saúde; ICS das rotinas | Exportação completa (rotinas, doses, arquivos) é **proposta** |
| MCP | Leitura do esquema, registros, documentos e rotinas; gravação de registros e rotinas | Requer servidor autenticado; não é hospedável diretamente no Pages |
| Privacidade | Site privado, login ChatGPT, dados vinculados ao ID do proprietário, arquivos privados | Substituir auth e backend por serviços equivalentes |

## 3. Interface e fidelidade visual

### 3.1 Estrutura

- Idioma pt-BR. Nome "Minha Saúde", subtítulo "Diário pessoal". Logotipo: quadrado verde com cantos arredondados e ícone de atividade/pulso branco.
- Sidebar fixa no desktop, 258 px de largura, fundo branco, borda cinza esverdeada; em telas até 1170 px reduz para 229 px; até 760 px vira menu lateral móvel com overlay, hambúrguer e fechar.
- Ordem da navegação: Visão geral; seção ACOMPANHAMENTO: Diabetes, Pressão arterial, Consultas e check-ups, Exames, Atividade física, Medicamentos, Bem-estar; seção ARQUIVOS E REGISTROS: Documentos, Histórico completo.
- Rodapé da sidebar contém "Seu espaço privado / Registros na sua conta" e aviso de acompanhamento pessoal. Não exibir dados pessoais na página de login ou shell público.
- Barra superior fixa durante rolagem, aproximadamente 76 px; breadcrumb Minha Saúde > seção atual; botão Atualizar (ícone refresh); menu Exportar (Baixar CSV, Baixar JSON); botão verde "Novo registro". No móvel, compactar; manter atualização acessível, mesmo se o ícone não aparecer como no original.
- Conteúdo com largura máxima aproximada de 1570 px e padding de 30 px; em telas pequenas 15 px. Cards brancos, contornos suaves, arredondamento 16 px, sombra discreta, divisórias, hierarquia tipográfica forte.
- Usar Lucide React ou ícones equivalentes: Activity, LayoutDashboard, Droplet, HeartPulse, CalendarDays, FlaskConical, Footprints, Pill, Moon, FolderOpen, ClipboardList, Plus, Clock, CheckCircle2, Bell, BellRing, Download, Search, Pencil, Trash2, RefreshCw, Chevron etc.
- Design responsivo: quatro cards no dashboard desktop; duas colunas em tablet/celular; painéis lado a lado e empilhados conforme largura; linhas de histórico se reorganizam; diálogos cabem no viewport. Não usar tabela gigante horizontal para dados no celular.
- Feedbacks: skeleton ou carregando, estado vazio com CTA útil, erros legíveis, botão indisponível durante envio, toast de confirmação, confirmação de exclusão.

### 3.2 Tokens visuais observados

| Token | Valor original |
|---|---|
| Fundo | #F4F7F7 |
| Superfície | #FFFFFF |
| Texto | #182D36 |
| Texto secundário | #52666E |
| Borda | #DCE5E5 |
| Primária | #007862 |
| Primária hover | #00604F |
| Foco | #007C6B, 3 px |
| Sidebar selecionada | fundo #E1F2EC, texto #006B57 |
| Raio card | 16 px |
| Raio botão | 9 px |
| Sombra | 0 2px 7px rgba(22,49,57,.04) |
| Tipografia | Arial, Helvetica, sans-serif; base 16 px; título 28–37 px |
| Glicemia | fundo #DEF3EC, ícone #007B64 |
| Pressão | fundo #E1F0FB, ícone #0565A3 |
| Consultas | fundo #ECE8FB, ícone #6540B4 |
| Exames | fundo #FFF1D8, ícone #9B6200 |
| Exercício | fundo #E3F2E6, ícone #277645 |
| Medicamentos | fundo #FCE7ED, ícone #AA3E66 |
| Bem-estar/documentos | fundo #E7EFF2, ícone #466575 |

Acessibilidade: considerando baixa visão, manter alto contraste, zoom de 200%, fontes em rem; texto funcional de preferência 16 px; alvos de toque de pelo menos 44 px quando viável; navegação por teclado, foco visível, labels associados a campos, ícones com aria-label, estados por texto e ícone (não só cor), skip link e respeito a prefers-reduced-motion. Gráficos devem oferecer lista/tabela de valores como alternativa acessível (melhoria proposta). No original alguns metadados têm fontes menores; não copiar essa fragilidade.

## 4. Visão geral

1. Cabeçalho com data atual localizada; título "Cuide da sua saúde, todos os dias."; texto de organização; botão Importar documento.
2. Quatro cards clicáveis: última glicemia (valor, unidade, contexto, data), última pressão (sistólica/diastólica, unidade, data), atividade na semana (soma dos minutos de segunda-feira até agora e número de atividades), compromissos (contagem de exames e consultas em Agendado/Pendente).
3. Registro rápido de Glicemia, Pressão, Atividade e Medicamentos. Os três primeiros abrem modal com categoria selecionada; Medicamentos abre a agenda.
4. Gráfico "Evolução das medições": alternador Glicemia/Pressão arterial, períodos 7/30/90 dias, eixo temporal e unidade, pontos reais, legenda e número de medições. Glicemia uma linha #007E69; pressão duas linhas (sistólica #0369A1, diastólica #8B5CF6). Não criar pontos fictícios; sem registros, mostrar estado vazio. Mostrar valores individuais, sem inventar faixas clínicas. Original usa SVG próprio com escala dinâmica; pode usar Recharts na reconstrução.
5. Próximos compromissos: até quatro exames/consultas de status Agendado/Pendente, ordenados por data. Compromissos antigos não resolvidos aparecem com "Data já passou"; botão Ver todos, registrar exame ou agendar consulta.
6. Últimos registros: até cinco, ícone de categoria, título, detalhes, data/hora, edição e acesso ao histórico.
7. Banner amarelo de horários de medicamento de hoje vencidos sem confirmação, quando houver; botão "Abrir agenda". Não chamar "medicamento não tomado" apenas por falta de confirmação.

## 5. Registros manuais: campos e regras

Todo registro tem UUID, categoria, data/hora local (original YYYY-MM-DDTHH:mm), objeto data e Observações (notes, opcional). O formulário "Novo registro" tem seletor de tipo, data/hora, campos específicos, cancelar e salvar. Mudar tipo limpa os campos específicos. Registro salvo aparece imediatamente no histórico e em outro dispositivo após leitura/sincronização. Editar preserva o ID; exclusão pede confirmação. Não inventar valores ausentes. Números aceitam decimais e são não negativos; validar valores finitos, unidades, opções e datas também no backend. Não alterar prescrição com validação automática.

| Categoria / chave kind | Campos originais (asterisco: obrigatório) |
|---|---|
| Diabetes / glucose | value* (Glicemia mg/dL); context* (Em jejum, Antes do café, Após o café, Antes do almoço, Após o almoço, Antes do jantar, Após o jantar, Ao deitar, Outro) |
| Pressão / pressure | systolic* (mmHg); diastolic* (mmHg); pulse (bpm); context (Em repouso, Após atividade, Ao acordar, Ao deitar, Outra) |
| Consultas e check-ups / appointment | title*; specialty; professional (profissional ou clínica); status* (Agendado, Realizado, Pendente, Cancelado); followup (orientações/próximos passos) |
| Exames / exam | title*; status* (Agendado, Realizado, Pendente, Resultado recebido, Cancelado); result (valor e unidade como no laudo); location (laboratório/clínica); reference (referência do laudo) |
| Atividade física / exercise | activity* (Caminhada, Musculação, Alongamento, Pausa do tempo sentado, Bicicleta, Corrida, Natação, Outro); duration* (min); intensity (Leve, Moderada, Intensa, Não avaliada) |
| Medicamento manual / medication | title*; quantity (dose utilizada, texto livre); status* (Tomado, Não tomado, Agendado) |
| Bem-estar / wellbeing | sleep (h); weight (kg); mood (Bem, Regular, Cansado, Com desconforto, Outro); symptoms (texto) |

Todas as categorias têm notes. O registro manual de medicamento é distinto de rotina e confirmação de tomada automática; não alterar o estado de uma ocorrência sem vínculo explícito com ela.

As páginas de categoria mostram título, botão adicionar, gráfico para diabetes e pressão, histórico com busca por campos, filtros Todos/7/30/90 dias, edição e exclusão. Histórico completo permite filtrar todas as categorias; ordenar por data decrescente. Mostrar estados vazios específicos.

## 6. Medicamentos: núcleo do sistema

### 6.1 Cadastro de rotina

Campos: nome obrigatório (até 200 caracteres), dose prescrita em texto (até 150 caracteres), lista de um ou mais horários HH:mm (24h, até 24, sem duplicidade), dias da semana (0 domingo a 6 sábado, no mínimo um, todos selecionados por padrão), data inicial (hoje), data final opcional, observações (até 1000 caracteres), ativo/pausado. Horário de referência fixo America/Fortaleza, inclusive em dispositivos em outro fuso. Não preencher doses automaticamente nem pressupor horários ausentes.

A tela tem título, botão Cadastrar medicamento, três cards (Medicamentos ativos, Tomadas de hoje confirmadas/total, Próximo horário hoje), painel Lembretes de medicamentos, e abas Agenda de tomadas, Meus medicamentos, Histórico de tomadas.

Aba Meus medicamentos: lista com nome, dose, frequência, chips de horários, observações, status Ativo/Lembretes pausados; ações editar (lápis), Pausar avisos/Reativar avisos e Adicionar. Pausar tira as ocorrências não confirmadas do planejamento enquanto inativa, sem destruir confirmações históricas. Rotina com múltiplos horários deve ser um único cadastro. Validação de edição baseada no ID; evitar duplicatas por nome normalizado e revisar variantes. O MCP atual evita duplicata por nome; a interface original não aplicava a mesma regra de duplicidade, corrigir na migração.

### 6.2 Agenda e geração de ocorrências

- Data selecionável com dia anterior/próximo, date picker e botão Hoje. Mostrar data em português e fuso de Fortaleza.
- Uma ocorrência identifica {routineId, scheduledAt}; scheduledAt = dia + T + hora local. Gerar somente se rotina ativa, data entre início e fim inclusive, dia da semana pertencente à rotina, horário cadastrado.
- Combinar agenda calculada com confirmações persistidas. Se rotina pausada ou editada após confirmação, manter a confirmação histórica visível. Original mantém confirmações, mas não versiona todas as antigas programações; versão nova deve usar snapshot de nome/dose da tomada ou histórico de versões para evitar reescrever o passado.
- Ordenar por hora e, em empate, por nome. Exibir hora, ícone, medicamento, dose, estado e ação. Estados: "Agendado" (futuro), "Sem confirmação" (horário chegou/passou), "Tomado" (confirmado). Não confundir pendência com certeza de omissão.
- Barra de progresso confirmadas/total e porcentagem. Card próximo horário considera apenas ocorrências futuras de hoje ainda não confirmadas.
- "Já tomei": confirmação explícita grava scheduledAt e confirmedAt (hora efetiva de registro) e insere um registro de saúde medication com status Tomado, dose e observação sobre horário programado. Não registrar tomada só porque chegou notificação ou o usuário clicou nela. Bloquear datas futuras; se confirmar antes do horário no próprio dia, exigir aviso e confirmação de que já ocorreu (igual ao original). Não incentivar mudar horários.
- Operação atômica e idempotente: transação de confirmação + histórico; índice único (owner_id, routine_id, scheduled_at). Repetir clique ou confirmar em duas máquinas não duplica registros.
- "Desfazer": confirmar a intenção e retirar a confirmação e o registro de saúde vinculado juntos, sem apagar rotina. Se registro originado da agenda, editar/excluir pelo fluxo de desfazer (não direto no CRUD geral). A versão proposta pode registrar auditoria privada da correção.
- Aba Histórico de tomadas: busca, filtro Todos/7/30/90 dias, registros confirmados e manuais, botão Registro manual.

### 6.3 Lembretes existentes no site

**Painel aberto** significa que uma aba ou janela mantém a aplicação em execução (não é a mesma coisa que aba em primeiro plano). Timer atual atualiza horário a cada 10 segundos; recarrega rotinas e confirmações a cada 60 segundos, ao focar a janela e ao voltar da aba oculta. Com o lembrete habilitado, detecta horários de hoje sem confirmação quando scheduledAt <= agora. Envia uma notificação por ocorrência por dispositivo, limitada a ocorrências com atraso de até 60 minutos. Usa Set em memória + chaves localStorage med-notified:<routineId>@<scheduledAt>, remove chaves anteriores a 7 dias. Preferências locais: med-reminders on/off, med-sound on/off.

Painel de lembretes:
- Ativar lembretes solicita permissão Notification ao navegador por gesto explícito, registra service worker; Desativar avisos desativa o emissor local.
- Expandir "Configurar notificações e calendário": estado da permissão, Permitir, Ligar/Desligar som, Baixar calendário e Testar notificação.
- AudioContext sintetiza sequência de três sinais (520, 660, 520 Hz, aproximadamente 0,26 s cada), se permitido e previamente ativado por gesto; silêncio quando bloqueado.
- Banner no app continua exibindo horários sem confirmação mesmo quando notificações do sistema estão bloqueadas.
- Mensagem da notificação é genérica (privacidade): "Minha Saúde · Lembrete de medicamento"; corpo "Há um horário na sua agenda. Clique para conferir e confirmar." Não expor nome/dose na tela bloqueada por padrão.
- Clique abre ou foca a janela do sistema e navega à agenda com ocorrência destacada: /?view=medication&dose=<routineId>@<scheduledAt> codificado. Se mudou rotina, confirmação já ocorreu, ou usuário precisa entrar, mostrar a agenda corretamente e não confirmar automaticamente.
- Service worker atual (medication-sw.js) trata instalação, ativação e notificationclick. **Não possui handler push nem agenda remota.** JavaScript em aba de navegador pode sofrer suspensão; não garantir alarmes quando fechada.

**Painel fechado** significa que a aplicação não está executando na aba. A versão atual oferece duas alternativas:
1. Exportar arquivo minha-saude-lembretes.ics. Um evento recorrente por horário ativo, DTSTART UTC derivado de America/Fortaleza, duração 5 min, RRULE DAILY ou WEEKLY com BYDAY, UNTIL se houver fim, UID estável, VALARM no horário, evento CLASS:PRIVATE, texto genérico sem nome/dose, link da agenda. Usuário importa no calendário do celular/computador e habilita avisos. Ao mudar/pausar rotina, atualizar eventos do calendário manualmente; importação não sincroniza automaticamente. Não apagar compromissos não relacionados.
2. Quatro automações diárias do ChatGPT foram configuradas nas horas 07:00, 08:00, 12:00, 20:00 (Fortaleza), agrupando medicamentos de horários iguais e incluindo link à agenda. O conteúdo retrata a rotina informada pelo usuário. São tarefas externas ao site, não existem no servidor do GitHub Pages e não se transferem com o código. Os lembretes atuais enviam mensagem; não confirmam tomada nem verificam automaticamente a adesão. Não manter duas agendas concorrentes sem revisar configuração. O novo sistema deve permitir mudar horários sem editar código.

IA jamais decide se o usuário deve tomar ou pular uma dose a partir de um atraso. Se chegou alerta atrasado, somente perguntar se já tomou e mostrar o horário cadastrado.

## 7. Documentos, OCR e inteligência

### 7.1 Tela Documentos

Layout: card Importar um documento com dropzone; card lateral Importação com ChatGPT explicando o fluxo; card inferior Documentos salvos. Escolher arquivo pelo seletor, arrastar ou usar câmera através do seletor no celular. Aceitar PDF, JPEG/JPG, PNG, WEBP até 12 MB. Validar também conteúdo/magic bytes do arquivo no backend, não apenas extensão. Ações "Enviar e extrair texto" e "Apenas guardar". Guardar arquivo original em storage privado do usuário. Mostrar nome, tamanho e data de upload, botões ler novamente, baixar e excluir; excluir original exige confirmação e não deve apagar os registros extraídos.

### 7.2 Reconhecimento local já existente

- PDF.js extrai texto de PDFs com camada textual, até 10 primeiras páginas. Se página tem <30 caracteres úteis, renderizar canvas escala 1,8 e aplicar OCR.
- Tesseract.js com modelo português por; worker local e arquivos wasm/linguagem carregados do app. Fotos passam por OCR diretamente. Progresso em português, liberar canvas/worker/documento depois. O processamento ocorre no dispositivo; original salvo na conta privada se usuário escolheu upload.
- Texto reconhecido é editável; "Detectar dados" reaplica regras e "Copiar texto" copia o reconhecido.
- Regras de sugestão atuais reconhecem: HbA1c (%), glicose/glicemia (mg/dL), colesterol total, HDL, LDL, triglicerídeos, creatinina, ureia (mg/dL), pressão arterial no formato sistólica/diastólica (mmHg). Detectam data em dd/mm/aaaa associada à coleta/medição/exame/realizado em; original usa 00:00 como horário de uma data detectada. Se data ausente, fica pendente de confirmação; na migração representar data sem hora separadamente, para não inventar horário.
- Resultados laboratoriais sugeridos são exam com status Resultado recebido; pressão é pressure. Mostrar "Dados sugeridos", cada um com "Revisar e salvar"; abrir formulário editável, guardar observação sobre origem do documento e retirar item da lista após salvar. Se nada reconhecido, orientar registro manual ou análise via ChatGPT.
- Não usar valores de referência como se fossem medidos, não converter unidades arbitrariamente, não preencher campos ausentes. Campo data, resultado e unidade precisam ser verificáveis. Vincular o ID do documento ao registro na nova versão (no original existe apenas referência textual em notes).

### 7.3 IA e integração com ChatGPT

No site atual, não há uma chave OpenAI nem chamada de LLM inserida na aplicação. O OCR e regras são locais. A etapa de IA mais abrangente acontece quando usuário envia imagem/PDF no ChatGPT e pede para analisar e, depois de revisar e confirmar, inserir os dados no sistema conectado via MCP.

**Proposta para a nova versão:** além de OCR local, oferecer botão "Extrair com IA" opcional. Backend autenticado chama API multimodal usando credencial guardada somente no servidor, após consentimento claro para enviar o documento ou texto ao provedor. Retorna JSON estruturado com categoria, data (ou null), resultado, unidade, origem (página/trecho) e incertezas; mostra preview, permite corrigir e escolher registros, exige confirmação e grava lote idempotente. Não inventar, não interpretar clinicamente, não enviar documento automaticamente a serviços externos. Prever custos, limite de tamanho e taxa. Sem credenciais, OCR/manual continuam funcionando; não simular IA remota.

## 8. Histórico e exportação/migração

- Histórico completo de todos os registros, ordenado por data/hora decrescente; busca textual (título, detalhes, observações, data), categoria e período. Não carregar dados de outros usuários.
- Exportação atual CSV UTF-8 com BOM, delimitador ponto-e-vírgula; colunas Tipo;Data;Registro;Detalhes;Observações. Escapar aspas/quebras e valores que possam disparar fórmulas na planilha. JSON atual tem exportadoEm e registros: [{id,kind,at,data}]. Ambos exportam registros históricos, **não** constituem backup integral de rotinas, confirmações, documentos ou agenda. ICS exporta horários mas deliberadamente não contém nomes/doses.
- Nova versão: criar backup privado integral opcional (JSON versionado com esquema, rotinas, tomadas, associação com documentos, timezone e metadados; documentos em download protegido/ZIP opcional). Implementar pré-visualização de importação, validação, resolução de conflito por ID e chave de ocorrência, deduplicação, relatório de importação e cancelamento. Nunca considerar um registro agendado como tomado durante importação.
- Migração dos dados reais: exportar JSON do painel vigente, baixar documentos de forma privada e reconstituir as rotinas via consulta autorizada/entrada manual. Confirmações históricas devem manter data/hora e referência, quando disponíveis; não reconstruir vínculo inventando informação. Não colocar esses dados, nomes/doses reais, arquivos ou backups no GitHub. Use somente fixtures fictícias no código e nos testes; registre a prescrição real separadamente na conta autenticada.
- O documento de especificação não altera nem exporta o banco existente. Preservar o original até validar a versão independente.

## 9. Arquitetura da versão atual (referência de implementação)

- Frontend React 19, TypeScript e CSS próprio, Lucide React, SVG; app Next/Vinext, Vite e Cloudflare Worker.
- Backend: rotas Next na mesma origem. Drizzle ORM e Zod. Cloudflare D1 (SQLite) para registros, rotinas e confirmações. Cloudflare R2 para binários dos documentos, chave health/<owner>/<id>. A autenticação ChatGPT Sites fornece identidade no servidor; cada query é limitada pelo owner; respostas com dados de saúde usam Cache-Control no-store. Proteger upload, download e exclusão.
- Arquivos relevantes da versão v3: app/dashboard.tsx (navegação, formulários, gráficos, documentos, exportação), app/medication-panel.tsx (agenda/UI, hook de lembretes), app/globals.css (design responsivo), lib/health.ts (categorias, validação, formatadores), lib/import-document.ts (PDF/OCR/regras), lib/medications.ts (Fortaleza, slots, ICS), db/schema.ts (tabelas), app/api/records/route.ts, app/api/medications/route.ts, app/api/documents/route.ts, app/api/documents/file/route.ts, app/mcp/route.ts, app/chatgpt-auth.ts, public/medication-sw.js.
- APIs atuais: GET/POST/DELETE /api/records; GET/POST /api/medications (save, pause, confirm, undo); GET/POST/DELETE /api/documents; GET /api/documents/file?id=...; POST /mcp (JSON-RPC). Autenticação obrigatória; validação Zod; IDs UUID, atualização do owner via servidor e restrição de origem das operações. Não confiar no owner enviado pelo cliente.

### 9.1 Esquema real (D1; nomes lógicos)

| Tabela | Colunas | Regras |
|---|---|---|
| health_records | id, owner, kind, at, data (JSON), updated_at | índice owner, at; data objeto de strings |
| health_documents | id, owner, filename, mime, size, uploaded_at | índice owner; binário em R2 |
| medication_routines | id, owner, title, quantity, times (JSON string[]), days (JSON number[]), start_date, end_date, active, notes, created_at, updated_at | índice owner; active armazenado como string true/false; end_date vazia quando indefinida |
| medication_doses | id, owner, routine_id, scheduled_at, confirmed_at, record_id | índices owner/scheduled_at e record_id; ID determinístico a partir da ocorrência; confirmação e health_record inseridos em lote |

### 9.2 MCP atual

Servidor JSON-RPC /mcp com server/discover, tools/list e tools/call; identifica usuário autenticado. Não precisa criar um segundo plugin no Sites. Ferramentas existentes:
- consultar_estrutura(): categorias e campos válidos;
- listar_registros(kind?): lê até 500 registros próprios;
- registrar_dados(registros:[{kind,at,data}]): insere lote de 1–50 após mostrar dados extraídos e obter validação do usuário, valida categorias/campos; um resultado por registro;
- listar_documentos(): metadados dos originais, até 100;
- listar_rotinas_medicamentos(): lista horários, doses e rotinas próprias, sem prescrever;
- consultar_agenda_medicamentos(data?): consulta data YYYY-MM-DD, default hoje em Fortaleza, informa medicamento, dose, horário e confirmação;
- salvar_rotinas_medicamentos(rotinas:[{id?,title,quantity,times,days,startDate?,endDate?,notes?}]): lote 1–20; lista existente previamente; somente dados expressamente confirmados; ID para atualizar; sem ID cria; evita nomes duplicados normalizados; preserva datas/observações quando omitidas e status existente; não confirma nenhuma tomada.

Na migração, MCP não roda no GitHub Pages. Implementar servidor remoto com OAuth/identidade, ferramentas restritas por usuário, schemas JSON, validação e consentimento. Só disponibilizar para o ChatGPT/Codex se a conta/cliente suportar conexão a MCP remoto. O Codex escrever código não é o mesmo que conectar permanentemente o ChatGPT à base de saúde. Nunca expor URL de ferramenta que escreva dados sem autenticação.

## 10. Arquitetura independente recomendada (proposta)

**GitHub Pages hospeda arquivos estáticos, não executa backend/cron/MCP.** O código do front pode ser público mesmo com repositório privado. Dados médicos, chaves e documentos não devem ser publicados junto do site. LocalStorage guarda preferências por dispositivo, não é banco sincronizado. A solução recomendada é:

```text
Celular / computador
     |  HTTPS, login, PWA
GitHub Pages — React + TypeScript + Vite
     |  HTTPS, sessão autenticada (JWT)
Supabase Auth + PostgreSQL (RLS por proprietário) + Storage privado
     |  Edge Functions / backend com segredo e validação
     +-- OCR opcionalmente local no navegador
     +-- extração IA opcional via provedor, consentida
     +-- scheduler/cron --> Web Push --> service worker --> agenda
     +-- servidor MCP remoto autenticado (opcional)
```

Supabase é uma recomendação arquitetural, não uma dependência já existente. Pode ser substituído por outro backend com autenticação, banco, storage, scheduler e segredos equivalentes. Não prometer custo zero permanente, verificar limites e custos do plano. GitHub Pages documenta que não deve ser utilizado para transações sensíveis, inclusive envio de senhas; prefira login hospedado pelo provedor de identidade/SSO e faça chamadas protegidas diretamente ao backend HTTPS. Se a política do Pages ou os requisitos de privacidade não forem adequados, hospedar também o frontend em outro serviço com acesso privado (por exemplo, Cloudflare Pages/Workers), sem expor a saúde. Não publicar até revisar a configuração.

### 10.1 Stack, estrutura e deploy

- Front: Vite, React, TypeScript strict, React Router (HashRouter ou rota via query compatível com Pages), CSS tokens, Lucide, Zod, PDF.js, Tesseract.js. Testes Vitest/Playwright. PWA com manifest + service worker, ícones, base URL relativa ao repositório.
- Backend: Supabase Auth com cadastro público desabilitado para uso pessoal, usuário autorizado explicitamente, sessão/JWT. Postgres com migrações SQL versionadas e RLS em cada tabela. Storage bucket privado com política por owner, acesso via JWT/URL assinada curta. Edge Functions autenticadas e transações SQL/RPC para confirmação, desfazer, importação, mudança de rotina. Agendador backend para push.
- Adaptar URLs absolutas do original ("/ocr/", "/medication-sw.js", "/favicon.svg", "/?view=medication") à base do projeto Pages. Usar import.meta.env.BASE_URL. Registrar worker dentro do escopo do app, configurar manifest start_url/scope corretos; não capturar outros apps no mesmo domínio. OAuth redirects precisam apontar para URL oficial exata.
- Build com npm ci, tsc --noEmit, lint, testes, npm run build, publicação em dist pelo GitHub Actions; configurar Settings > Pages > GitHub Actions; HTTPS. Não publicar .env, arquivos privados, dumps, source maps contendo configuração sensível ou dados. Variáveis VITE_* são públicas no bundle: somente URL do backend e chave publicável/anon apropriada, com RLS comprovada; jamais colocar service_role, VAPID privada, OPENAI_API_KEY ou segredo de cron.
- Para evitar dados de saúde no cache offline, service worker armazena apenas app shell e assets públicos; API/arquivos privados network-only/no-store. Não criar cache de dados pessoais em computadores compartilhados. Se implementar offline clínico no futuro, requer projeto de segurança separado.
- Banco é a fonte de verdade. Sincronizar ao abrir, voltar ao foco, atualizar e depois de gravação; opção realtime com autorização; mostrar erro de rede e retentativa, evitar salvar duas vezes. Logout limpa visualização e estado de cliente, revoga sessão conforme provedor.

Estrutura sugerida:
```text
minha-saude/
  AGENTS.md
  docs/PROJECT_CONTEXT.md
  docs/REQUIREMENTS.md
  src/
    app/              # shell, rotas, providers de sessão
    features/
      dashboard/ records/ medication/ documents/ notifications/
    domain/           # tipos, schemas, recurrence, dates, record mapping
    services/         # auth, database, storage, import/export, OCR
    components/       # cards, dialogs, charts, navigation
    styles/           # tokens e responsividade
  public/             # manifest, ícones, worker, assets OCR
  supabase/
    migrations/       # esquema, índices, RLS, RPC, scheduler
    functions/        # push, extração IA, importação, MCP se suportado
  tests/
  .github/workflows/deploy.yml
  .env.example         # nomes/valores de exemplo não secretos
```

### 10.2 Banco proposto e controle de acesso

Portar as quatro tabelas do original. Usar UUID, owner_id UUID referenciando auth.users, data JSONB, timestamp com timezone (timestamptz) para instantes; preservar horário local e timezone America/Fortaleza para gerar recurrences. times e days podem ser arrays Postgres ou tabelas normalizadas. Boolean active, end_date NULL. Para ocorrências, UNIQUE(owner_id,routine_id,scheduled_at), FK rotina e registro com proprietário coerente. Confirmed_at deve ser horário real da confirmação; scheduled_at o instante programado. Snapshot de nome/dose conforme informado no momento, versionamento de rotina para preservar história. Dividir dados públicos da configuração privada. Índice em owner+at e owner+scheduled_at; validar datas e intervalos no servidor.

Adicionar (proposto):
- push_subscriptions: owner_id, endpoint único, p256dh, auth, device_label, enabled, created_at, last_seen; protegido por RLS.
- notification_deliveries: owner_id, occurrence_key, subscription_id, scheduled_at, attempted_at, delivered_at, status, error_code; UNIQUE(occurrence_key,subscription_id,channel). Não chamar enviado de "lido".
- import_batches / record_document_links: idempotência, referência de origem e página, associação ao registro.
- audit_events: correções, verificações de importação e alterações administrativas, sem copiar conteúdo clínico nos logs.
- Cada tabela habilita RLS: SELECT/UPDATE/DELETE apenas auth.uid() = owner_id; INSERT WITH CHECK auth.uid() = owner_id; UPDATE USING e WITH CHECK. Negar acesso anônimo, validar também na API, restrições equivalentes no Storage. Operações usando segredo de serviço exigem validação de proprietário no servidor. CORS restrito à origem legítima, não tratar CORS como autenticação. Não registrar payloads sensíveis em console, analytics, logs ou URLs. Testar isolamento entre dois usuários e sessão ausente.

## 11. Web Push verdadeiro com painel fechado (proposta prioritária)

A implementação deve conservar alertas locais, ICS e permitir canal independente com o aplicativo fechado, sem depender das quatro automações do ChatGPT. Não usar setTimeout, setInterval, service worker sozinho ou GitHub Actions como garantia de alarme pontual; cron de backend + Web Push. Web Push depende de HTTPS, dispositivo compatível, permissão do usuário, sistema operacional, conexão e serviço push. Push pode ser atrasado ou bloqueado por economia de energia; nunca prometer entrega em horário exato. No iOS verificar requisitos de instalação como PWA na Tela de Início e compatibilidade real. Oferecer ICS/alarme do celular como redundância. Não substituir acompanhamento médico.

Fluxo:
1. Usuário entra na conta, vai a Medicamentos > Configurar notificações e calendário. Estado de cada canal: in-app, som, push deste dispositivo, calendário e integração ChatGPT.
2. Ativar push mediante clique: registrar SW, pedir Notification.permission, verificar PushManager, obter subscription com chave VAPID pública, salvar inscrição vinculada ao usuário no backend. Mostrar estado honesto. Só chave privada VAPID no servidor. Permitir remover dispositivos e revogar inscrição.
3. Scheduler roda regularmente (por exemplo, a cada minuto) no serviço de backend com autorização exclusiva. Calcula ocorrências para America/Fortaleza, reconsidera rotina atual, não dispara se pausada, inativa, fora do intervalo ou já confirmada. Trata atraso por janela configurável; evitar avalanche de alertas antigos. Gerar chave idempotente; ler estado antes de enviar. Não depender de relógio do cliente para a origem do evento.
4. Edge Function envia Web Push com payload mínimo, título/corpo genérico por padrão, ID opaco/rota interna da ocorrência, TTL apropriado e tag deduplicadora. Separar estados agendado, tentativa, enviado/erro e assinatura expirada. Remover/inativar endpoints 404/410; retry limitado e backoff apenas em falhas transitórias; não reenviar durante confirmação.
5. SW trata push event, event.waitUntil(registration.showNotification(...)); notificationclick fecha alerta e abre/foca URL correta sob base path, autenticação se necessário, seleciona data e ocorrência, scroll/destaque. Validar route same-origin/escopo; evitar XSS/open redirect. Não confirmar a tomada diretamente ao clicar na notificação. Confirmar somente em tela autenticada após clique explícito em "Já tomei".
6. Gravar confirmação atômica e sincronizar entre dispositivos. Quando usuário confirmar num dispositivo, o outro deixa de emitir próximos avisos para a mesma ocorrência; alertas já entregues podem continuar visíveis até abrir/fechar, a tela mostra confirmação atual. Evitar duplicar aviso local + push no mesmo dispositivo; preferir push quando ativo, fallback local se serviço não disponível, tag estável e regras de deduplicação.
7. Teste de notificação: enviar pelo backend um push de teste inofensivo; indicar sucesso de tentativa, não alegar entrega sem confirmação. Verificar aba fechada, browser em segundo plano, permissão negada, offline, dispositivo revogado e fuso diferente.
8. Calendário ICS como opção de redundância e ChatGPT como canal opcional. A migração deverá configurar lembretes/ajustar links para a nova URL só após confirmar funcionamento. A lógica de agendamento é derivada de rotinas, nunca hardcoded com medicamentos/doses reais.

## 12. Plano de implementação e critérios de aceite

Implementar incrementalmente, sem publicar dados de produção até isolamento confirmado.

| Etapa | Entrega | Aceite |
|---|---|---|
| 1 | Shell visual, navegação responsiva e login | Sem login, nenhum registro visível; acessibilidade teclado/mobile |
| 2 | SQL/RLS/storage e CRUD de saúde | Mesmos registros aparecem em duas máquinas autenticadas; usuário diferente não acessa |
| 3 | Dashboard e filtros | Métricas corretas, gráficos sem dados falsos e períodos 7/30/90 |
| 4 | Rotina/agenda/histórico | Múltiplos horários/dias, editar/pausar, confirmar/desfazer, idempotência |
| 5 | Lembrete local/ICS | Permissão, teste de som/aviso, link direciona à tomada; ICS genérico |
| 6 | Backend de Web Push | Testar envio com aba fechada, duplicidade e pausa; fallback explícito |
| 7 | Documentos/OCR | PDF textual, escaneado, foto, rejeição de tipos inválidos, revisão antes de gravar |
| 8 | MCP/IA opcional | Autenticação, consentimento, registros sugeridos, ausência de segredos no frontend |
| 9 | Exportação/backup/migração e deploy | CSV/JSON/ICS, importação validada, publicação Pages sob subpath, HTTPS e recuperação |

Casos críticos automatizados e manuais:
- Criar rotina fictícia com dois horários diários e outra no mesmo horário. Agenda exibe ocorrências separadas e ordem correta. Alterar um horário e preservar confirmações históricas.
- Testar data inicial/final, dias úteis x todos os dias, virada da meia-noite e dispositivo em fuso diferente.
- Confirmar mesma ocorrência duas vezes e em duas sessões concorrentes: apenas uma dose e um registro no histórico. Desfazer remove vínculo atomicamente; pausar não elimina histórico.
- Notificação não é confirmação; clique antes/depois do horário abre tela, mostra status atualizado. Permissão bloqueada e indisponível não quebram a agenda.
- Conferir lembrete local e notificação push com aba fechada em navegadores/dispositivos suportados. Testar assinatura revogada e reconfiguração. Documentar o que foi de fato testado.
- PDF sem camada textual, PDF com mais de 10 páginas, imagem sem texto, resultado com vírgula decimal, data ausente, unidade diferente, OCR incerto. Nunca gravar automaticamente.
- Testar RLS: usuário A não consegue ler/listar/alterar/excluir dados/objetos/assinaturas de B, inclusive tentativas de endpoints diretos com IDs conhecidos. Usuário não autenticado recebe erro. Verificar bucket privado e segredos ausentes do Git e dist.
- Testar build em /minha-saude/, refresh, deep link após login, workers OCR, SW escopo, downloads e atualização. Usar fixture fictícia.
- Acessibilidade: zoom 200%, navegação teclado e leitor de tela, foco no modal, contraste, estados de erro, menus, toque e reflow a 360px.
- Testar backup e restauração numa base de teste, sem expor dados médicos. Documentar limitações de entrega de push.

## 13. Instrução pronta para o Codex

Use esta especificação como fonte de verdade do projeto. Crie um aplicativo web pessoal denominado Minha Saúde, reproduzindo as telas, campos, jornadas, design tokens, componentes e regras da versão original descrita. Implemente frontend React + TypeScript + Vite, pronto para GitHub Pages com base correta, e backend autenticado separado com banco relacional online, arquivos privados, scheduler e Web Push. Preserve os módulos e comportamentos atuais; marque melhorias propostas como tais e implemente-as por etapas, priorizando lembretes realmente capazes de funcionar quando a aba está fechada. Não faça uma aplicação puramente local que perde sincronização entre máquinas. Não colocar dados de saúde, doses reais, PDFs, credenciais ou exemplos derivados da prescrição pessoal em código/Javascript, seed, commit, logs ou artefatos do Pages. Use dados fictícios para validação. Configure segurança no backend (RLS, autenticação, storage privado, transações), não apenas uma tela de login. Gere AGENTS.md, documentação de implantação e testes. Antes de declarar concluído, confirme os fluxos de ponta a ponta e reporte verificações efetivamente feitas, limitações, custos potenciais e o que exige configuração do proprietário. Não modifique o site antigo, nem automatizações já existentes, nem mova dados reais até eu autorizar a migração.

## 14. Referências técnicas e limites

Inspeção da versão publicada v3 do repositório Minha Saúde em 15/12/2026: módulos e arquivos identificados nas seções anteriores. Não foram realizados novos testes de navegador nem alteração/deploy durante esta documentação; descreve o comportamento do código observado e as solicitações confirmadas no histórico. Dados clínicos atuais não integram a documentação.

- GitHub Pages: https://docs.github.com/pt/pages/getting-started-with-github-pages/what-is-github-pages
- Limites e uso: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- HTTPS/privacidade: https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https
- Fonte de publicação: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- Push API: https://developer.mozilla.org/en-US/docs/Web/API/Push_API
- Service worker push: https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/push_event
- Storage privado e RLS: https://supabase.com/docs/guides/storage/buckets/fundamentals e https://supabase.com/docs/guides/storage/security/access-control