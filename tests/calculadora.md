# Testes de regressão — calculadora matemática

| Recurso | Entrada | Resultado esperado |
|---|---|---|
| Aritmética | `(2+3)*4` | 20 |
| Raiz | `sqrt(3^2+4^2)` | 5 |
| Trigonometria | `sin(pi/6)` | 0.5 |
| Complexos | `sqrt(-4)` | 2i |
| Frações | `1/3+1/7` | 10/21 (ou decimal equivalente) |
| Unidade | `100 km/h to m/s` | aproximadamente 27.7777778 m/s |
| Matriz | `det([[1,2],[3,4]])` | -2 |
| Produto de matrizes | `[[1,2],[3,4]]*[[5,6],[7,8]]` | [[19,22],[43,50]] |
| Simplificação | `2*x+3*x-4+7` | 5*x+3 |
| Derivada | `x^3-2*x^2+x` em x=2 | 5 |
| Integral | `x^3` de 0 a 2 | 4 |
| Equação | `x^2-5*x+6=0` | raízes aproximadas 2 e 3 |
| Estatística | 4, 7, 9, 10, 10, 12 | média 8.6666667; mediana 9.5 |

## Testes de segurança e limites

- Expressões com atribuição, acesso a propriedades, blocos de código, objetos ou funções arbitrárias devem ser rejeitadas.
- Entradas maiores que 500 caracteres devem ser rejeitadas na expressão principal.
- Integrais e raízes são aproximações numéricas; o texto da interface deve manter essa informação.
- A calculadora não deve afirmar que encontrou raízes complexas ou raízes tangenciais que o método de bisseção não detecta.
- Se a biblioteca Math.js não carregar, mostrar erro sem apresentar um resultado inventado.

## Testes da integração com o chat

- "Quanto é 2+2?" deve receber resultado local determinístico 4 no contexto do modelo.
- "Resolva a equação x^2-5*x+6=0" deve receber raízes reais aproximadas 2 e 3.
- "Calcule a derivada de x^3 em x=2" deve receber derivada 3*x^2 e valor 12.
- Um problema verbal não convertido em expressão deve ser identificado como não resolvido pela ferramenta, sem que o modelo invente um resultado validado.
