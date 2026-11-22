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
