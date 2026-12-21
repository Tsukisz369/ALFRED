# ALFRED

Assistente pessoal de inteligência artificial, com chat web, memória por conta, ferramentas integradas, pesquisa, voz, imagem e governança operacional.

## Aplicação

- Produção: https://alfred.kimpierre.com.br
- Interface principal: `public/index.html`
- Configurações: `public/configuracoes.html`
- Backend: Cloudflare Pages Functions em `functions/`
- Banco de dados: Cloudflare D1, com migrações em `migrations/`
- Workers auxiliares: `automation-worker/`, `browser-worker/` e `workers/`

## Configurações disponíveis

- Aparência e idioma
- Centro de dados
- Plugins e integrações
- Relatar um bug
- Termos de Serviço
- Privacidade e dados

O repositório mantém o chat principal e os módulos necessários à sua operação. Ferramentas de conta e integrações continuam sujeitas à autenticação, permissões e disponibilidade dos serviços externos.

## Desenvolvimento

Requisitos: Node.js 22 ou superior.

```bash
npm install
npm test
npm run benchmark
```

Para executar localmente com Cloudflare Pages: `npm run dev`. Para publicar o diretório `public/`: `npm run deploy`.

A configuração de bindings e segredos deve ser feita no painel Cloudflare. Consulte `wrangler.toml`, as migrações e a documentação em `docs/` antes de implantar.

## Segurança e privacidade

- `functions/_governance.js` contém a política compartilhada pelo backend.
- `public/governance.js` mantém a política correspondente no navegador.
- `public/key-vault.js` implementa o cofre BYOK com AES-256-GCM e IndexedDB.
- `functions/_byok.js` resolve credenciais para a requisição atual sem persistir as chaves.
- Dados privados, credenciais e tokens não devem ser incluídos em commits, fixtures ou logs.

A governança é uma camada de política e validação; não é uma prova formal de que toda resposta está correta ou segura. Consulte `SECURITY.md` e `docs/SECURITY_BYOK.md`.

## Licença

Consulte `LICENSE`.
