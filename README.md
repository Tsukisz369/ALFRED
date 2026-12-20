# Alfred — versão multiusuário (Cloudflare Pages + D1 + Turnstile)

Esta versão implementa contas individuais, sessões HTTP-only, histórico isolado por usuário, proteção antirobô no cadastro e limites de requisições por IP/conta.

## Recursos de proteção

- Cadastro exige Cloudflare Turnstile validado no servidor.
- Até 3 tentativas de cadastro por IP por hora.
- Até 10 tentativas de login por IP a cada 15 minutos.
- Até 30 chamadas de chat por usuário por minuto.
- Até 20 buscas por usuário por minuto.
- Até 30 gravações de conversa por usuário por minuto.
- As chaves dos provedores de IA são lidas somente dos Secrets do Cloudflare.

Os limites usam a tabela `rate_limits` do D1. São limites simples por janela, suficientes como barreira inicial para um projeto entre amigos, mas não substituem regras avançadas do Cloudflare WAF nem cotas de faturamento nos provedores.

## Configuração pelo painel Cloudflare (sem terminal)

1. Crie um D1 chamado `alfred-db`.
2. No Console do D1, execute o conteúdo completo de `migrations/0001_initial.sql`.
3. Em Pages > projeto `alfred` > Settings > Functions > D1 database bindings, crie o binding `DB` apontando para `alfred-db`.
4. Em Cloudflare Dashboard > Turnstile, crie um widget para os domínios `alfred.pages.dev` e seu domínio próprio, se aplicável. Escolha o modo Managed.
5. No projeto Pages > Settings > Variables and Secrets, configure: `TURNSTILE_SITE_KEY` (Text) e `TURNSTILE_SECRET_KEY` (Secret).
6. Cadastre as chaves dos provedores como Secrets: `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `MINIMAX_API_KEY`.
7. Faça novo deployment após configurar as variáveis e bindings.

## GitHub / Pages

- Framework preset: `None`
- Build command: vazio (ou `exit 0`, se exigido)
- Build output directory: `public`
- Root directory: `/`
- Mantenha `functions/` e `migrations/` na raiz, ao lado de `public/`.

## Notas

- O cadastro é aberto: qualquer pessoa com acesso ao endereço e que passe no Turnstile pode criar conta. O Turnstile reduz bots, não cria sistema de convites.
- Rate limits são por IP no login/cadastro e por usuário autenticado nas APIs. Redes compartilhadas podem dividir limites de cadastro/login.
- Não há recuperação de senha, verificação de e-mail nem exclusão de conta nesta versão.
- O histórico fica no D1 da conta Cloudflare; mensagens enviadas ao chat também são encaminhadas ao provedor de IA selecionado. Não é criptografia ponta a ponta.
- As chaves antigas apareceram nos arquivos originais enviados à conversa. Removê-las do código evita nova publicação, mas não torna essas chaves confidenciais novamente. Se decidir mantê-las ativas, monitore o consumo e estabeleça limites nos painéis dos provedores; a opção mais segura continua sendo substituí-las.

## Perfil individual e autenticação externa (opcional)

- O endpoint `/api/profile` cria e mantém um perfil separado para cada usuário no D1: nome preferido, gênero autodeclarado, forma de tratamento, ocupação, formação, interesses, objetivos e preferências.
- A primeira entrada apresenta a tela de personalização. O perfil pode ser alterado pelo botão de usuário na barra superior.
- O login atual por e-mail/senha continua funcionando.
- Para ativar Google, Apple, Facebook e X, crie um projeto Supabase e configure os provedores em Authentication > Sign In / Providers. No Cloudflare Pages, configure as variáveis de texto `SUPABASE_URL`, `SUPABASE_ANON_KEY`, e `SUPABASE_ENABLED_PROVIDERS` (por exemplo: `google,apple,facebook,twitter`). Configure também em Supabase Authentication > URL Configuration a URL de retorno do Alfred, por exemplo `https://alfred-2m6.pages.dev`.
- Para login por telefone, configure um provedor SMS no Supabase e defina `SUPABASE_PHONE_ENABLED=true`. O disparo de SMS depende do serviço contratado/configurado e pode gerar custos. Não habilite o canal até testar envio, limites e CAPTCHA.
- `/api/auth/supabase` verifica o access token junto ao Supabase e cria uma sessão HTTP-only própria do Alfred. Não confia em dados de perfil enviados livremente pelo navegador.

