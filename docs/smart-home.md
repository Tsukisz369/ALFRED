# Google Home, Chromecast e Smart TV

## O que funciona em um site

A página `/dispositivos.html` já oferece APIs locais de sensores (Serial/USB e BLE) com seleção explícita. O Google Cast Web Sender pode acrescentar descoberta de receivers e controle de mídia em navegadores compatíveis, usando HTTPS e a SDK oficial:

- https://developers.google.com/cast/docs/web_sender/integrate
- https://developers.google.com/cast/docs/overview

O Cast SDK controla uma sessão de mídia (reproduzir, pausar, parar, volume e busca quando suportados) em Chromecast e TVs compatíveis. Isso não equivale a controle completo da TV: ligar/desligar, trocar entrada HDMI, navegar em menus ou controlar qualquer fabricante exige outra API/integração.

O Web Sender é destinado a navegadores compatíveis com Cast, como Chrome em desktop/Android. Safari no iOS não oferece a mesma compatibilidade de Web Sender; nesse caso, o usuário pode usar o app Google Home ou um app móvel nativo compatível.

## Google Home APIs

As Home APIs oficiais permitem que apps nativos interajam com estruturas, cômodos, dispositivos, traits e automações. A implementação é nativa em Kotlin no Android e Swift no iOS, com OAuth e configuração de projeto no ecossistema Google Home:

- https://developers.home.google.com/apis/android/overview
- https://developers.home.google.com/apis/ios/automation

A documentação consultada informa que o Developer Console ainda não está disponível para novos registros. Portanto, não se deve prometer uma integração web direta com todas as entidades Google Home até que o acesso ao programa e as credenciais necessárias estejam disponíveis.

## Caminho para controle de TVs de vários fabricantes

Para controlar TVs e dispositivos de várias marcas a partir do Alfred Web, o caminho mais prático é um bridge doméstico como Home Assistant, instalado na rede local ou em equipamento dedicado. O Alfred precisará de uma integração individual por usuário, autenticação armazenada cifrada e uma conexão segura (por exemplo, túnel autenticado). Não coloque URL privada, token de acesso ou senha no HTML, no JavaScript público, no GitHub ou em logs.

A futura integração deverá:
1. associar cada bridge à conta correta do Alfred;
2. cifrar credenciais no servidor e nunca devolver o token ao navegador;
3. descobrir entidades autorizadas e exibir seus nomes/estados;
4. permitir apenas serviços explicitamente permitidos;
5. pedir confirmação antes de ações disruptivas (desligar TV, alterar entrada, iniciar automação);
6. registrar resultado confirmado, sem afirmar sucesso quando o dispositivo não responder.

## Estado desta etapa

A documentação e os limites técnicos estão definidos. A conexão real com sua casa ainda depende de um Chromecast/TV compatível, navegador suportado e/ou bridge doméstico configurado. Nenhum dispositivo foi descoberto ou controlado nesta alteração.

## Bridge Home Assistant disponível no Alfred

A página de dispositivos também oferece uma integração por conta com Home Assistant:
- O usuário informa URL HTTPS e token de longa duração.
- O servidor só aceita hosts listados em `ALFRED_HOME_ALLOWED_HOSTS` (nomes DNS separados por vírgula).
- O token é cifrado com AES-GCM e `HOME_INTEGRATION_ENCRYPTION_KEY` antes de ser armazenado no D1; não é enviado de volta ao navegador.
- Cada integração é associada ao ID da conta Alfred.
- A lista de entidades é filtrada para `media_player`, `remote`, `light` e `switch`.
- Serviços permitidos são allowlisted. Desligar TV, luz ou switch exige confirmação explícita.

### Configuração necessária no Cloudflare

1. Crie um acesso HTTPS remoto ao Home Assistant, preferencialmente por Cloudflare Tunnel com autenticação apropriada. O Worker Cloudflare não alcança diretamente um endereço privado da sua rede doméstica.
2. Em Home Assistant, crie um Long-Lived Access Token no perfil da conta que será usada pela integração.
3. Em Cloudflare Pages > Settings > Variables and Secrets, configure:
   - `ALFRED_HOME_ALLOWED_HOSTS`: apenas o hostname HTTPS do túnel, sem protocolo, por exemplo `casa.seudominio.com`.
   - `HOME_INTEGRATION_ENCRYPTION_KEY`: 64 caracteres hexadecimais (32 bytes). Gere localmente com `openssl rand -hex 32` e cadastre como secret.
4. Faça novo deploy do Alfred.
5. Em Dispositivos, informe a URL HTTPS autorizada e o token. Depois selecione a TV/Chromecast e use os controles disponíveis.

Não coloque token em issues, commits, prints, logs ou prompts. Se a chave de cifragem for perdida, tokens armazenados deixam de poder ser descriptografados e será necessário reconectar as contas.

A integração foi implementada no código, mas depende dessas variáveis, de uma instância Home Assistant acessível por HTTPS e de entidades configuradas. Não foi possível validar um dispositivo real sem a instância e o token do usuário.
