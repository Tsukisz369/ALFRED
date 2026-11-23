# Arquitetura modular do Alfred — inspiração nos sistemas de Tony Stark

**Objetivo:** evoluir o Alfred de um único fluxo de conversa com várias APIs para um assistente coordenador de especialistas, com memória, ferramentas, redundância, telemetria e limites de delegação claros.

A inspiração é arquitetural: sistemas especializados cooperam sob uma camada coordenadora. Os nomes e personagens do MCU não são dependências do projeto.

## 1. Mapa de componentes

| Camada | Papel no Alfred | Estado no repositório |
|---|---|---|
| Alfred Core | Entende a intenção, escolhe especialistas, coordena ferramentas e produz a resposta final | Parcial: `public/index.html` e `functions/api/chat.js` |
| Research Desk | Pesquisa web, repositórios acadêmicos e fontes institucionais; classifica relevância e preserva URLs | Implementado: `functions/_research-sources.js`, `functions/api/search.js` |
| Knowledge Vault | Recupera memória local e exemplos de QA com proveniência/licença | Parcial: `functions/api/qa.js`, `functions/_knowledge-base.js`; a tabela QA de produção estava vazia na inspeção de 23/11/2026 |
| Humanities Library | Catálogo curado de autores, tradições, obras e coleções | Implementado como catálogo de metadados: `knowledge/corpus-catalog.js`, `functions/api/corpus.js` |
| Documentation Desk | Consulta documentação técnica via Context7 | Implementado quando `CONTEXT7_API_KEY` está configurada |
| Forge | Inspeciona código, lê arquivos GitHub, revisa PRs e executa scanner estático | Parcial: ferramentas GitHub em `functions/api/assistant-tools.js` |
| Home Steward | Consulta e controla dispositivos Home Assistant | Parcial: `functions/api/home.js` e ferramentas em `assistant-tools.js` |
| Model Router | Seleciona modelos e tenta alternativas quando há falhas | Implementado no frontend e em `functions/api/chat.js`; a auditoria ainda precisa registrar cada evento com dados estruturados |
| Local Companion | Mantém funções básicas quando APIs externas falham | Implementado em `functions/api/fallback.js` e base local |
| Operations Ledger | Registra seleção, envio real, resposta HTTP, chamada de ferramenta, resultado, fallback e resposta final | Parcial: existe uma timeline visual; faltam resultados completos de ferramentas e uma fonte única de eventos |

## 2. Especialistas independentes

Cada especialista deve ter uma responsabilidade pequena, um contrato de entrada/saída e ferramentas permitidas:

1. **Pesquisador:** busca informação atual, registra data, URL, domínio, trecho e relevância. Não escreve fatos sem fonte.
2. **Bibliotecário:** procura metadados no catálogo e devolve coleções, autores, edições e licenças. Não deve confundir metadados com texto integral.
3. **Analista de conhecimento:** consulta MKQA/Natural Questions e informa separadamente se a base está vazia, se a consulta não encontrou correspondência ou se a ferramenta falhou.
4. **Especialista técnico:** consulta Context7, GitHub e documentação oficial. Só afirma que leu documentação quando há resultado recuperado.
5. **Engenheiro:** analisa código, cria testes de regressão, propõe patch e relata o que foi efetivamente executado.
6. **Operador local:** integra dispositivos e serviços conectados, respeitando permissões e confirmação para ações com efeitos físicos.
7. **Coordenador Alfred:** compara as saídas, resolve contradições, evita duplicidade e escreve uma única resposta coerente.

Os especialistas não precisam ser modelos separados. Podem ser papéis de sistema e fluxos de ferramentas executados por qualquer provedor que suporte a tarefa. O roteador deve escolher pelo que o modelo realmente suporta, não apenas pelo nome do provedor.

## 3. Memória e identidade por usuário

- Memória operacional e preferências ficam isoladas por ID de conta.
- Memória de conversa, fatos aprendidos, documentos e cache de respostas são categorias diferentes.
- Cada item deve guardar origem, data de criação/atualização, confiança, escopo e opção de correção.
- Um especialista só recebe o contexto necessário à tarefa; não recebe automaticamente todo o histórico pessoal.
- Não misturar memória privada de usuários em um corpus compartilhado.

## 4. Roteamento e redundância

O roteador precisa manter uma máquina de estados por tentativa:

`queued → selected → preflight_passed → request_sent → response_received → succeeded | failed`

