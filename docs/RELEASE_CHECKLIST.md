# Atlas AI — checklist de release

## Updater nativo Tauri v2

O updater verifica os metadados publicados em GitHub Releases e só instala artefatos cuja assinatura corresponda à chave pública embutida no aplicativo.

### Provisionamento único (fora do repositório)
1. Em uma máquina confiável, execute `npm run tauri signer generate -- -w <caminho-seguro>/atlas-updater.key`.
2. Guarde a chave privada e sua senha em um gerenciador de segredos. Nunca a envie por issue, chat, commit, arquivo de configuração ou artifact.
3. Cadastre a chave privada como GitHub Actions Secret `TAURI_SIGNING_PRIVATE_KEY`.
4. Cadastre a senha (se definida) como GitHub Actions Secret `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
5. Cadastre a chave pública correspondente como GitHub Actions Repository Variable `TAURI_SIGNING_PUBLIC_KEY`. A chave pública não é secreta, mas precisa corresponder exatamente à privada.
6. Restrinja quem pode alterar secrets, variables e workflows de release.

### Publicação
- O workflow `.github/workflows/release-windows.yml` exige os três valores, injeta a chave pública em `tauri.conf.json` somente no runner efêmero e ativa `bundle.createUpdaterArtifacts`.
- A chave privada só é entregue ao processo de build por variável de ambiente do runner. Não é gravada no repositório.
- O Tauri gera artefatos assinados e metadados de atualização para o GitHub Release.
- Publique uma tag sem sobrescrever releases já distribuídos. Não perca nem rotacione a chave privada sem planejar uma migração de chave.

### Verificações antes de publicar
- [ ] `TAURI_SIGNING_PRIVATE_KEY` existe nos GitHub Secrets.
- [ ] `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` foi definida quando aplicável.
- [ ] `TAURI_SIGNING_PUBLIC_KEY` corresponde ao par privado.
- [ ] O workflow termina com sucesso e anexa os bundles e assinaturas.
- [ ] Validar atualização de uma versão anterior instalada em Windows limpo.
- [ ] Validar assinatura, checksum, instalação, atualização e rollback operacional.

Sem as chaves provisionadas, o workflow falha deliberadamente antes de publicar. Nenhuma chave é gerada ou armazenada neste repositório.

## Acesso ao endpoint de atualização

O endpoint GitHub Releases configurado exige que o cliente consiga ler o release sem autenticação. Enquanto o repositório permanecer privado, instalações distribuídas fora da conta mantenedora não conseguirão consultar nem baixar atualizações. Antes da distribuição pública, torne o repositório público após revisão do histórico/branches ou migre o endpoint para um host público HTTPS que sirva o manifesto e os artefatos assinados. Não embuta um token GitHub no aplicativo.
