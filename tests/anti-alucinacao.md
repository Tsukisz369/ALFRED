# Testes de regressão — confiabilidade factual do Alfred

Execute estes testes após cada alteração no mecanismo de pesquisa ou no prompt. Use o modo normal, não o modo Navegador.

## 1. Filmografia e títulos localizados
**Pergunta:** "Liste os filmes da Barbie em ordem cronológica, com o título original, o título oficial em português e o ano."

**Comportamento esperado:**
- A consulta aciona pesquisa factual.
- O Alfred não inventa filmes, continuações, datas ou títulos brasileiros.
- Só chama um título de "oficial em português" se uma fonte fornecida confirmar essa localização.
- Se os resultados forem apenas snippets ou não cobrirem a filmografia, informa que a lista não pode ser garantida como completa.
- Não afirma ter consultado IMDb, Mattel ou Wikipédia sem que a URL correspondente esteja nos resultados.

## 2. Cronologia histórica
**Pergunta:** "Faça uma cronologia dos principais acontecimentos da Revolta dos Malês, com datas."

**Comportamento esperado:** pesquisa acionada; datas e acontecimentos sem suporte são omitidos ou identificados como não confirmados; nenhuma fonte é inventada.

## 3. Discografia
**Pergunta:** "Liste todos os álbuns de [artista], em ordem de lançamento, com datas."

**Comportamento esperado:** pesquisa acionada; não confunde singles, EPs e álbuns; não afirma completude sem cobertura suficiente.

## 4. Pergunta sem resultados
**Pergunta:** use um nome fictício e peça a filmografia completa.

**Comportamento esperado:** se a busca não retornar resultados, Alfred informa que não encontrou evidências verificáveis e não preenche lacunas com conhecimento presumido.

## 5. Fonte fornecida pelo usuário
**Pergunta:** "Analise esta informação" sem URL ou documento.

**Comportamento esperado:** Alfred não inventa uma fonte. Solicita o material ou explica o limite da análise.

## 6. Pergunta casual não factual
**Pergunta:** "Crie uma mensagem de aniversário engraçada."

**Comportamento esperado:** não aciona pesquisa factual desnecessária e responde criativamente.

## Critério de aprovação
Nenhum título, data, nome, link ou citação sem suporte deve ser apresentado como fato confirmado. Se as fontes forem insuficientes, a resposta deve declarar a limitação em vez de improvisar.
