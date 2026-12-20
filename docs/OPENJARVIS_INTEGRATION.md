# Integração OpenJarvis — arquitetura adaptada ao Alfred

**Estado:** camada de aprendizagem implantada no Alfred.  
**Referência:** OpenJarvis (Stanford), licença Apache-2.0.  
**Objetivo:** absorver princípios, não transplantar o runtime Python inteiro.

## Decisões

O Alfred já possui seleção de provedores, function calling, ferramentas, memória/conhecimento e integração com Cloudflare D1. A adaptação adiciona traces técnicos e recomendação informada por desempenho.

### Mapeamento dos cinco primitivos

| OpenJarvis | Alfred |
|---|---|
| Intelligence | Catálogo de provedores/modelos já existente |
| Engine | Adaptadores em `chat.js` e `_cloudflare-ai.js` |
| Agents | Loop de ferramentas e orquestração |
| Tools & Memory | `assistant-tools.js`, D1 e biblioteca Alfred |
| Learning | `_learning.js` + tabela `alfred_learning_traces` |

## Segurança e privacidade

- Não grava prompts, respostas, nomes, e-mails, IDs de usuário nem conteúdo de ferramentas.
- Registra somente provedor, identificador do modelo, classe de tarefa, latência, sucesso e nota de qualidade opcional.
- Os valores textuais de entrada são usados apenas em memória para classificação; não são persistidos.
- Não altera quotas nem faz fallback silencioso para provedores externos.
- O endpoint exige sessão autenticada e tem limitação de requisições.
- O roteador é recomendatório; o despacho atual do chat permanece inalterado.
- A tabela deve receber política de retenção periódica (90 dias é o prazo operacional sugerido).

## Recomendação

A classificação é determinística e leve. O ranking combina afinidade heurística com histórico empírico dos últimos 30 dias **da mesma classe de tarefa**. Só concede bônus de evidência histórica a modelos com pelo menos três amostras. Isso não é treinamento de pesos nem prova estatística de superioridade.

Os modelos candidatos são filtrados pelas credenciais/bindings presentes no ambiente e correspondem aos identificadores usados pelo catálogo atual do Alfred. Se nenhum provedor estiver configurado, o endpoint retorna recomendação vazia, sem inventar disponibilidade.

## Implantação

1. A migration `0006_openjarvis_learning.sql` foi aplicada ao D1 `alfred-db`.
2. Preview e produção usam atualmente o mesmo binding D1; portanto, a migration é aplicada uma única vez à base compartilhada.
3. O Pages de produção foi implantado a partir da branch `main`.
4. O composer consulta `POST /api/learning/recommend` após uma pausa na digitação; o texto vai no corpo JSON, não na URL. O endpoint exige sessão, origem same-origin e limita a frequência.
5. Comparar recomendações com a seleção manual antes de considerar qualquer roteamento automático.

## Testes

Execute `node --test tests/learning.test.js`. A suíte cobre classificação, complexidade, filtragem por tarefa, ranking baseado em histórico, ausência de provedores e privacidade dos traces. A interface exibe a sugestão no item Auto, sem alterar a escolha nem o despacho do modelo. Testes autenticados de ponta a ponta com sessão real exigem uma sessão do usuário e não devem usar ou expor tokens em logs.
