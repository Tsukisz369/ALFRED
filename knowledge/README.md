# Base de conhecimento offline do Alfred

A base editorial fica em `functions/_knowledge-base.js` e é distribuída junto ao código. Ela é consultada automaticamente nas conversas normais e no endpoint de contingência, sem depender de Gemini, Groq, MiniMax, OpenRouter ou Cohere.

## Conteúdo

Inclui artigos introdutórios e de referência sobre conversação, raciocínio crítico, método científico, história e historiografia, história do Brasil, África e diáspora, filosofia, economia, matemática, programação, arquitetura web, segurança defensiva, modelos de IA, escrita, direito brasileiro, alfabetização em saúde, aprendizagem, geografia, política, clima, design de interface, dados, resolução de problemas e ética.

## Como a recuperação funciona

A função `searchKnowledge` normaliza acentos e pontua termos presentes em títulos, tags, categorias e corpo dos artigos. A API `/api/knowledge?q=...` combina resultados locais com contribuições coletivas verificadas no D1. O chat injeta apenas os trechos relevantes no contexto do modelo. Se os provedores externos falharem, `/api/fallback` também consulta a base; se o modelo de contingência estiver indisponível, pode devolver diretamente o melhor artigo quando a correspondência for suficientemente forte.

## Limites

- Offline significa sem depender de provedores externos de IA; o acesso ao Alfred ainda exige que o site e a API estejam acessíveis.
- A biblioteca é uma referência geral editorial, não uma enciclopédia completa nem uma fonte primária.
- Fatos atuais, legislação vigente, preços, notícias, versões de software e estatísticas precisam de verificação atual.
- Conteúdo de usuários continua separado e isolado por conta. Conversas, perfil e memórias pessoais não são publicados na base compartilhada.
- Feedback e contribuições pendentes não viram conhecimento coletivo automaticamente. Contribuições externas exigem revisão e fonte antes de serem consideradas verificadas.

## Como ampliar

Adicione artigos ao array `KNOWLEDGE_BASE` com identificador estável, categoria, título, tags e conteúdo autossuficiente. Prefira explicações conceituais duráveis, exemplos, limites e distinções importantes. Para fatos específicos, inclua fontes verificáveis e data de revisão. Depois, acrescente testes para consultas representativas e casos de ambiguidade.
