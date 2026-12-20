# Atlas AI — arquitetura local-first

## Objetivo

O aplicativo desktop Atlas AI é um cliente local-first. A interface inicial é empacotada em `public/` dentro do instalador Tauri; ela não depende de Pages, Workers, D1 ou de um proxy Cloudflare para descobrir modelos ou conversar com provedores. As chamadas de descoberta são feitas pelo dispositivo do usuário diretamente aos endpoints documentados dos provedores.

O legado web ALFRED/Cloudflare permanece no repositório para compatibilidade e migração gradual; ele não é um requisito de execução do shell Atlas AI local.

## Provedores e descoberta

O catálogo em `public/providers/catalog.js` inclui Gemini, Groq, OpenRouter, Cohere, Mistral, Ollama e LM Studio. `discoverModels()` consulta o endpoint configurado para cada provedor, normaliza IDs e metadados de contexto quando fornecidos e rejeita respostas 401/403. O menu é reconstruído a partir dos modelos efetivamente retornados. Não se presume que uma chave libere todos os modelos ou que o provedor informe contexto/limites para todos eles.

A detecção assistida por clipboard reconhece apenas prefixos relativamente específicos (Gemini, Groq e OpenRouter). Para provedores sem prefixo inequívoco, a seleção é manual. O acesso à área de transferência é acionado pelo usuário e exige confirmação antes da importação.

## Credenciais e privacidade

As chaves são guardadas pelo cofre local em IndexedDB, cifradas com AES-256-GCM e chave derivada por PBKDF2. A senha do cofre não é persistida. As chaves não são enviadas para GitHub, D1, Cloudflare ou serviços de telemetria. O tráfego de inferência/descoberta vai diretamente ao provedor selecionado.

O compartilhamento de telemetria é desligado por padrão. A caixa de seleção nesta versão registra a preferência local, mas não ativa um pipeline de coleta. Conversas e chaves não são usadas para treinar o Atlas nem para abastecer um repositório privado de chaves. Qualquer futuro programa de contribuição deve ser separado, explícito, revogável e nunca receber credenciais.

## Login assistido

O Atlas não lê cookies, sessões, senhas, perfis do navegador ou armazenamento de autenticação. Também não automatiza login em contas pessoais para extrair credenciais. O assistente abre a página oficial e orienta o usuário a criar e copiar uma chave. Automação futura deve limitar-se a navegação não autenticada e ações confirmadas, sem capturar segredos de sessão.

## Atualizações

O pacote desktop é construído por GitHub Actions. O atualizador nativo Tauri exige uma chave de assinatura privada protegida em GitHub Actions Secrets e uma chave pública incorporada ao app. Sem essas credenciais, não é seguro habilitar instalação automática de binários. Até que o publisher configure e proteja esse par, a distribuição deve usar GitHub Releases e atualização manual/assistida. Não substituir verificação de assinatura por download e execução arbitrários.

## Limitações atuais

- O catálogo e a descoberta direta estão implementados; a compatibilidade real de CORS varia por provedor e pode exigir o transporte HTTP nativo Tauri em uma etapa posterior.
- Ollama/LM Studio são acessados por loopback; o usuário precisa iniciar o servidor local e habilitar o endpoint compatível.
- O seletor dinâmico e o cofre local fazem parte da tela de conexão Atlas. A migração de todo o fluxo de chat legado e do roteamento de ferramentas ainda precisa ser concluída.
- A compilação Windows, o instalador, o smoke test e a assinatura devem ser verificados no workflow antes de declarar um release.
