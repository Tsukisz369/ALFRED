# Base de conhecimento offline do Alfred

A base editorial fica em `functions/_knowledge-base.js` e é distribuída junto ao código. Ela é consultada automaticamente nas conversas normais e no endpoint de contingência, sem depender de Gemini, Groq, MiniMax, OpenRouter ou Cohere.

## Conteúdo

Inclui 81 artigos editoriais sobre conversação e intenção, didática, escrita, empatia, criatividade, história e historiografia, filosofia, literatura, estatística, biologia, química, física, geografia, economia, idiomas, planejamento, alfabetização digital e midiática, saúde, relações humanas, matemática, programação, arquitetura web, segurança defensiva, direito, política, clima, design e ética.

Inclui módulos sobre finanças pessoais, matemática financeira, renda fixa, teoria de carteiras, avaliação de ativos e empresas, contabilidade, tesouraria, precificação, orçamento, governança, macroeconomia, escolas do pensamento econômico, historiografia, sociologia, filosofia e licenciamento de acervos. Os textos são material editorial original e não substituem dados atuais, assessoria autorizada ou profissionais habilitados.

## Como a recuperação funciona

A função `searchKnowledge` normaliza acentos e pontua termos presentes em títulos, tags, categorias e corpo dos artigos. A API `/api/knowledge?q=...` combina resultados locais com contribuições coletivas verificadas no D1. O chat injeta apenas os trechos relevantes no contexto do modelo. Se os provedores externos falharem, `/api/fallback` consulta a base e tenta o modelo de contingência Cloudflare Workers AI (`@cf/zai-org/glm-4.7-flash`) para conversas abertas. A rota também responde localmente a saudações, agradecimentos, despedidas e perguntas comuns sobre a identidade do Alfred. Se o modelo de contingência estiver indisponível, pode devolver diretamente o melhor artigo quando a correspondência for suficientemente forte.

## Limites

- Offline significa sem depender de provedores externos de IA; o acesso ao Alfred ainda exige que o site e a API estejam acessíveis.
- A biblioteca é uma referência geral editorial, não uma enciclopédia completa nem uma fonte primária.
- Fatos atuais, legislação vigente, preços, notícias, versões de software e estatísticas precisam de verificação atual.
- Conteúdo de usuários continua separado e isolado por conta. Conversas, perfil e memórias pessoais não são publicados na base compartilhada.
- Feedback e contribuições pendentes não viram conhecimento coletivo automaticamente. Contribuições externas exigem revisão e fonte antes de serem consideradas verificadas.

## Como ampliar

Adicione artigos ao array `KNOWLEDGE_BASE` com identificador estável, categoria, título, tags e conteúdo autossuficiente. Prefira explicações conceituais duráveis, exemplos, limites e distinções importantes. Para fatos específicos, inclua fontes verificáveis e data de revisão. Depois, acrescente testes para consultas representativas e casos de ambiguidade.
