# Prometheus — configuração

O Prometheus cria sessões isoladas nas quais Alfred aprende, recebe avaliações e propõe melhorias para o próprio projeto. As sessões e mensagens ficam no D1, separadas por usuário.

## 1. Provedores de IA

O Prometheus não exige OpenAI API nem uma assinatura paga do ChatGPT.

Alfred pode alternar automaticamente entre os provedores cujas chaves estejam configuradas no Cloudflare:

- `GEMINI_API_KEY` — Gemini (também é o primeiro supervisor).
- `GROQ_API_KEY` — Groq (modelo padrão do Prometheus: `openai/gpt-oss-20b`, menos exigente que o modelo 120b).
- `MINIMAX_API_KEY` — MiniMax (modelo padrão: `MiniMax-M2.5`).
- `OPENROUTER_API_KEY` — OpenRouter.
- `COHERE_API_KEY` — Cohere (opcional).

O aprendiz percorre os provedores disponíveis, variando a prioridade a cada rodada. Se um provedor falhar, estiver indisponível ou retornar resposta vazia, o sistema tenta os demais. O supervisor usa Gemini primeiro e também possui fallback para os outros provedores. Se um provedor rejeitar o tamanho do contexto, o Prometheus tenta novamente com uma versão compactada; falhas transitórias recebem uma segunda tentativa curta antes de trocar de provedor. O tempo limite individual foi reduzido para 30 segundos.

Configure somente as chaves que você já possui em **Cloudflare → Workers & Pages → alfred → Settings → Variables and Secrets**. Não é necessário criar `OPENAI_API_KEY`.

Para Groq, o Prometheus usa `max_completion_tokens` e desativa a inclusão do campo separado de raciocínio no GPT-OSS, para priorizar o texto final. Se o provedor não retornar texto, o erro passa a registrar `finish_reason` e dados resumidos de uso, sem expor o campo de raciocínio.


O Prometheus limita o contexto enviado ao modelo, resume o histórico recente, limita os trechos de código e busca os conteúdos do GitHub em paralelo. Isso reduz solicitações que ultrapassam limites de tokens por minuto. O limite não garante compatibilidade com todo modelo: cada provedor ainda possui limites próprios.

Modelos padrão podem ser substituídos por variáveis opcionais:

- `PROMETHEUS_GEMINI_MODEL`
- `PROMETHEUS_GROQ_MODEL`
- `PROMETHEUS_MINIMAX_MODEL`
- `PROMETHEUS_OPENROUTER_MODEL`
- `PROMETHEUS_COHERE_MODEL`

A ordem preferencial também pode ser definida por `PROMETHEUS_PROVIDER_ORDER`, por exemplo: `groq,gemini,openrouter,minimax,cohere`. A ordem padrão prioriza Groq enquanto a cota Gemini estiver indisponível.. Provedores sem chave configurada são ignorados.

O projeto também precisa manter `GITHUB_TOKEN_ENCRYPTION_KEY`, o binding D1 `DB` e a conexão do repositório GitHub no painel do Alfred.

## 2. Agendamento automático (opcional)

Para habilitar o workflow automático, crie um segredo aleatório localmente:

```bash
openssl rand -hex 32
```

Use o mesmo valor em:
1. Cloudflare Pages secret `PROMETHEUS_CRON_SECRET`.
2. GitHub → Settings → Secrets and variables → Actions → New repository secret, também chamado `PROMETHEUS_CRON_SECRET`.

O workflow `.github/workflows/prometheus.yml` chama o endpoint a cada seis horas. Ele processa no máximo três sessões por execução e somente sessões em que você ativou explicitamente a automação. Também pode ser iniciado manualmente pela aba Actions.

## 3. Utilização

Acesse `/prometheus.html` pelo menu **Mais recursos → Prometheus**. Inicie uma sessão e escolha o número de rodadas. O painel mostra quais provedores estão disponíveis.

Ao aprovar uma proposta, o sistema cria uma branch e um Pull Request no GitHub. Nada é incorporado diretamente à branch principal.

## 4. Limites

- A leitura do código é estática e limitada a arquivos selecionados; não equivale à execução nem a testes.
- Cada provedor tem seus próprios limites, disponibilidade, modelos e eventuais custos. O fallback não cria cotas gratuitas.
- O histórico fica no D1 e é associado à conta autenticada. Se Alfred já tiver respondido, mas o supervisor falhar, a resposta fica salva como avaliação pendente. Após corrigir a disponibilidade ou a chave do provedor, use **Retomar avaliação**; Alfred não precisa repetir a investigação. Se a avaliação já tiver sido salva e apenas a atualização da rodada falhar, o Prometheus reconcilia o estado na retomada.\n- Chaves presentes no Cloudflare são apenas detectadas por existência; a validade é confirmada somente quando o provedor recebe uma chamada. Uma chave MiniMax inválida deve ser substituída no painel Cloudflare: gere uma nova chave na conta Open Platform da MiniMax e atualize `MINIMAX_API_KEY` em Workers & Pages → alfred → Settings → Variables and Secrets. Não cole a chave em conversas nem no GitHub. O modelo padrão do Prometheus foi atualizado para `MiniMax-M2.5`; isso não corrige uma chave inválida. Se ainda não tiver uma chave válida, remova `minimax` de `PROMETHEUS_PROVIDER_ORDER` temporariamente.
- O agendamento é opcional e depende do secret compartilhado com o GitHub Actions.
- Propostas de código precisam de revisão e testes antes de serem mescladas.
