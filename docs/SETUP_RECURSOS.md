# Recursos adicionais do Alfred — configuração

Os endpoints e as interfaces já estão no repositório. Os serviços externos abaixo precisam ser habilitados na conta Cloudflare/Google antes de funcionar.

## 0. Modelo de contingência do Cloudflare

O binding `AI` já foi declarado em `wrangler.toml`. Depois do próximo deployment, o Alfred tentará `@cf/zai-org/glm-4.7-flash` quando todos os provedores principais falharem; se o Workers AI também falhar ou esgotar a cota, continuará com memória verificada e cálculo local.

A cota publicada no Workers Free é de **10.000 Neurons por dia sem cobrança**. Em conta Workers Paid, o consumo acima da cota gratuita é cobrado; portanto, não habilite uso pago se a regra é não gastar. No plano Free, ao esgotar a cota, as novas chamadas falham e o Alfred usa o modo determinístico. Consulte o painel Workers AI para acompanhar o consumo.

## 1. Biblioteca privada com R2

1. No Cloudflare, abra **R2 Object Storage** e crie um bucket chamado `alfred-user-files`.
2. Abra o projeto Pages **alfred** → **Settings** → **Functions** → **R2 bucket bindings**.
3. Adicione o binding:
   - Variable name: `FILES`
   - R2 bucket: `alfred-user-files`
4. Salve e faça um novo deployment do Pages.

A API grava os objetos em caminhos separados por ID de usuário. O D1 guarda os metadados. A interface fica em `/biblioteca.html`.

## 2. Python Worker

O serviço Python está em `python-worker/`.

Pré-requisitos locais: Python 3.12+, Node.js e uv.

No terminal, dentro da pasta `python-worker`, execute:

```bash
uvx --from workers-py pywrangler deploy
```

Isso publica o Worker `alfred-python`. Depois, no projeto Pages **alfred** → **Settings** → **Functions** → **Service bindings**, adicione:
- Variable name: `ALFRED_PYTHON`
- Service: `alfred-python`
- Environment: `production`

O endpoint `POST /api/python` já encaminha expressões aritméticas ao Worker. A primeira versão usa o parser AST do Python e não executa código arbitrário enviado por visitantes.

## 3. Google Drive

1. Crie ou selecione um projeto no Google Cloud Console.
2. Ative **Google Drive API**.
3. Configure a tela de consentimento OAuth.
4. Crie um OAuth Client ID do tipo **Web application**.
5. Cadastre este URI de redirecionamento autorizado, exatamente:
   `https://alfred-2m6.pages.dev/api/drive/callback`
6. No Cloudflare Pages → Settings → Environment variables, adicione como secrets:
   - `GOOGLE_CLIENT_ID`: Client ID do Google
   - `GOOGLE_CLIENT_SECRET`: Client secret do Google
   - `DRIVE_TOKEN_ENCRYPTION_KEY`: 64 caracteres hexadecimais aleatórios (32 bytes)
7. Faça um novo deployment.

A biblioteca terá o botão **Conectar Google Drive**. O Alfred cria uma pasta visível chamada **Alfred Biblioteca** na conta autorizada e trabalha dentro dela. O escopo OAuth é `drive.file`, não acesso irrestrito a todo o Drive.

## 4. Memória coletiva com revisão

As contribuições são enviadas pela Biblioteca e ficam como `pending`. Só entradas verificadas aparecem nas consultas coletivas. Para habilitar revisão administrativa, crie o secret `ALFRED_KNOWLEDGE_ADMIN_KEY` no Cloudflare. A rota administrativa é `PUT /api/knowledge` com o cabeçalho `X-Alfred-Admin-Key` e corpo JSON contendo `id` e `status` (`verified` ou `rejected`). Para arquivar cada entrada aprovada no GitHub, crie também o secret opcional `ALFRED_KNOWLEDGE_GITHUB_TOKEN`, um fine-grained PAT restrito a `Tsukisz369/ALFRED` com `Contents: Read and write`. O arquivo será salvo em `knowledge/verified/` com a fonte e a data de verificação.

Não armazene conversas privadas completas no repositório. A memória coletiva deve guardar apenas conhecimento selecionado, com fonte e revisão.

## 5. Sandbox de código (Codex)

O Worker de execução isolada está em `code-sandbox/`.

