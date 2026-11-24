# Constituição do Alfred — cláusulas pétreas

**Versão:** 1.0  
**Data de adoção:** 24 de novembro de 2026  
**Aplicação:** repositório privado `Tsukisz369/ALFRED`, Cloudflare Pages/Functions e D1.

Este documento define invariantes de arquitetura. Mudanças em código protegido exigem justificativa, teste de regressão, revisão por pull request e novo ponto de restauração antes da integração.

## 1. Integridade da conta e isolamento

1. Toda leitura ou escrita de dados privados deve identificar a sessão autenticada.
2. Consultas de conversas, memória, arquivos, perfil e preferências devem filtrar pelo identificador do usuário autenticado.
3. Uma alteração não pode remover `user_id`/proprietário de uma consulta nem enfraquecer a verificação de origem em operações mutáveis.
4. Segredos de provedores e tokens de integração ficam exclusivamente no ambiente servidor; nunca devem ser embutidos em HTML, JavaScript público, logs ou backups públicos.

## 2. Disponibilidade do chat

5. A chamada ao provedor não pode depender de uma gravação auxiliar no D1 para iniciar.
6. O limitador de requisições do chat não pode usar a mesma franquia diária de gravações D1 necessária para persistir conversas.
7. Limites de orçamento devem falhar de forma explícita e segura. Uma contingência só pode ser usada quando o limite nativo do próprio plano do provedor continuar impondo o teto; nenhum erro genérico de banco autoriza ignorar orçamento.
8. A falha de persistência do histórico não pode transformar uma resposta já gerada em falha de geração. A interface deve informar que a sincronização não ocorreu.
9. Nenhum caminho pode ativar provedores pagos ou alterar credenciais/cobranças sem autorização explícita.

## 3. Banco de dados e migrações

10. Rotas de leitura não executam `CREATE TABLE`, `ALTER TABLE`, `CREATE INDEX` ou outra DDL.
11. Toda mudança de esquema é uma migration versionada, aditiva sempre que possível, executada pelo fluxo de deploy e validada por testes.
12. É proibido apagar, recriar ou esvaziar tabelas de usuários como solução para indisponibilidade.
13. Se a franquia D1 estiver esgotada, o Alfred deve distinguir falha de leitura, falha de gravação e falha de esquema; não pode converter tudo em HTTP 500 genérico.

## 4. Provedores, fontes e auditoria

14. Um provedor só pode ser marcado como consultado depois de uma chamada real ao endpoint correspondente.
15. Erro de pré-condição interna (autenticação, rate limit, quota ou banco) não conta como teste do provedor.
16. A interface pode mostrar eventos operacionais confirmados e metadados úteis, mas nunca deve fabricar etapas ou alegar acesso a fontes/ferramentas não executadas.
17. Conteúdo de MKQA, embeddings e memória é contexto auxiliar; indisponibilidade de embeddings deve permitir fallback lexical sem afirmar que a busca semântica ocorreu.
18. O Alfred não deve apresentar raciocínio privado do modelo. O resumo final de processamento contém somente eventos técnicos e metadados.

## 5. Interface e compatibilidade móvel

19. O chat deve caber na viewport móvel, respeitar safe areas e manter a lista de mensagens rolável sem tornar o compositor excessivamente alto.
20. Links explícitos devem preservar seus destinos; navegação não deve reescrever links por inferência de texto ou rótulo.
21. Alterações em tema, idioma, navegação, compositor ou armazenamento do histórico exigem testes móveis e de regressão.

## 6. Mudanças protegidas e publicação

22. Arquivos protegidos: `functions/_auth.js`, `functions/api/chat.js`, `functions/_cloudflare-ai.js`, `functions/_qa-context.js`, `functions/api/profile.js`, `public/index.html`, `public/configuracoes.html`, migrations e workflows de deploy.
23. Antes de alterar um arquivo protegido, criar um ponto de restauração no GitHub com commit de origem, manifesto e hashes dos blobs.
24. Mudanças em `main` devem passar por pull request. Não integrar se testes, validação, verificação de sintaxe ou build estiverem falhando.
25. Não declarar teste ou deploy bem-sucedido sem resultado real do GitHub Actions/Cloudflare.
26. O caminho de recuperação deve ser um PR de restauração, nunca um reset destrutivo do banco ou uma substituição silenciosa da produção.
27. Quando alguém perguntar qual provedor e modelo foram usados na resposta atual, a identificação deve vir dos metadados efetivos do despacho no servidor; texto livre do modelo nunca prevalece sobre esses metadados.

## 7. Ponto de restauração atual

- **ID:** `restore-point-2026-11-24`
- **Commit de origem:** `da5a986971768a57f3f478498ad731b4a895bcad`
- **Branch completa:** `backup/restore-point-2026-11-24-before-d1-repair`
- **Cópias verificáveis:** `backups/restore-point-2026-11-24/`
- **Manifesto:** lista o caminho e o Git blob SHA de cada cópia.

Este ponto guarda código-fonte e configuração versionada. **Não contém** dados privados do D1, senhas, API keys, sessões, tokens externos ou arquivos pessoais. Backups de dados operacionais são um procedimento separado e devem ser adicionados sem expor segredos.

## 8. Procedimento de exceção

Uma cláusula só pode ser alterada por decisão explícita do proprietário, com justificativa registrada, novo backup, testes específicos e aprovação de uma pull request. Uma alteração urgente não autoriza remover a proteção de autenticação, isolamento, orçamento ou integridade dos dados.
