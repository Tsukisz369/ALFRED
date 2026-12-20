(() => {
  "use strict";
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const root = document.documentElement;
  root.dataset.platform = isIOS ? "ios" : isAndroid ? "android" : "desktop";
  root.classList.add("alfred-platform-design");
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport && !/viewport-fit=cover/.test(viewport.content)) {
    viewport.content = viewport.content + ", viewport-fit=cover";
  }
})();
