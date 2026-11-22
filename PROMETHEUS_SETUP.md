# Prometheus — configuração

O Prometheus cria sessões isoladas nas quais o GPT supervisiona o desenvolvimento e o Alfred participa como aprendiz. As sessões e mensagens ficam no D1, separadas por usuário.

## 1. Secrets no Cloudflare Pages

Em **Workers & Pages → alfred → Settings → Variables and Secrets**, adicione:

- `OPENAI_API_KEY` — chave da OpenAI API. A API tem cobrança independente da assinatura ChatGPT.
- `PROMETHEUS_CRON_SECRET` — segredo aleatório compartilhado com o GitHub Actions.

O projeto já precisa ter `GEMINI_API_KEY`, `GITHUB_TOKEN_ENCRYPTION_KEY` e o binding D1 `DB` configurados. O usuário também precisa conectar seu repositório pelo painel GitHub do Alfred.

Opcionalmente, configure:
- `PROMETHEUS_GPT_MODEL` — padrão `gpt-6.2-astra`.
- `PROMETHEUS_LEARNER_MODEL` — padrão `gemini-3.8-flash`.

Depois de alterar secrets, aguarde a propagação do Cloudflare.

## 2. Agendamento automático

Gere um segredo localmente, por exemplo:

```bash
openssl rand -hex 32
```

Use o mesmo valor em:
1. Cloudflare Pages secret `PROMETHEUS_CRON_SECRET`.
2. GitHub → Settings → Secrets and variables → Actions → New repository secret, com o nome `PROMETHEUS_CRON_SECRET`.

O workflow `.github/workflows/prometheus.yml` chama o endpoint a cada seis horas. Ele processa no máximo três sessões por execução e somente sessões em que o usuário ativou explicitamente a automação no painel. Também pode ser iniciado manualmente pela aba Actions.

## 3. Utilização

Acesse `/prometheus.html` pelo menu **Mais recursos → Prometheus**. Inicie uma sessão, escolha o número de rodadas e, opcionalmente, marque a automação.

O GPT avalia as respostas do Alfred e pode produzir propostas de alteração. Ao aprovar uma proposta, o Alfred cria uma branch e um Pull Request no GitHub. A proposta não é incorporada automaticamente à branch principal.

## 4. Limites importantes

- A leitura do código é estática e limitada a arquivos selecionados; não é execução nem teste do projeto.
- O GPT e o Gemini são chamados por suas APIs e podem gerar custos/consumo de cotas.
- O histórico é persistido no D1 e associado à conta autenticada.
- O agendamento depende dos dois secrets e do GitHub Actions habilitado.
- Uma chave presente no Cloudflare não comprova saldo, validade ou disponibilidade do provedor.
- A aprovação cria um Pull Request para revisão humana; revise o diff e execute testes antes de mesclar.
