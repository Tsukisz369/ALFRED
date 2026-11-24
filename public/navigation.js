(function () {
  "use strict";
  function fallbackPath() {
    const path = location.pathname;
    if (path === "/configuracoes.html") return "/";
    if (path.startsWith("/configuracoes/")) return "/configuracoes.html";
    if (["/dados.html", "/privacidade.html", "/privacidade", "/termos.html", "/termos", "/plugins.html", "/biblioteca.html"].includes(path)) return "/configuracoes.html";
    return "/";
  }
  function hasInternalPreviousPage() {
    if (!document.referrer || history.length < 2) return false;
    try {
      const previous = new URL(document.referrer);
      return previous.origin === location.origin && previous.pathname !== location.pathname;
    } catch { return false; }
  }
  // Links seguem seus href explícitos. Apenas botões marcados usam history.back().
  document.addEventListener("click", event => {
    const control = event.target.closest?.("button[data-history-back]");
    if (!control || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (hasInternalPreviousPage()) { history.back(); return; }
    location.assign(fallbackPath());
  });
})();