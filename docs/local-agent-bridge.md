# Local Agent Bridge (proposta técnica)

Este documento define o contrato para um agente desktop **opcional e desativado por padrão**. A aplicação Cloudflare Pages/Workers não hospeda o agente, não abre portas locais e não recebe acesso remoto ao computador.

## Transporte e escopo

- O agente desktop inicia um servidor HTTP e/ou WebSocket exclusivamente em loopback: `127.0.0.1` e, quando necessário, `[::1]`. Nunca escutar em `0.0.0.0`, interfaces LAN ou endereço público.
- O navegador conversa diretamente com `http://127.0.0.1:<porta>` ou `ws://127.0.0.1:<porta>`. O backend Cloudflare não faz proxy de comandos, não armazena credenciais locais e não pode iniciar sessões no computador.
- O usuário precisa instalar/iniciar o agente e habilitar a integração explicitamente. Sem agente ativo e consentimento, o ALFRED permanece somente web.

## Autenticação de sessão

1. O agente gera um token criptograficamente aleatório, de uso único, com validade curta (máximo recomendado: 60 segundos), associado a uma única sessão e origem web autorizada.
2. A entrega do token ocorre por fluxo local iniciado pelo usuário (por exemplo, código de pareamento exibido pelo desktop e confirmado na interface). Nunca colocar token em URL, query string, logs, analytics, armazenamento persistente ou mensagens para Cloudflare.
3. O handshake HTTP/WebSocket valida token, expiração, uso único, `Origin` exata da aplicação autorizada e cabeçalho `Host` estritamente loopback. Rejeitar origens ausentes/desconhecidas, conexões cross-origin, DNS rebinding e tentativas de reutilização.
4. Após autenticar, invalidar o token de pareamento e emitir credencial de sessão efêmera, limitada à sessão e revogável. Renovação exige novo pareamento explícito.

## Contrato de ações e consentimento

- Mensagens usam JSON versionado e um catálogo fechado de capacidades tipadas (por exemplo: listar arquivos selecionados, abrir um arquivo escolhido ou iniciar uma aplicação permitida). Não aceitar shell arbitrário, JavaScript remoto, caminhos livres, scripts, macros ou comandos genéricos.
- Cada pedido inclui `request_id`, ação, argumentos validados e resumo legível do efeito. O agente mostra a ação e seus alvos ao usuário e exige confirmação explícita **para cada ação**, antes da execução. Consentimento anterior não autoriza ações futuras ou em lote.
- Negação, timeout, cancelamento, desconexão e revogação resultam em nenhuma execução. Respostas incluem o mesmo `request_id`, estado e resultado mínimo; nunca afirmar sucesso antes da confirmação do agente.
- Aplicar allowlist de capacidades, validação de caminhos com resolução real e bloqueio de traversal/symlinks, limites de tamanho/tempo, rate limit e logs locais sem segredos. Ações destrutivas ou com efeitos externos exigem confirmação reforçada e descrição específica.

## Segurança e privacidade

- O agente deve permanecer inativo até opt-in, oferecer botão de desconexão/revogação e encerrar sessões ao sair ou bloquear o desktop.
- Aplicar CORS de origem exata, proteção contra CSRF e DNS rebinding, validação de `Origin`/ `Host`, limite de conexões e rejeição de payloads inesperados. Não confiar apenas em CORS como autenticação.
- Não expor arquivos, clipboard, teclado, tela, credenciais ou dispositivos por padrão. Solicitar permissões separadas e limitadas quando uma capacidade futura realmente exigir esses recursos.
- Não enviar tokens, conteúdo local ou resultados sensíveis ao Cloudflare por telemetria. A página web recebe somente o resultado necessário para a conversa e o usuário pode interromper a sessão a qualquer momento.

Este contrato é uma especificação futura; **não implementa** servidor local, execução de comandos, controle remoto ou qualquer nova permissão no deployment atual.
