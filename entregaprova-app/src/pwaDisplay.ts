export function syncPwaDisplayMode() {
  const standalone = window.matchMedia("(display-mode: standalone)");
  const update = () => {
    // O Safari também informa se o site foi aberto a partir da tela inicial.
    const appleStandalone = "standalone" in navigator && navigator.standalone === true;
    document.documentElement.classList.toggle("pwa-standalone", standalone.matches || appleStandalone);
  };
  update();
  standalone.addEventListener?.("change", update);
}