1. No terminal, entre em `code-sandbox/` e execute `npx wrangler deploy`.
2. No Worker `alfred-code-sandbox`, crie o secret `SANDBOX_SECRET`.
3. No Pages **alfred**, crie o secret `ALFRED_CODE_SANDBOX_SECRET` com o mesmo valor.
4. Em Pages → Settings → Functions → Service bindings, adicione:
   - Variable name: `ALFRED_CODE_SANDBOX`
   - Service: `alfred-code-sandbox`
   - Environment: `production`
5. Faça um novo deployment do Pages.

Quando uma resposta do Alfred contiver um bloco JavaScript, aparecerá **Executar no sandbox**. O usuário precisa clicar e confirmar. O Dynamic Worker é criado para aquela execução, não recebe bindings e fica sem acesso de rede; o limite de CPU está configurado em 1 segundo.

## 6. Agente local


O código está em `local-agent/alfred_agent.py`. Ele roda somente em `127.0.0.1`, limita as operações a uma pasta de trabalho e pergunta no terminal antes de executar. Quando uma resposta do Alfred contiver um bloco Python ou JavaScript, aparece **Executar no computador**. O navegador pede confirmação e solicita o código de pareamento mostrado no terminal; o agente pede uma segunda confirmação antes de executar.

## 7. Próximas integrações

O sandbox efêmero de JavaScript e o botão de execução local já estão implementados. Ainda falta evoluir o Codex para agente multi-arquivo: explorar repositórios automaticamente, planejar alterações em vários arquivos, produzir diffs, executar uma suíte de testes completa e aplicar o conjunto como uma operação revisável. O modo GitHub existente já lê e grava um arquivo por vez.


---

# Alfred 2.0 — evolução, memória e validação

As páginas novas ficam disponíveis depois do deployment do Pages:
- `/evolucao.html`: memória autobiográfica individual, linha do tempo, feedback, preferências sociais, rotinas e bateria de testes.
- `/codex.html`: explorar arquivos do repositório conectado, propor mudanças em vários arquivos e aplicar um único commit após revisão e confirmação.
- `/visao.html`: análise visual de JPEG, PNG e WebP via Gemini, sem salvar a imagem.
- `/dispositivos.html`: leitura local de sensores por Web Serial ou Bluetooth LE, quando suportado pelo navegador e pelo equipamento.
- `/autoconhecimento.html`: diagnóstico de bindings e recursos detectáveis.

## 8. Banco de dados — evolução

No Cloudflare Dashboard:
1. Abra **Workers & Pages → D1 → alfred-db → Console**.
2. Cole e execute o conteúdo completo de `migrations/0002_evolution.sql`.
3. Não repita a migração se ela já estiver aplicada. Os comandos usam `IF NOT EXISTS`, mas a execução deve ser feita sobre o D1 correto.

A migração cria as tabelas de memória pessoal, eventos operacionais, feedback, preferências, rotinas e resultados de avaliação. As linhas pessoais ficam vinculadas ao ID do usuário e são excluídas em cascata quando a conta é excluída. O histórico de chat continua na tabela de conversas existente. A linha do tempo registra metadados operacionais, não o texto integral das conversas. No chat, uma frase iniciada por “lembre-se”, “guarde” ou “memorize” registra explicitamente o restante como memória pessoal; senhas e tokens são recusados.

## 9. Agendador de tarefas

O código está em `automation-worker/`. Depois de confirmar que a migração 0002 foi aplicada:
1. Abra um terminal na pasta `automation-worker`.
2. Execute `npx wrangler deploy` (ou use o Wrangler no ambiente local já autenticado).
3. Confirme no painel do Worker **alfred-automation** que o Cron Trigger `0 12 * * *` está ativo.
4. O Worker usa o D1 `alfred-db` declarado no `wrangler.toml`.

O gatilho executa diariamente às 12:00 UTC (09:00 no horário de Salvador). Ele cria lembretes internos para tarefas vencidas; não chama modelos externos, não envia mensagens e não altera arquivos. As rotinas criadas no painel Evolução começam a ser processadas somente após o Worker estar implantado.

## 10. Codex multi-arquivo

1. Configure no Pages o secret `GITHUB_TOKEN_ENCRYPTION_KEY` como 64 caracteres hexadecimais (32 bytes).
2. Abra o Alfred, clique no ícone GitHub e conecte o repositório desejado com um Fine-grained PAT.
3. O PAT precisa de `Metadata: Read-only` e `Contents: Read and write`, limitado ao repositório selecionado.
4. Abra `/codex.html`, selecione os arquivos que fazem parte da tarefa e carregue-os.
5. Escolha um provedor gratuito configurado e descreva a tarefa.
6. Revise integralmente cada arquivo proposto. Clique em **Aplicar como um único commit** somente quando estiver satisfeito.

