# Pesquisa federada e base de perguntas e respostas

## Pesquisa na internet

A rota autenticada `GET /api/search?q=...` combina a busca web já existente (DuckDuckGo HTML) com fontes especializadas públicas:

- Wikipedia: contexto enciclopédico inicial, não substitui fontes primárias.
- Crossref: metadados de publicações e DOI.
- OpenAlex: catálogo de trabalhos acadêmicos e autoria.
- arXiv: preprints, que podem não ter revisão por pares.
- GitHub: repositórios e documentação de software.
- Hugging Face: descoberta de datasets.
- Google Programmable Search, Brave Search e Tavily: opcionais, ativados somente quando as respectivas variáveis de ambiente estão configuradas.

Variáveis opcionais no Cloudflare Pages:
- `GOOGLE_SEARCH_API_KEY` e `GOOGLE_SEARCH_ENGINE_ID`
- `BRAVE_SEARCH_API_KEY`
- `TAVILY_API_KEY`

Sem essas chaves, o Alfred ainda consulta as fontes públicas sem chave. Não há acesso universal garantido: redes sociais, fóruns privados, páginas com login, paywalls, bloqueios geográficos e APIs com limites podem não estar disponíveis. A busca deve respeitar termos de uso, privacidade e limites de requisição.

## Datasets de perguntas e respostas

### MKQA

- Fonte: https://huggingface.co/datasets/apple/mkqa
- Dados originais: https://github.com/apple/ml-mkqa
- 10.000 perguntas alinhadas em 26 idiomas, incluindo português.
- Licença declarada no script de importação: CC BY-SA 3.0.
- O dataset é derivado de perguntas do Natural Questions, mas as respostas foram coletadas independentemente e traduzidas.

A importação é 100% remota. Não instale Node.js, Wrangler, Git ou qualquer programa no computador do usuário.

#### Configuração única

No GitHub, abra **Settings → Secrets and variables → Actions** do repositório:

1. Em **Variables**, crie `CLOUDFLARE_ACCOUNT_ID` com o ID da conta Cloudflare.
2. Em **Secrets**, crie `CLOUDFLARE_API_TOKEN` com um token da Cloudflare que tenha permissão **D1:Edit** na conta correta.

O token fica armazenado como secret do GitHub e não deve ser colocado no código.

#### Executar a importação

Na publicação desta evolução, um workflow remoto adicional importará automaticamente os idiomas `es`, `fr`, `de` e `it` para o D1. Acompanhe **Actions → Expandir MKQA para espanhol, francês, alemão e italiano**. O processo usa o runner hospedado pelo GitHub e respeita o limite diário do D1 Free. Se precisar repetir, o workflow pode ser executado novamente; os IDs determinísticos evitam duplicatas.

Para outras importações manuais:

1. Abra a aba **Actions** do repositório.
2. Selecione **Importar MKQA para Cloudflare D1**.
3. Clique em **Run workflow**.
4. Escolha um idioma por execução: `pt` (português), `en` (inglês), `es` (espanhol), `fr` (francês), `de` (alemão) ou `it` (italiano). Para ampliar a cobertura, repita a execução para os idiomas desejados; o importador usa IDs determinísticos e não duplica registros.
5. Acompanhe os passos e o resultado na própria execução do GitHub Actions.

O runner hospedado pelo GitHub baixa o arquivo original, executa `scripts/import-qa-datasets.mjs`, gera os lotes temporários e os envia diretamente ao banco remoto `alfred-db` por Wrangler. O runner é descartado ao fim do trabalho; nada é armazenado no computador do usuário.

A importação usa `INSERT OR IGNORE` e IDs determinísticos, então pode ser repetida sem duplicar os registros já inseridos. O workflow aplica as migrações remotas antes de importar e executa uma consulta de conferência ao final.

**Limite do plano gratuito:** o D1 Free inclui 100.000 linhas escritas por dia e 5 GB de armazenamento total por conta. A importação de um idioma do MKQA fica abaixo desse limite; não selecione todos os idiomas de uma só vez. Os limites podem ser consultados na documentação oficial do D1.

### Natural Questions

- Fonte: https://github.com/google-research-datasets/natural-questions
- Documentação e download: https://ai.google.com/research/NaturalQuestions/download
- Aproximadamente 307 mil exemplos de treino, 8 mil de desenvolvimento e 8 mil de teste.
- O pacote original completo é muito grande (aproximadamente 42 GB); a versão simplificada de treino tem cerca de 4 GB.
- Licença dos dados indicada pela documentação do dataset: CC BY-SA 3.0. A licença do código/utilitários do repositório é separada.

Natural Questions não deve ser importado pelo procedimento MKQA. Sua ingestão exigirá um workflow remoto próprio, com processamento em partes e respeito ao limite diário gratuito do D1. Não baixar esse conjunto para o computador do usuário.

## Consulta à base

A consulta autenticada é `GET /api/qa?q=pergunta&lang=pt`. Idioma padrão: português. A resposta inclui licença e URL de origem para atribuição.

## Busca semântica e limites gratuitos

- O modelo `@cf/baai/bge-m3` é multilíngue e executa na infraestrutura Workers AI; o código limita as chamadas de embeddings a 250 por dia para preservar a franquia. Se a cota for atingida ou o modelo falhar, a busca lexical continua disponível.
- A busca usa até 24 candidatos recuperados lexicalmente para o reranking semântico. Isso mantém a operação leve e sem Vectorize, mas ainda não é recuperação vetorial global sobre cada registro.

## Limitações importantes

- MKQA e Natural Questions são benchmarks de QA, não uma enciclopédia completa nem uma fonte universal da verdade.
- O importador do Natural Questions extrai respostas curtas/longas dos índices de tokens quando presentes. Registros sem resposta extraível são ignorados.
- A busca QA usa estratégia híbrida: recuperação lexical com fallback OR, normalização de acentos e reordenação semântica por embeddings multilíngues BGE-M3 (Workers AI). O embedding é gerado para a pergunta e para um conjunto pequeno de candidatos; não há índice vetorial persistente nem dependência do Vectorize. Se Workers AI atingir a franquia diária, o Alfred retorna ao ranking lexical. A busca melhora paráfrases entre os candidatos encontrados, mas não substitui um índice vetorial para recuperar documentos sem qualquer termo em comum.
- Não publique dumps integrais nem remova atribuições. Respeite a licença CC BY-SA, preserve atribuição e compartilhe adaptações sob os termos aplicáveis.
- A ingestão não treina os pesos do modelo: ela disponibiliza exemplos recuperáveis para consulta e avaliação.

## Fontes de finanças e gestão

O catálogo corpus-catalog.json acrescenta fontes de educação financeira, séries macroeconômicas brasileiras, dados internacionais, metadados acadêmicos e livros didáticos abertos. O Alfred deve obter conteúdo por APIs oficiais e conjuntos com licença clara; para obras protegidas ou licenças NC/ND incompatíveis com o uso pretendido, manter metadados e links, não uma cópia integral.

Para decisões financeiras atuais, priorize as fontes oficiais que detêm a série: BCB para séries monetárias e financeiras; IBGE para estatísticas oficiais; CVM para dados do mercado de capitais; IPEA para séries e pesquisas; World Bank, IMF e OECD para comparações internacionais. FRED pode agregar séries de terceiros, portanto a licença e as condições devem ser verificadas por série.

O acervo aberto não substitui a fonte primária nem garante que a obra possa ser incorporada ao repositório. Atribuição, edição, idioma, jurisdição, licença, data e proveniência devem acompanhar cada item.