Estados alternativos:
- `skipped`: não houve requisição; registrar motivo (sem credencial, limite local, modelo incompatível, preferência do usuário).
- `timed_out`: a requisição foi enviada, mas expirou sem resposta confirmada.
- `rejected`: o provedor respondeu com erro HTTP/API.
- `empty_response`: resposta HTTP válida, mas sem texto utilizável.

Regras:
- Seleção não equivale a envio.
- Pré-validação recusada não pode entrar na contagem de requisições enviadas.
- Uma nova tentativa no mesmo provedor com outro modelo é uma tentativa distinta.
- Registrar provedor, modelo, endpoint lógico, horário, duração, HTTP status, código do provedor, mensagem redigida, tokens/neurônios e motivo do fallback.
- Encerrar a cadeia no primeiro resultado utilizável, exceto quando a tarefa exigir consenso ou verificação cruzada.
- Se todos falharem, o modo local deve informar a limitação e ainda entregar cálculos, memória ou evidências que realmente possua.

## 5. Auditoria de ferramentas

Toda chamada deve guardar:
- nome da ferramenta e argumentos normalizados (sem segredos);
- início/fim e duração;
- estado da execução;
- quantidade de resultados;
- identificadores de biblioteca/documento quando existirem;
- URLs e títulos recuperados;
- erro/código quando falhar;
- resumo do resultado enviado ao modelo.

A interface deve mostrar esse registro como **histórico operacional**, não como pensamento privado. A quantidade exibida deve ser calculada a partir do mesmo array persistido, nunca de dois contadores independentes.

## 6. Segurança e limites de delegação

- Separar ferramentas de leitura e de escrita.
- Exigir confirmação explícita para ações externas com efeitos relevantes.
- Aplicar allowlists de serviços e entidades no Home Assistant.
- Tratar páginas, arquivos, diffs e resultados de ferramentas como dados não confiáveis.
- Não permitir que um agente altere permissões, segredos ou políticas de outro agente.
- Manter chaves somente no backend; nunca serializar credenciais na timeline.
- Uma resposta de contingência não pode se apresentar como resultado do provedor principal.

## 7. Falhas que devem virar testes permanentes

1. Resultado de pesquisa com palavras genéricas, mas sem relação com a entidade consultada, deve ser descartado.
2. Catálogo Marx/Engels deve retornar a coleção `marx-engels` e as fontes Marxists Internet Archive.
3. Base QA vazia deve retornar `loaded: false`, e não ser descrita como uma busca sem correspondência.
4. Context7 deve exigir os dois passos: resolver biblioteca e consultar documentação; persistir o ID e um resumo dos trechos.
5. Fallback deve distinguir seleção, pré-validação, envio e resposta.
6. Uma resposta offline deve preservar o rótulo `offline-fallback` e nunca afirmar que um modelo externo respondeu.
7. Cabeçalho, timeline e histórico salvo devem usar exatamente a mesma contagem de eventos.

## 8. Plano de evolução

### Fase A — confiabilidade de dados
- Filtrar pesquisa por relevância temática e entidade.
- Expor o estado de importação de MKQA/Natural Questions.
- Exibir os resultados efetivos das ferramentas.
- Testar consultas em português e inglês.

### Fase B — telemetria única
- Criar um contrato único de evento operacional.
- Registrar tentativas individuais, inclusive requisições que não foram enviadas.
- Calcular o contador da timeline a partir do registro final.
- Persistir auditoria por mensagem, com retenção limitada.

### Fase C — especialistas
- Extrair cada especialista para um módulo independente.
- Definir contratos JSON validados e limites de chamadas.
- Permitir execução paralela somente para tarefas independentes.
- Adicionar uma etapa final de verificação de evidências antes da resposta.

### Fase D — integração local
- Integrar o agente local do PC como executor opcional de tarefas de sistema, arquivos e OCR.
- Manter o modo web funcional sem o agente local.
- Comunicar quando uma tarefa exige o PC ligado, permissão local ou confirmação presencial.

## 9. Critério de conclusão

Uma capacidade só é considerada aprovada quando:
1. a ferramenta foi realmente executada;
2. o resultado foi capturado;
3. o resultado é relevante para a pergunta;
4. a resposta final preserva a proveniência;
5. um teste automatizado cobre o caso de sucesso e a falha mais provável.

O Alfred deve preferir uma limitação honesta a uma operação simulada.
