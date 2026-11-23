# Plano de Evolução Arquitetural do Alfred

**Versão:** 1.0  
**Objetivo:** evoluir a confiabilidade, a qualidade intelectual, a memória e a capacidade operacional sem autonomia irrestrita.

## Princípios de execução

- Priorizar correções que reduzam falhas observáveis.
- Separar ambiente de teste, preview e produção.
- Manter alterações pequenas, revisáveis e reversíveis.
- Usar testes reproduzíveis e registrar versões dos modelos e serviços externos.
- Não armazenar segredos em logs, testes, documentação ou repositório.
- Nenhuma automação pode ultrapassar os limites de permissão definidos pelo titular da conta.

## Fase 1 — Base confiável e observável

**Prioridade: imediata**

1. Consolidar testes unitários e de integração das rotas, memória, autenticação, biblioteca e provedores.
2. Criar verificações de saúde por serviço, distinguindo chave configurada, conectividade, quota e resposta válida.
3. Padronizar identificadores de execução e registrar duração, provedor, modelo, status HTTP, latência e categoria de erro.
4. Exibir tentativas e fallbacks na linha do tempo, sem notificações intrusivas para erros de roteamento.
5. Criar um relatório de regressão para telas críticas: login, conversa, configurações, biblioteca, dados e integrações.

**Critério de conclusão:** cada falha comum é reproduzível e identificável sem expor dados pessoais ou credenciais.

## Fase 2 — Qualidade de respostas e avaliação

1. Montar um conjunto de perguntas de referência cobrindo fatos, raciocínio, programação, pesquisa, idiomas e tarefas longas.
2. Salvar prompts, data, provedor, modelo, parâmetros e respostas de teste — sem dados pessoais reais.
3. Avaliar completude, precisão, citações, obediência ao idioma, clareza, latência e custo/quota.
4. Comparar modelos com perguntas e condições equivalentes.
5. Fazer revisão humana de respostas de alto impacto e de mudanças no conjunto de avaliação.
6. Registrar limitações de benchmark e evitar classificar um modelo como superior a partir de um único resultado.

**Critério de conclusão:** alterações de prompts, roteamento ou modelos têm comparação anterior/posterior e casos de regressão.

## Fase 3 — Memória rastreável e corrigível

1. Separar perfil, preferências, memória individual, memória episódica e conhecimento coletivo.
2. Armazenar origem, data de registro, confiança, validade e estado de revisão dos fatos.
3. Criar operações de consultar, corrigir, expirar e excluir memória por titular.
4. Evitar inferências sensíveis e não converter automaticamente conteúdo de conversa em memória permanente.
5. Manter isolamento por usuário em consultas, índices, vetores, arquivos e ferramentas.
6. Criar testes de isolamento entre contas e de exclusão efetiva.

**Critério de conclusão:** cada memória tem finalidade e origem identificáveis, e o titular consegue corrigir ou remover seus registros.

## Fase 4 — Resiliência e recuperação controlada

1. Manter espelho independente do repositório e backups versionados dos dados essenciais.
2. Definir retenção, criptografia, acesso e procedimento de restauração.
3. Testar restauração em ambiente separado, sem sobrescrever dados de produção.
4. Implementar monitoramento e alertas para indisponibilidade, falhas de autenticação e limites de quota.
5. Criar recuperação automática apenas para operações limitadas, idempotentes e previamente autorizadas.
6. Manter limites de execução, logs auditáveis e mecanismo administrativo de pausa/desligamento.

**Critério de conclusão:** é possível restaurar uma versão conhecida do sistema e dos dados de teste sem conceder ao Alfred autonomia para replicar-se ou alterar infraestrutura sem autorização.

## Fase 5 — Ferramentas e autonomia progressiva

A autonomia deve ser introduzida por classe de risco:

| Classe | Exemplos | Regra |
|---|---|---|
| Baixo risco | leitura, busca, diagnóstico, relatório local | Pode ser executada dentro das permissões concedidas |
| Risco moderado | editar rascunho, abrir PR, reorganizar dados reversíveis | Revisão e confirmação conforme o escopo |
| Alto impacto | publicar, enviar mensagens, excluir dados, alterar infraestrutura, gastar dinheiro | Confirmação explícita, específica e imediatamente anterior |

Nenhuma ação deve ampliar as próprias permissões, adquirir recursos externos, criar credenciais, contornar limites ou ocultar sua execução.

## Fase 6 — Pesquisa e transparência

1. Manter um diário de decisões arquiteturais (ADR) para mudanças importantes.
2. Documentar hipóteses, alternativas rejeitadas, efeitos colaterais e critérios de aceitação.
3. Identificar dependências externas e registrar mudanças de versões e políticas.
4. Produzir relatórios periódicos de qualidade, falhas, disponibilidade e regressões.
5. Tornar explícita a diferença entre fatos observados, interpretações e hipóteses.

## Indicadores sugeridos

- Taxa de testes aprovados e regressões reabertas.
- Taxa de solicitações concluídas sem fallback.
- Latência mediana e percentil 95 por provedor/modelo.
- Percentual de erros com causa identificada.
- Taxa de respostas que seguem o idioma selecionado.
- Taxa de sucesso de restauração em ambiente de teste.
- Número de incidentes de isolamento de dados (meta: zero).
- Percentual de memórias com origem, data e opção de correção.

## Sequência recomendada

1. Concluir a Fase 1 antes de ampliar automações.
2. Executar a Fase 2 em paralelo com as correções de provedores.
3. Implementar a Fase 3 antes de ampliar o compartilhamento de conhecimento.
4. Validar backups e restauração antes de qualquer mudança estrutural de infraestrutura.
5. Só depois avaliar novas ações autônomas, sempre com permissões e critérios de parada claros.

Este plano é incremental. Cada fase pode ser reordenada quando dados de produção, incidentes ou testes demonstrarem outra prioridade.
