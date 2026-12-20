# Codex, Live Screen e conectores

## Segurança e arquitetura reutilizada

- A identidade de cada requisição vem exclusivamente do cookie de sessão HttpOnly validado por `getUser()`. Nenhum endpoint aceita `userId` enviado pelo navegador como identidade.
- A integração GitHub continua usando `github_connections` com token cifrado por AES-GCM e `GITHUB_TOKEN_ENCRYPTION_KEY`. A chave e o token nunca são enviados ao frontend.
- O Codex usa a GitHub API para ler branches, árvores, arquivos, checks e execuções do Actions. A aprovação cria uma branch e uma pull request; a escrita direta em branch padrão pelo antigo `PUT /api/github` retorna HTTP 410.
- As sessões do Codex são guardadas em `alfred_codex_sessions`, vinculadas a `users.id`, com histórico e contexto de arquivos. As tabelas existentes `alfred_memories`, `alfred_events`, `alfred_feedback`, `alfred_learning_traces`, `alfred_social_preferences` e `alfred_tasks` são reutilizadas.
- Aprendizagem usa métricas agregadas de `alfred_learning_traces`, `alfred_model_quality` e contagens de feedback do próprio usuário; correções textuais não são copiadas para a nova trilha de recomendação.
- A aprendizagem seletiva de memória permanece no endpoint existente `/api/memory/learn`, que só persiste instruções explícitas, aplica bloqueios a dados sensíveis e deduplica dentro do usuário.
- O Worker `alfred-proactive` em `workers/proactive/` é o único executor Cron ativo. O antigo `automation-worker` foi desativado como scheduler para evitar duas execuções da mesma tarefa.

## Codex

- `/codex.html` e `/codex.js` implementam árvore, busca, branch selector, abas, edição, realce leve, Diff lado a lado, validação local, sessões e leitura dos checks/steps de GitHub Actions.
- `Ctrl+K` foca a busca; `Ctrl+Enter` gera uma proposta.
- Menções `@caminho/do/arquivo` carregam contexto adicional da branch selecionada.
- A validação no navegador é deliberadamente estática: JSON via `JSON.parse`, HTML via `DOMParser` e balanceamento lexical básico para JavaScript/TypeScript/CSS. Ela não é compilador, sandbox ou substituto dos testes do CI.
- O botão de aprovação cria branch e PR por `POST /api/github` com `action=create_pr`. Não faz push em `main` nem em outra branch de base.
- A leitura de Actions retorna checks, runs, jobs e estados de steps pela API do GitHub. O GitHub continua sendo a fonte dos logs detalhados; o Alfred não executa bash.

## Live Screen

- O botão de compartilhamento usa `navigator.mediaDevices.getDisplayMedia` no navegador.
- Quadros são redimensionados para no máximo 1280 px de largura, codificados em JPEG e comparados localmente por amostragem de pixels. Nenhum frame é enviado automaticamente durante a observação.
- O último quadro é anexado à próxima pergunta do usuário e segue o fluxo de visão já existente. Encerrar a captura para as tracks e remove o frame temporário gerado pelo compartilhamento.
- O usuário pode interromper o compartilhamento pelo botão, pelo controle nativo do navegador ou ao fechar a página.

## Conectores e variáveis opcionais

Todas as chaves são secrets/variáveis do Cloudflare, nunca valores em código público.

| Conector | Secrets / variáveis | Comportamento |
| --- | --- | --- |
| Gmail | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GMAIL_TOKEN_ENCRYPTION_KEY` (64 hex) | OAuth por usuário; scopes `gmail.readonly` e `gmail.compose`; pesquisa de mensagens e criação de rascunhos, sem envio. Cadastre o redirect `https://alfred.kimpierre.com.br/api/gmail/callback` no cliente OAuth Google. |
| YouTube | `YOUTUBE_API_KEY` | Pesquisa e metadados via YouTube Data API v3. Legendas só são retornadas quando a interface pública de timed-text disponibiliza uma faixa acessível; vídeos sem legendas públicas não são transcritos. |
| OpenAI-compatible | `ALFRED_OPENAI_COMPATIBLE_BASE_URL`, `ALFRED_OPENAI_COMPATIBLE_API_KEY`, `ALFRED_OPENAI_COMPATIBLE_MODEL` | Adaptador de chat completions HTTPS; permite function-calling quando o provedor suporta. |
| Google Drive existente | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `DRIVE_TOKEN_ENCRYPTION_KEY` | OAuth e tokens já usados pela biblioteca privada. |
| GitHub existente | `GITHUB_TOKEN_ENCRYPTION_KEY` + token GitHub conectado por usuário | Token criptografado em D1; use permissões mínimas Contents read/write, Pull requests read/write e Actions read para checks. |
| Home Assistant existente | `HOME_INTEGRATION_ENCRYPTION_KEY`, `ALFRED_HOME_ALLOWED_HOSTS` + token/host conectado por usuário | Continua com allowlist de serviços e confirmação para ações destrutivas. |
| Context7 existente | `CONTEXT7_API_KEY` | Habilita as ferramentas de documentação técnica. |
| Busca web | credenciais dos provedores já configurados no Alfred | Usa a pesquisa federada existente; resultados mantêm URLs e metadados de origem. |
| Worker Cron | nenhum secret novo; binding D1 `DB` | Reutiliza `workers/proactive/wrangler.toml`, Worker `alfred-proactive` e Cron `0 12 * * *` (09:00 em Salvador). |

Se uma variável opcional não estiver presente, o hub retorna `Não configurado`; o endpoint não revela o valor de nenhuma chave. O OAuth Gmail depende de um cliente Google configurado e do consentimento da conta. O YouTube depende da quota e das políticas da API do Google. O provedor OpenAI-compatible depende de endpoint e modelo compatíveis com o formato OpenAI.

## Migração D1

A migration `0008_codex_and_connectors.sql` é incremental e usa `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`. Ela cria apenas a persistência de sessões Codex e estado/conexão Gmail; não recria as tabelas de memória, eventos, aprendizagem, tarefas, GitHub ou Drive.

Aplicar no ambiente remoto após aprovar o PR:

```sh
npx wrangler d1 migrations apply alfred-db --remote
```

## Limitações externas conhecidas

- Não há terminal Linux nem execução de comandos no Codex. Cloudflare Containers/Sandbox continua condicionado ao plano Workers Paid; a tela de desenvolvedor mantém o aviso transparente.
- A validação de sintaxe no navegador é uma verificação preliminar. GitHub Actions deve executar build, lint e testes reais.
- O GitHub token conectado precisa de permissões de escrita para branches/PR e leitura de Actions para consultar checks/steps.
- Gmail não envia mensagens; o adaptador cria apenas drafts para exigir revisão humana.
- YouTube não oferece transcrição pública universal. O endpoint retorna apenas legendas públicas acessíveis.
- Compartilhamento de tela exige navegador compatível e gesto explícito do usuário; o navegador pode bloquear captura em contextos sem HTTPS.
