# Alfred: autonomia operacional, multimodalidade e limites físicos

## O que já existe no repositório

- Roteamento entre provedores e fallback local.
- Alfred Core embarcado, com 81 artigos editoriais, busca local e respostas determinísticas.
- Ferramentas com execução em múltiplas rodadas no backend, limites por turno e camada de governança.
- Compartilhamento de tela no navegador e captura de quadros sob demanda.
- Integrações de pesquisa, GitHub, arquivos, e-mail e serviços conectados, sujeitas a credenciais e permissões.

## Mudanças desta etapa

- A busca do Alfred Core passa a usar índice invertido por token: a consulta recupera apenas documentos candidatos, em vez de percorrer o corpus inteiro. O limite de candidatos mantém o custo previsível.
- O seletor do chat oferece Alfred Core · Offline.
- O fallback automático informa quando a resposta foi entregue pelo motor local.
- O sistema visual recebe tokens semânticos, superfícies Mica/Acrylic, estado de foco, scrollbar discreta e adaptações para telas móveis.
- A recomendação de modelo fica oculta quando não há texto no composer, inclusive após envio e nova conversa.

## O que “soberania” significa aqui

Soberania é independência operacional e auditável: o usuário escolhe o provedor, pode operar em modo local, mantém controle dos dados, vê a proveniência das respostas e não fica preso a um único fornecedor. Não significa consciência, AGI comprovada, autonomia irrestrita ou capacidade de agir fisicamente.

## Execução de tarefas longas

A arquitetura recomendada é um ciclo observável de cinco partes:

1. **Planejador:** converte o objetivo em etapas, pré-condições, recursos, riscos e critérios de conclusão.
2. **Percepção:** recebe texto, imagens, áudio e vídeo; registra timestamps e distingue observação de inferência.
3. **Executor:** chama apenas ferramentas explicitamente disponíveis, com permissões mínimas e limites por rodada.
4. **Verificador:** valida resultados com evidências independentes, checagens de estado e testes; não considera uma chamada bem-sucedida como prova de que o objetivo foi atingido.
5. **Ledger:** registra ferramenta, argumentos redigidos, duração, resultado, falhas, aprovação e estado final.

O backend já tem execução de ferramentas em múltiplas rodadas. A evolução seguinte deve transformar o histórico operacional em um plano persistente com etapas, checkpoints, retomada após falhas, idempotência e verificação de cada resultado. Não se deve expor raciocínio privado; a interface deve mostrar plano, ações, evidências e decisões relevantes.

## Multimodalidade e atuação no mundo físico

O navegador já pode compartilhar a tela e enviar capturas quando o usuário pergunta. Isso não equivale a vídeo contínuo multimodal em tempo real, áudio full-duplex ou percepção simultânea de fala e vídeo. Para isso, o Alfred precisa de um transporte de mídia em tempo real, modelo que aceite áudio/vídeo, sincronização temporal, tratamento de interrupções, consentimento explícito e política de retenção.

Preparar comida, descarregar compras ou montar chicotes elétricos exige hardware robótico real: câmeras/sensores, braços e garras, controladores, drivers, calibração, mapa de ambiente, detecção de força, parada de emergência e testes físicos. Um chatbot web, por si só, não consegue executar essas ações. O Alfred pode planejar e orientar; só poderá operar um robô quando houver um adaptador de hardware real, testado e autorizado. Ações de risco físico, elétrico, térmico ou químico exigem limites rígidos, supervisão humana e intertravamentos independentes do modelo.

## Critério de maturidade

Nenhuma capacidade deve ser anunciada como implementada apenas porque existe um botão, prompt ou plano. Cada habilidade precisa de teste automatizado, teste de integração, medição de latência, teste de falhas, avaliação de segurança e confirmação em ambiente real. Métricas de benchmark não provam inteligência geral; hipótese nova, prova matemática, descoberta científica e execução física são capacidades diferentes e precisam ser avaliadas separadamente.