## Ferramentas integradas ao chat

- Cálculos são identificados automaticamente e, quando possível, verificados localmente com Math.js antes da resposta do modelo.
- Fotos são capturadas/anexadas pelo ícone de câmera no campo de mensagem e analisadas na própria conversa; a imagem não é persistida no histórico do Alfred.
- Documentos e arquivos de código podem ser anexados pelo botão de clipe.

## Conectar o GitHub (por repositório)

1. Gere um Fine-grained Personal Access Token na sua conta GitHub.
2. Em Repository access, escolha **Only select repositories** e selecione apenas o repositório que pretende permitir ao Alfred.
3. Conceda somente **Metadata: Read-only** e **Contents: Read and write**. Não use um token clássico com acesso amplo.
4. No Cloudflare Pages > Settings > Variables and Secrets, adicione `GITHUB_TOKEN_ENCRYPTION_KEY` como Secret com 64 caracteres hexadecimais aleatórios (32 bytes).
5. Abra o Alfred > botão GitHub, informe owner/repository e token. O Alfred valida acesso e guarda o token criptografado no D1 da conta.
6. Leia arquivos, solicite revisão de pull requests ou alterações. A ferramenta `github_review_pr` consulta metadados e diffs da PR em modo somente leitura; `github_security_scan` procura padrões de risco. Para tarefas de código, o Alfred aplica um fluxo nativo de inspeção, TDD, correção mínima e verificação. Para escrever no repositório, confirme explicitamente em **Aplicar no GitHub**.
7. A conexão é individual por conta Alfred. O usuário pode desconectar para apagar o token criptografado armazenado.

A integração limita o token a um repositório, mas a permissão Contents: Read and write permite modificar qualquer arquivo desse repositório. Revise a diff/commit no GitHub. Arquivos acima de 22 mil caracteres não são enviados ao modelo para substituição integral, e a edição pelo chat fica limitada a arquivos de até 300 KB no endpoint.


## Provedores de IA

- O modo automático padrão usa exclusivamente Cloudflare Workers AI (GLM-4.7 Flash → Gemma 4 26B → Granite 4.0 H-Micro). GPT-OSS 20B e PhoneLLM Mini também ficam disponíveis para seleção manual. O orçamento diário é controlado no D1; o Alfred não migra silenciosamente para serviços externos quando a cota termina.
- O Alfred mantém integrações selecionáveis com Gemini, Groq, OpenRouter, Cohere, MiniMax e, opcionalmente, OmniRoute, conforme as chaves e cotas configuradas.
- O adaptador OmniRoute OpenAI-compatível é opcional e só fica visível no seletor quando `OMNIROUTE_BASE_URL` e `OMNIROUTE_API_KEY` estão configuradas. O gateway completo exige runtime Node.js e armazenamento SQLite persistente; o Worker `omnirouteCloud` é apenas um relay para uma instância existente. Portanto, não é uma implantação 100% Cloudflare Pages/Workers e não faz parte do modo gratuito Cloudflare-only.
- O Alfred integra a API REST oficial do Context7 para pesquisar bibliotecas e obter documentação técnica atualizada. `CONTEXT7_API_KEY` é necessária; sem ela, as ferramentas Context7 são removidas das ferramentas anunciadas aos modelos. Crie a chave em https://context7.com/dashboard e cadastre-a como Secret no Cloudflare Pages.
- Para usar OmniRoute futuramente, hospede a instância em um ambiente compatível e configure HTTPS protegido. O Alfred não cria nem hospeda esse gateway.
- O OmniRoute administra suas próprias contas, estratégias e fallback. Cotas e disponibilidade são variáveis por provedor; o Alfred não garante franquias gratuitas permanentes nem ignora termos de uso.
- Não é necessário configurar OpenAI ou DeepSeek. O código e as opções desses provedores pagos foram removidos para evitar dependência de APIs pagas.
- O Conselho de IAs consulta em paralelo apenas provedores gratuitos que já estejam configurados e ativos. São necessárias pelo menos duas integrações ativas; a síntese não substitui pesquisa em fontes primárias.


## Confiabilidade factual e matemática

