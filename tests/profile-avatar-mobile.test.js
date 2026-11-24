import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const profile = await readFile(new URL("../functions/api/profile.js", import.meta.url), "utf8");
const register = await readFile(new URL("../functions/api/auth/register.js", import.meta.url), "utf8");
const sw = await readFile(new URL("../public/service-worker.js", import.meta.url), "utf8");

test("cadastro permite selecionar, visualizar e confirmar foto antes de criar conta", () => {
  assert.match(html, /id="grupo-foto-cadastro" hidden/);
  assert.match(html, /id="foto-cadastro-input" type="file" accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(html, /id="foto-cadastro-preview"/);
  assert.match(html, /id="foto-cadastro-confirmar"/);
  assert.match(html, /if \(fotoCadastroSelecionada && !fotoCadastroConfirmada\)/);
  assert.match(html, /if \(fotoCadastroConfirmada\) payload\.avatar_data = fotoCadastroData/);
});

test("foto pode ser substituída ou removida depois do login e aparece nas mensagens", () => {
  assert.match(html, /id="foto-perfil-input"/);
  assert.match(html, /id="foto-perfil-confirmar"/);
  assert.match(html, /id="foto-perfil-remover"/);
  assert.match(html, /avatar_data: removerFotoPerfil/);
  assert.match(html, /atualizarAvataresUsuario\(\)/);
  assert.match(html, /alt="Foto de perfil"/);
});

test("imagem é recortada e compactada antes do envio", () => {
  assert.match(html, /canvas\.width = 256; canvas\.height = 256/);
  assert.match(html, /canvas\.toDataURL\("image\/jpeg", 0\.76\)/);
  assert.match(html, /data\.length > 160000/);
});

test("backend persiste foto individualmente no perfil e valida tipo e tamanho", () => {
  assert.ok(profile.includes("avatar_data"), "o perfil continua incluindo o avatar");
  assert.match(profile, /SELECT avatar_data FROM user_profiles WHERE user_id = \?/);
  assert.match(profile, /avatar_data=excluded\.avatar_data/);
  assert.ok(profile.includes("data:image\\/"));
  assert.match(profile, /avatar_data, onboarding_completed/);
  assert.match(register, /INSERT INTO user_profiles \(user_id, avatar_data, updated_at\)/);
  assert.ok(register.includes("data:image\\/"));
});

test("ações de login e cadastro têm dimensões equivalentes", () => {
  assert.match(html, /auth-acoes \.btn-entrar\{width:100%;min-width:0;min-height:42px;height:42px/);
  assert.match(html, /auth-botao-secundario/);
});

test("drawer mobile não aplica desfoque sobre o conteúdo e renova cache PWA", () => {
  assert.match(html, /\.barra-lateral,\.barra-lateral\.aberta-mobile\{[^}]*backdrop-filter:none!important/s);
  assert.match(html, /\.sidebar-backdrop\{backdrop-filter:none!important/s);
  assert.match(html, /width:min\(88vw,340px\)!important/);
  assert.match(sw, /alfred-shell-v13/);
  assert.match(sw, /design-system\\.css\\?v=8/);
});
