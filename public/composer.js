/* Alfred composer: espelho CSS Grid para crescimento intrínseco e previsível. */
(function (root) {
  "use strict";

  function sync(textarea, mirror) {
    if (!textarea || !mirror) return;
    mirror.dataset.replicatedValue = String(textarea.value || "");
  }

  function toggle(composer, button, textarea) {
    if (!composer || !button || !textarea) return false;
    const maximized = composer.classList.toggle("composer-maximizado");
    button.setAttribute("aria-pressed", String(maximized));
    button.setAttribute("aria-label", maximized ? "Restaurar área de escrita" : "Maximizar área de escrita");
    button.title = maximized ? "Restaurar área de escrita" : "Maximizar área de escrita";
    button.textContent = maximized ? "⤡" : "⤢";
    const mirror = composer.querySelector("#composer-textarea-wrap");
    sync(textarea, mirror);
    if (maximized) textarea.focus();
    return maximized;
  }

  root.AlfredComposer = Object.freeze({ sync, toggle });
})(window);
