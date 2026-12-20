# Alfred — Self-Update, NLU e perfis cognitivos

## Capacidades reais

- Self-update: o endpoint autenticado `/api/self-update` usa `GITHUB_TOKEN` e cria branch `self-update/<timestamp>-<slug>`, commit Git e Pull Request. O Codex mostra Diff e validação estática antes da aprovação. Correções podem ser anexadas à mesma branch/PR.
- Health: consulta GitHub REST (repositório, commits, issues, PRs, checks e jobs) e Cloudflare Pages REST (deployments, preview e logs).
- Merge: exige confirmação explícita, PR aberta, status combinado aprovado e todos os check-runs concluídos com sucesso. A flag de servidor `SELF_UPDATE_AUTO_MERGE=true` não remove o bloqueio de confirmação desta versão.
- Rollback: exige confirmação explícita e aceita somente deployment de produção concluído com sucesso que não seja o atual.
- Credenciais: tokens ficam apenas em secrets do ambiente Pages/Workers. Nenhum token é enviado ao browser.

## Secrets do Self-Update

| Variável | Escopo mínimo |
| --- | --- |
| `GITHUB_TOKEN` | Fine-grained PAT para `Tsukisz369/ALFRED`: Metadata read, Contents read/write, Pull requests read/write, Actions read. |
| `CLOUDFLARE_API_TOKEN` | Cloudflare Pages: Read e Pages: Edit no account alvo. Não conceder Account Super Administrator. |
| `CLOUDFLARE_ACCOUNT_ID` | ID da conta Cloudflare, não secreto, mas armazenado como variável server-side. |
| `CLOUDFLARE_PAGES_PROJECT` | Nome do projeto Pages, atualmente `alfred`. |
| `SELF_UPDATE_AUTO_MERGE` | Opcional. Quando `true`, permite dispensar a confirmação por requisição; os checks aprovados continuam obrigatórios. Sem a flag, a confirmação explícita é obrigatória. |

A conexão GitHub por usuário existente em `/api/github` continua separada e não é substituída por esse token global.

## NLU, diálogo e aprendizagem

- Regras determinísticas: saudações, ajuda, navegação, tela, lembretes e comandos reconhecíveis.
- Entidades: datas, horários, valores, URLs, arquivos e repositórios.
- Aprendizagem supervisionada leve: TF-IDF + similaridade de cosseno sobre frases de treinamento de cada usuário, com limiar conservador.
- Dialogue manager: persiste slots e estado de coleta por usuário/sessão.
- Aprendizagem de roteamento: UCB1 sobre métricas agregadas existentes em `alfred_learning_traces`; recomendações existentes continuam consultando feedback e qualidade.
- Os dados de treinamento são isolados por usuário. Não são atualizados pesos de LLMs nem enviados a terceiros por esta camada.

## Perfis cognitivos

- Restrito / Algorítmico: regras e intenções treinadas; pode responder sem chamar LLM.
- Contextual / Generativo: um modelo com contexto pertinente.
- Raciocínio / Estratégico: planejamento, pré-condições e verificação de resultados; não expõe cadeia privada de pensamento.
- Ensemble / Conselho: aciona o fluxo multi-modelo já existente.
- Meta-perfil experimental: preset de profundidade e abstração; não implica consciência, AGI, superinteligência, transcendência ou capacidade divina.

## Voz e tarefas

O Alfred já possui chamada de voz contínua bidirecional com Web Speech API, fallback de gravação/transcrição e síntese de voz. A nova camada encaminha comandos de navegação e Live Screen por NLU. Lembretes pontuais são armazenados em `alfred_tasks` e processados pelo Worker `alfred-proactive` a cada minuto; o resultado é gravado em `alfred_events`. A entrega de notificação depende de a interface/integração de notificações estar disponível.

## Cron

O Worker `workers/proactive` existente foi reutilizado, sem criar scheduler paralelo. O cron por minuto permite lembretes com resolução de minuto e mantém as tarefas diárias/semanais já existentes. O custo de execução e os limites do plano Cloudflare devem ser monitorados após ativação.

## Limitações que permanecem

- Validação de código no browser é estática; o CI do GitHub é a execução de testes real.
- Preview depende de integração GitHub Pages/Cloudflare Pages e configuração de preview deployments no projeto.
- Logs Cloudflare são os logs fornecidos pelo Pages; logs completos de GitHub Actions permanecem hospedados no GitHub, e a API retorna os jobs/steps falhos e links oficiais.
- O rollback é operação destrutiva de produção e por isso requer confirmação.
- A voz contínua depende de suporte/permissões do navegador e microfone.
- Os nomes históricos Clippy, ELIZA, A.L.I.C.E., Siri e Alexa descrevem inspirações de UX e classes de sistema, não cópias de produtos nem equivalência de capacidades.
