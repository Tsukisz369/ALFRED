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

## Calculadora matemática

- A página `/calculadora.html` usa Math.js 15.2.0 no navegador para expressões, números complexos, matrizes, unidades, estatística, simplificação, derivadas simbólicas, integrais numéricas (Simpson) e procura numérica de raízes reais.
- O botão Calculadora fica na barra de ferramentas. Cálculos aritméticos simples e algumas equações/derivadas/integrais também podem ser pré-calculados localmente antes de a pergunta chegar ao modelo.
- Se Math.js não carregar, a calculadora mostra uma indicação de erro. Integrais e raízes numéricas são aproximações; raízes tangenciais/complexas podem não ser detectadas. O mecanismo não substitui um CAS simbólico completo.

## Conectar o GitHub (por repositório)

1. Gere um Fine-grained Personal Access Token na sua conta GitHub.
2. Em Repository access, escolha **Only select repositories** e selecione apenas o repositório que pretende permitir ao Alfred.
3. Conceda somente **Metadata: Read-only** e **Contents: Read and write**. Não use um token clássico com acesso amplo.
4. No Cloudflare Pages > Settings > Variables and Secrets, adicione `GITHUB_TOKEN_ENCRYPTION_KEY` como Secret com 64 caracteres hexadecimais aleatórios (32 bytes).
5. Abra o Alfred > botão GitHub, informe owner/repository e token. O Alfred valida acesso e guarda o token criptografado no D1 da conta.
6. Leia um arquivo, use-o com Alfred e solicite uma alteração. A resposta deve trazer o arquivo completo em um bloco de código; confirme explicitamente em **Aplicar no GitHub** para criar o commit.
7. A conexão é individual por conta Alfred. O usuário pode desconectar para apagar o token criptografado armazenado.

A integração limita o token a um repositório, mas a permissão Contents: Read and write permite modificar qualquer arquivo desse repositório. Revise a diff/commit no GitHub. Arquivos acima de 22 mil caracteres não são enviados ao modelo para substituição integral, e a edição pelo chat fica limitada a arquivos de até 300 KB no endpoint.


## Integrações adicionais de IA

- DeepSeek: a API oficial usa `https://api.deepseek.com/chat/completions`; os modelos selecionáveis são `deepseek-flash` e `deepseek-v4-pro`. Configure `DEEPSEEK_API_KEY` como Secret no Cloudflare.
- OpenAI: integração via API oficial compatível com Chat Completions, usando `gpt-6-luna`. Configure `OPENAI_API_KEY` como Secret no Cloudflare. A API é cobrada separadamente da assinatura ChatGPT e não acessa a sessão, histórico ou memória da conta ChatGPT.
- Conselho de IAs: o botão consulta até quatro provedores já configurados e marcados como ativos (priorizando OpenAI e DeepSeek), em paralelo, e pede a um deles uma síntese comparativa. O envio a vários provedores acontece apenas quando a pessoa escolhe esse modo. Os modelos podem divergir e a comparação não constitui verificação independente.
- Não configure chaves no HTML ou no repositório. Configure-as somente como Secrets no Cloudflare Pages e faça novo deployment.


## Confiabilidade factual e matemática

- A busca agora pontua a correspondência entre os termos da pergunta e título/trecho, descartando resultados sem correspondência mínima. Isso reduz ruído, mas não garante que uma fonte seja correta ou suficiente.
- O Conselho de IAs compara respostas de provedores configurados; consenso entre modelos não substitui fonte primária.
- O pré-cálculo local cobre expressões matemáticas suportadas e operações aritméticas em linguagem natural simples (por exemplo, 12 vezes 8). Problemas textuais, demonstrações e conteúdos fora do parser continuam exigindo resolução explicada e verificação independente.