- A busca pontua a correspondência entre os termos da pergunta e título/trecho. Quando não encontra resultados, o Alfred ainda pode responder com conhecimento geral e sinalizar brevemente o que não conseguiu confirmar, sem fingir que pesquisou.
- O Conselho de IAs compara respostas de provedores configurados; consenso entre modelos não substitui fonte primária.
- O pré-cálculo local cobre expressões matemáticas suportadas e operações aritméticas em linguagem natural simples (por exemplo, 12 vezes 8). O Alfred deve continuar tentando explicar problemas textuais e métodos que não sejam cobertos pela calculadora, indicando as incertezas reais sem recusar automaticamente.


## Base de conhecimento offline

- O módulo `functions/_knowledge-base.js` contém 39 artigos editoriais versionados no repositório, cobrindo raciocínio, ciência, história, filosofia, economia, matemática, tecnologia, IA, direito, saúde, aprendizagem, geografia, política, comunicação, dados e ética.
- A busca acadêmica também pesquisa registros públicos do Saber Aberto (UNEB), Repositório Institucional UFBA e Biblioteca Digital de Teses e Dissertações da USP. Os resultados são metadados e links para os registros institucionais; o acesso ao texto completo depende da licença e disponibilidade de cada obra.
- A recuperação local normaliza acentos e classifica artigos por correspondência em título, tags, categoria e conteúdo.
- O chat consulta automaticamente os trechos relevantes e os acrescenta ao contexto do modelo, sem misturar a biblioteca geral com memórias privadas.
- Se os provedores principais falharem, o endpoint de contingência consulta a mesma base e tenta usar Cloudflare Workers AI; se esse modelo também estiver indisponível, pode entregar o artigo local mais pertinente quando a correspondência for suficiente.
- A biblioteca é conteúdo de referência, não um modelo de linguagem local completo. Sem qualquer modelo disponível, Alfred não improvisa diálogo generativo: recupera material relacionado e informa os limites. Fatos atuais, legislação vigente, preços e notícias exigem verificação recente.
- Contribuições de usuários permanecem pendentes até revisão; somente entradas aprovadas são tratadas como conhecimento coletivo verificado. Memórias pessoais ficam isoladas por conta e não são publicadas no repositório.


## Interface móvel e conversa por voz

- O chat usa um compositor único e compacto: anexos/ferramentas no botão `+`, seletor de modelo `Auto` junto à caixa de mensagem e ações essenciais agrupadas no mesmo campo.
- A folha `public/design-system.css` contém regras responsivas compartilhadas pelas páginas internas. O chat também considera safe areas e a altura do `visualViewport`, reduzindo problemas com teclado virtual em celulares.
- O modo chamada apresenta uma tela dedicada com estados de escuta, processamento e fala. Usa reconhecimento nativo quando disponível; em navegadores sem SpeechRecognition, captura áudio com MediaRecorder e transcreve via Whisper no Workers AI.
- As respostas faladas usam Gemini 3.1 Flash TTS via Workers AI. Se a síntese do servidor falhar, o navegador tenta SpeechSynthesis como alternativa.
- As rotas `/api/voice/transcribe` e `/api/voice/speak` exigem sessão, verificam origem e aplicam limite de chamadas por usuário.
- A utilização dos modelos de áudio pode consumir a franquia e gerar cobrança conforme a tabela vigente da Cloudflare. O recurso requer permissão de microfone e suporte a captura de áudio no navegador.


## Camada de governança e integridade

- Cada solicitação generativa recebe uma política comum, independente do provedor, em `functions/_governance.js`.
- A política estabelece hierarquia de instruções, resistência a prompt injection, proveniência, integridade factual, tratamento de incerteza, limites de autonomia e engenharia multiplataforma.
- Alegações atuais, previsões, afirmações sobre AGI/ASI e alegações controversas devem ser verificadas, definidas e atribuídas conforme o tipo de afirmação. O classificador é heurístico e não substitui pesquisa nem julgamento contextual.
- Ferramentas de leitura são separadas de ações externas. Criação de rascunhos Gmail e controle de dispositivos exigem o campo `confirmed: true`, além de solicitação explícita do usuário. Ferramentas desconhecidas são negadas por padrão.
- Fallback não deve violar orçamento, privacidade, preferência de modelo ou exigências de capacidade. O Alfred não deve alegar consciência, soberania literal ou autoaperfeiçoamento recursivo.
- A portabilidade de engenharia exige identificar o ambiente antes de fornecer comandos e não pressupor PowerShell, Bash ou shell POSIX.
- Testes da política ficam em `tests/governance.test.js`. A camada orienta o comportamento dos modelos; ela não constitui, sozinha, prova formal de segurança nem garante que um modelo seguirá todas as instruções.
