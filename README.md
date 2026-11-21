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
