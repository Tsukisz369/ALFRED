(() => {
  "use strict";
  try { if (localStorage.getItem("alfred-clippy-enabled") !== "true") return; } catch { return; }
  const host=document.createElement("aside");host.id="alfred-clippy-hint";
  host.setAttribute("role","status");host.setAttribute("aria-live","polite");
  host.style.cssText="position:fixed;z-index:80;right:14px;bottom:88px;max-width:min(340px,calc(100vw - 28px));padding:12px 14px;background:#171320;border:1px solid #57417c;border-radius:12px;color:#eee;box-shadow:0 12px 35px #0008;font:12px/1.5 system-ui,sans-serif";
  const message=document.createElement("span"),close=document.createElement("button");
  close.type="button";close.textContent="Dispensar";close.style.cssText="display:block;margin-top:8px;padding:4px 8px;border:1px solid #57417c;border-radius:7px;background:transparent;color:#c4b5fd";
  close.onclick=()=>host.remove();host.append(message,close);
  const path=location.pathname;
  function update(){
    let text="";
    if(path.includes("/configuracoes/desenvolvedor"))text="Dica Clippy: o painel de auto-atualização distingue credencial configurada de conexão realmente validada. Confira os checks antes de publicar.";
    else if(path.includes("/codex"))text="Dica Clippy: use Ctrl+K para localizar arquivos, @caminho para incluir vários arquivos e revise o Diff antes de criar ou atualizar uma PR.";
    else {const input=document.getElementById("input-chat"),value=input?.value||"";if(/\b(erro|falha|bug|exception|stack trace)\b/i.test(value))text="Dica Clippy: se o problema estiver em uma tela, compartilhe a captura; se for código, mencione o caminho do arquivo com @arquivo.";else if(input&&value.length>700)text="Dica Clippy: sua solicitação está extensa. Estruture os requisitos em etapas para facilitar a verificação de completude.";else text="Dica Clippy: você pode falar com Alfred pela chamada de voz contínua, compartilhar a tela ou selecionar um perfil cognitivo.";
    }
    if(text){message.textContent=text;if(!host.isConnected)document.body.append(host);}else host.remove();
  }
  update();
  document.getElementById("input-chat")?.addEventListener("input",update);
})();
