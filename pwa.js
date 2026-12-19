const installButton = document.querySelector("[data-pwa-install]");
const isStandalone = window.matchMedia("(display-mode: standalone)").matches
  || window.navigator.standalone === true;
let deferredInstallPrompt = null;
let installDialog;

function showInstallHelp() {
  if (!installDialog) {
    installDialog = document.createElement("dialog");
    installDialog.className = "pwa-install-dialog";
    installDialog.setAttribute("aria-labelledby", "pwa-install-title");

    const panel = document.createElement("div");
    panel.className = "pwa-install-panel";
    const heading = document.createElement("h2");
    heading.id = "pwa-install-title";
    heading.textContent = "Install Ghuman Sport";
    const instructions = document.createElement("p");
    const closeButton = document.createElement("button");
    closeButton.className = "pwa-install-close";
    closeButton.type = "button";
    closeButton.textContent = "Got it";
    closeButton.addEventListener("click", () => installDialog.close());
    panel.append(heading, instructions, closeButton);
    installDialog.append(panel);
    installDialog.addEventListener("click", event => {
      if (event.target === installDialog) installDialog.close();
    });
    document.body.append(installDialog);
  }

  const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const instructions = installDialog.querySelector("p");
  if (isAppleMobile) {
    instructions.textContent = "In Safari, tap Share, then choose Add to Home Screen.";
  } else if (/Android/i.test(navigator.userAgent)) {
    instructions.textContent = "In Chrome, open the ⋮ menu and choose Install app or Add to Home screen.";
  } else {
    instructions.textContent = "Use the install icon in your browser’s address bar, or open the browser menu and choose Install Ghuman Sport.";
  }
  if (!installDialog.open) installDialog.showModal();
}

if (installButton) {
  installButton.hidden = isStandalone;
  installButton.addEventListener("click", async () => {
    if (!deferredInstallPrompt) {
      showInstallHelp();
      return;
    }

    const installPrompt = deferredInstallPrompt;
    deferredInstallPrompt = null;
    installButton.disabled = true;
    try {
      await installPrompt.prompt();
      const result = await installPrompt.userChoice;
      if (result.outcome === "accepted") installButton.hidden = true;
    } catch (error) {
      console.error("Ghuman Sport could not open the browser install prompt:", error);
      showInstallHelp();
    } finally {
      installButton.disabled = false;
    }
  });
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (installButton && !isStandalone) installButton.hidden = false;
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  if (installButton) installButton.hidden = true;
});

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(error => {
      console.error("Ghuman Sport could not register its offline app shell:", error);
    });
  });
}