O Codex aceita até 10 arquivos por contexto (limite de 120 KB no conjunto lido), permite propor arquivos novos e cria um único commit Git que atualiza a árvore da branch, após conferir os SHAs de origem e confirmar que caminhos novos não existem. Conflitos exigem recarregar os arquivos. O sistema não executa a suíte de testes automaticamente antes do commit; o CI valida o commit depois que ele é enviado. Para alterações maiores, divida o trabalho em etapas menores.

## 11. Visão por imagem

A página `/visao.html` usa o secret `GEMINI_API_KEY` existente. Aceita até aproximadamente 4 MB por imagem em JPEG, PNG ou WebP. A análise pode consumir cota gratuita do Gemini; não use com credenciais que impliquem cobrança. A imagem é enviada para o endpoint de análise e não é gravada no D1, R2 ou GitHub pelo Alfred. É preciso confirmar cada envio.

## 12. Sensores e dispositivos locais

A página `/dispositivos.html` usa APIs do navegador:
- Web Serial para dispositivos USB/serial que transmitam dados.
- Web Bluetooth para dispositivos BLE que exponham uma característica de leitura.

É necessário usar navegador compatível (normalmente Chrome ou Edge) e HTTPS, escolher o equipamento no diálogo do navegador e informar os UUIDs BLE fornecidos pelo fabricante. Esta versão só lê dados; não envia comandos para atuadores, não controla IoT e não mantém sensores ligados em segundo plano.

## 13. Testes automáticos e evolução

O GitHub Actions `Validate Alfred` valida:
- sintaxe dos módulos JavaScript nas Functions, sandbox e Worker de automação;
- compilação dos arquivos Python;
- sintaxe de todos os blocos JavaScript inline em `public/*.html`;
- migrações D1, separação de memórias por conta, exclusão em cascata, eventos, feedback e rotinas.

No painel `/evolucao.html`, **Executar bateria de testes** testa D1, memória isolada, cálculo determinístico e, quando configurados, os bindings reais de Python, sandbox, R2 e KV. Os provedores externos são deliberadamente marcados como não testados para não consumir créditos ou cotas automaticamente. Um binding detectado ainda não garante que o serviço estará operacional em todas as chamadas.

## 14. O que permanece dependente de integração

- R2: crie o bucket `alfred-user-files` e ligue-o ao binding `FILES` para biblioteca de arquivos privada.
- KV: ligue um namespace ao binding `ALFRED_KV` se deseja contadores de uso persistentes.
- Python: publique `python-worker` e conecte `ALFRED_PYTHON`; este endpoint executa expressões aritméticas restritas, não programas Python arbitrários.
- Sandbox: publique `code-sandbox`, defina `SANDBOX_SECRET` no Worker e `ALFRED_CODE_SANDBOX_SECRET` no Pages, e conecte `ALFRED_CODE_SANDBOX`.
- Google Drive: siga a seção 3 acima e conclua o consentimento OAuth na conta Google.
- Agendador: publique `automation-worker` e confira o Cron Trigger.
- Agente local: instale Python no computador e execute `python local-agent/alfred_agent.py` a partir da pasta `local-agent`; mantenha o terminal aberto. Cada execução exige confirmação local. Não exponha a porta do agente à rede.

A memória pessoal e o feedback não treinam os pesos dos modelos. Eles ficam disponíveis para recuperação contextual e melhoria dos procedimentos. A memória coletiva continua separada e exige revisão administrativa e fonte verificável.


## 15. Memória coletiva — revisão e arquivo no GitHub

Para revisar contribuições feitas na Biblioteca:
1. Crie um segredo forte e exclusivo e cadastre-o no Pages como `ALFRED_KNOWLEDGE_ADMIN_KEY`.
2. Abra `/biblioteca.html`, informe a mesma chave no painel de moderação e carregue as contribuições pendentes.
3. Confira a fonte, o conteúdo, a data e se a informação pode ficar desatualizada antes de aprovar ou rejeitar.

O arquivo automático das contribuições verificadas em `knowledge/verified/` no GitHub é opcional. Para habilitá-lo, configure `ALFRED_KNOWLEDGE_GITHUB_TOKEN` com um Fine-grained PAT limitado ao repositório do Alfred e permissão `Contents: Read and write`. Sem esse secret, a revisão e o uso no banco de dados ainda podem funcionar, mas não haverá arquivamento automático no GitHub. Nunca cole a chave administrativa ou PAT no chat.

