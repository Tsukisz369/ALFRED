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
- 10.000 perguntas alinhadas em 26 idiomas, incluindo português; aproximadamente 260.000 pares pergunta/resposta.
- Licença declarada no script oficial: CC BY-SA 3.0.
- O dataset é derivado de perguntas do Natural Questions, mas as respostas foram coletadas independentemente e traduzidas.

Download oficial:

```bash
curl -L https://github.com/apple/ml-mkqa/raw/main/dataset/mkqa.jsonl.gz -o mkqa.jsonl.gz
node scripts/import-qa-datasets.mjs mkqa.jsonl.gz mkqa tmp/qa-sql pt
```

### Natural Questions

- Fonte: https://github.com/google-research-datasets/natural-questions
- Documentação e download: https://ai.google.com/research/NaturalQuestions/download
- Aproximadamente 307 mil exemplos de treino, 8 mil de desenvolvimento e 8 mil de teste.
- O pacote completo original tem cerca de 42 GB; a versão simplificada de treino tem cerca de 4 GB.
- Licença dos dados indicada pela documentação do dataset: CC BY-SA 3.0. A licença do código/utilitários do repositório é separada.

O Google disponibiliza os arquivos em Google Cloud Storage. Instale e configure `gsutil`, baixe o conjunto desejado conforme a documentação oficial e execute o importador sobre cada arquivo JSONL/JSONL.GZ:

```bash
gsutil -m cp -R gs://natural_questions/v1.0 ./natural_questions
node scripts/import-qa-datasets.mjs ./natural_questions/ARQUIVO_TREINO.jsonl.gz natural-questions tmp/qa-sql en
```

Substitua o nome ilustrativo pelo arquivo real que foi baixado. O importador lê em streaming e não carrega todo o dataset na memória.


### Importação seletiva por idioma

O importador aceita um quarto argumento opcional: `pt`, `en` ou `all`. O padrão é `all`. Para a interface em português, prefira importar primeiro somente `pt` do MKQA: isso reduz bastante o volume inicial e evita carregar perguntas em idiomas que não serão consultados. Natural Questions é originalmente em inglês; use `en`.

No Windows PowerShell, depois de baixar o arquivo e gerar os lotes:

```powershell
Get-ChildItem .\tmp\qa-sql\part-*.sql | ForEach-Object {
  npx wrangler d1 execute alfred-db --remote --file=$_.FullName
}
```

Aguarde cada lote terminar com sucesso. Se um lote falhar, não continue como se a base estivesse completa; corrija a falha e execute novamente o arquivo. A operação usa `INSERT OR IGNORE`, então repetir um lote já aplicado não duplica os registros.

## Importação para D1

O importador transforma cada exemplo em arquivos SQL com lotes de 200 linhas. A tabela é criada pela migração `0005_qa_datasets.sql` e também sob demanda pela rota de consulta.

```bash
npx wrangler d1 migrations apply alfred-db --remote
npx wrangler d1 execute alfred-db --remote --file=tmp/qa-sql/part-00001.sql
```

Execute uma vez para cada arquivo `part-*.sql` gerado. A operação é idempotente (`INSERT OR IGNORE`) e usa IDs derivados de hash para evitar duplicações. Para importações grandes, use lotes menores e confira o uso/limites do D1 antes de importar tudo.

A consulta autenticada é `GET /api/qa?q=pergunta&lang=pt`. Idioma padrão: português. A resposta inclui licença e URL de origem para atribuição.

## Limitações importantes

- MKQA e Natural Questions são benchmarks de QA, não uma enciclopédia completa nem uma fonte universal da verdade.
- O importador do Natural Questions extrai respostas curtas/longas dos índices de tokens quando presentes. Registros sem resposta extraível são ignorados.
- O índice atual é lexical por termos, não embeddings vetoriais. É adequado para protótipo e busca textual; RAG semântico de escala exige embeddings e um índice vetorial.
- Não publique dumps integrais nem remova atribuições. Respeite a licença CC BY-SA, preserve atribuição e compartilhe adaptações sob os termos aplicáveis.
- A ingestão não treina os pesos do modelo: ela disponibiliza exemplos recuperáveis para consulta e avaliação.


## Fontes de finanças e gestão

O catálogo corpus-catalog.json acrescenta fontes de educação financeira, séries macroeconômicas brasileiras, dados internacionais, metadados acadêmicos e livros didáticos abertos. O Alfred deve obter conteúdo por APIs oficiais e conjuntos com licença clara; para obras protegidas ou licenças NC/ND incompatíveis com o uso pretendido, manter metadados e links, não uma cópia integral.

Para decisões financeiras atuais, priorize as fontes oficiais que detêm a série: BCB para séries monetárias e financeiras; IBGE para estatísticas oficiais; CVM para dados do mercado de capitais; IPEA para séries e pesquisas; World Bank, IMF e OECD para comparações internacionais. FRED pode agregar séries de terceiros, portanto a licença e as condições devem ser verificadas por série.

O acervo aberto não substitui a fonte primária nem garante que a obra possa ser incorporada ao repositório. Atribuição, edição, idioma, jurisdição, licença, data e proveniência devem acompanhar cada item.
