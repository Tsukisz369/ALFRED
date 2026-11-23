import test from "node:test";
import assert from "node:assert/strict";
import { allowedBaseUrl, isAllowedEntityService } from "../functions/api/home.js";

test("Home Assistant aceita somente host HTTPS explicitamente autorizado",()=>{
  const env={ALFRED_HOME_ALLOWED_HOSTS:"casa.example.com, ha.example.net"};
  assert.equal(allowedBaseUrl("https://casa.example.com",env),"https://casa.example.com");
  assert.equal(allowedBaseUrl("https://ha.example.net/",env),"https://ha.example.net");
  assert.equal(allowedBaseUrl("http://casa.example.com",env),null);
  assert.equal(allowedBaseUrl("https://outro.example.com",env),null);
  assert.equal(allowedBaseUrl("https://casa.example.com:8443",env),null);
  assert.equal(allowedBaseUrl("https://casa.example.com/api",env),null);
  assert.equal(allowedBaseUrl("https://usuario:senha@casa.example.com",env),null);
});

test("serviços Home Assistant são allowlisted e limitados ao domínio da entidade",()=>{
  assert.equal(isAllowedEntityService("media_player.media_play_pause","media_player.tv_sala"),true);
  assert.equal(isAllowedEntityService("media_player.volume_set","media_player.chromecast"),true);
  assert.equal(isAllowedEntityService("remote.turn_on","remote.tv"),true);
  assert.equal(isAllowedEntityService("light.turn_on","media_player.tv"),false);
  assert.equal(isAllowedEntityService("shell_command.run","shell_command.anything"),false);
  assert.equal(isAllowedEntityService("media_player.turn_off","media_player.tv;curl"),false);
});