## 16. Sequência recomendada para ativar a versão

1. Confira se a última execução do GitHub Actions está verde.
2. Confirme que Cloudflare Pages publicou a branch `main`.
3. Aplique `migrations/0002_evolution.sql` no D1 `alfred-db`.
4. Configure `GITHUB_TOKEN_ENCRYPTION_KEY` e conecte seu repositório pelo Alfred.
5. Configure `ALFRED_KNOWLEDGE_ADMIN_KEY` (e, opcionalmente, `ALFRED_KNOWLEDGE_GITHUB_TOKEN`).
6. Publique `automation-worker` e confira o Cron Trigger.
7. Abra `/evolucao.html`, salve uma memória de teste e execute a bateria de testes.
8. Teste Codex com um arquivo pequeno e um novo arquivo de teste; confira o commit resultante antes de usar em tarefas maiores.
9. Teste Visão somente com uma imagem não sensível e uma chave Gemini que permaneça no nível gratuito.
10. Teste o agente local e os sensores apenas quando estiver diante do equipamento correspondente.

A bateria do painel não chama modelos de IA externos por padrão. Isso é deliberado para evitar consumir cotas ou gerar cobrança enquanto faz diagnóstico.

## 17. Login social e por telefone (Supabase Auth)

A tela de login suporta cadastro tradicional por e-mail/senha e, quando configurados, Google, Apple, Facebook, X e telefone. Os botões externos ficam desabilitados até o cliente Supabase inicializar; provedores não habilitados são ocultados e a tela informa o motivo.

### Variáveis no Cloudflare Pages

Em **Workers & Pages → alfred → Settings → Variables and Secrets**, configure no ambiente Production:

- `SUPABASE_URL`: URL do projeto Supabase.
- `SUPABASE_ANON_KEY`: chave publicável/anon do projeto (não use a `service_role`).
- `SUPABASE_ENABLED_PROVIDERS`: lista separada por vírgula dos provedores ativados no Supabase, por exemplo `google,apple,facebook,x`.
- `SUPABASE_PHONE_ENABLED`: `true` somente quando o login por telefone estiver ativado e o provedor de SMS estiver configurado.

O identificador atual do X é `x`. Para compatibilidade, o valor antigo `twitter` nessa variável também é convertido automaticamente para `x`.

Depois de salvar variáveis, faça novo deployment do Pages para garantir que a versão de produção receba a configuração.

### Configuração no painel Supabase

1. Em **Authentication → URL Configuration**, defina **Site URL** como a origem pública do Alfred e acrescente essa mesma origem à lista **Redirect URLs**. O código retorna para `window.location.origin`; portanto, autorize a origem exata usada no navegador.
2. Em **Authentication → Providers**, habilite cada provedor desejado e informe suas credenciais OAuth. Não liste um provedor em `SUPABASE_ENABLED_PROVIDERS` antes de terminar essa configuração.
3. Copie o **Callback URL** mostrado pelo Supabase para cada provedor e cadastre-o também no painel desse provedor externo. Em projetos hospedados, esse endereço normalmente segue o formato `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Para telefone, habilite Phone em Authentication e configure um serviço de SMS compatível, como Twilio, Vonage ou MessageBird. O envio real depende desse serviço e pode gerar custos por mensagem; não ative essa opção sem conferir as tarifas.

A allowlist de Redirect URLs controla o destino de retorno do usuário. O callback do provedor externo é outro endereço: ele deve apontar para o Supabase, e não diretamente para o Alfred.

### Teste funcional

- Abra a tela em janela anônima e confira que o link **Criar uma conta** está acessível mesmo em telas baixas; em dispositivos menores, a tela de login rola verticalmente.
- Teste o cadastro por e-mail com uma conta de teste. O cadastro tradicional continua usando Cloudflare D1 e Turnstile, independentemente do Supabase.
- Teste cada provedor social individualmente. O botão deve abrir a página de autorização do respectivo serviço e retornar ao Alfred.
- Teste SMS somente com um número que você controla. Solicite o código e confirme-o antes de considerar o login funcional.

A presença de variáveis no Cloudflare não comprova que um provedor OAuth ou SMS esteja operacional; isso só fica confirmado após concluir o fluxo real.

