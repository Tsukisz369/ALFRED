# Integração OpenJarvis — arquitetura adaptada ao Alfred

**Estado:** primeira camada implementada em branch isolada.  
**Referência:** OpenJarvis (Stanford), licença Apache-2.0.  
**Objetivo:** absorver princípios, não transplantar o runtime Python inteiro.

## Decisões

O Alfred já possui seleção de provedores, function calling, ferramentas, memória/conhecimento e integração com Cloudflare D1. A adaptação adiciona a camada que faltava: traces de execução e recomendação informada por desempenho.

### Mapeamento dos cinco primitivos

| OpenJarvis | Alfred |
|---|---|
| Intelligence | Catálogo de provedores/modelos já existente |
| Engine | Adaptadores já existentes em `chat.js` e `_cloudflare-ai.js` |
| Agents | Loop de ferramentas e orquestração já existente |
| Tools & Memory | `assistant-tools.js`, D1 e biblioteca Alfred |
| Learning | `_learning.js` + tabela `alfred_learning_traces` |

## Segurança e privacidade

- Não grava prompts, respostas, nomes, e-mails, IDs de usuário nem conteúdo de ferramentas.
- Somente métricas técnicas agregadas por modelo: provedor, modelo, classe de tarefa, latência, sucesso e nota opcional.
- Não altera quotas ou faz fallback silencioso para provedores externos.
- O roteador é inicialmente observacional/recomendatório. A ativação do despacho automático fica condicionada a validação posterior.
- A limpeza da tabela deve ser realizada por política de retenção (90 dias recomendados).

## Roteamento

A classificação é determinística e leve, executada no Worker. A recomendação usa afinidade de tarefa e, quando houver pelo menos três amostras, desempenho empírico agregado. Sem amostras suficientes, usa heurísticas conservadoras. Isso não constitui treinamento de pesos nem prova estatística de superioridade.

## Implantação

1. Aplicar `migrations/0006_openjarvis_learning.sql` no D1 de produção e preview.
2. Fazer deploy do Pages/Workers.
3. Validar `GET /api/learning/recommend?q=...` autenticado.
4. Comparar recomendações com a seleção manual durante período de observação.
5. Somente então configurar `AUTO_LEARNING_ROUTER=true` (a integração de despacho não é ativada por esta primeira entrega).

## Testes

Execute `node --test tests/learning.test.js`. Testes de integração com D1 e provedores dependem do ambiente Cloudflare e credenciais, e não podem ser simulados como testes reais em ambiente local sem bindings.
