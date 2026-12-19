import { watchPublicSiteConfig } from "./site_config.js";

const THEME_COLORS = {
  lime: "#d3f36b",
  ocean: "#8fe0ce",
  sky: "#a9d8ff",
  coral: "#ffbb9b",
  violet: "#d6b8ff"
};

watchPublicSiteConfig(config => {
  const { brandName, themeColor } = config.home;
  const resolvedTheme = Object.prototype.hasOwnProperty.call(THEME_COLORS, themeColor) ? themeColor : "lime";
  document.documentElement.dataset.brandTheme = resolvedTheme;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.content = THEME_COLORS[resolvedTheme];
  const appTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appTitleMeta) appTitleMeta.content = brandName;
  document.title = document.title.replace(/Ghuman Sport/g, brandName);

  document.querySelectorAll("[data-site-copy]").forEach(element => {
    const [page, field] = element.dataset.siteCopy.split(".");
    const value = config.pages && config.pages[page] && config.pages[page][field];
    if (typeof value !== "string") return;
    if (element.matches(".auth-visual h1")) {
      const lines = value.split("\n");
      const lastLine = lines.pop();
      const nodes = [];
      lines.forEach(line => nodes.push(document.createTextNode(line), document.createElement("br")));
      const highlightedWord = lastLine.match(/\S+\s*$/);
      if (highlightedWord) {
        const prefix = lastLine.slice(0, highlightedWord.index);
        if (prefix) nodes.push(document.createTextNode(prefix));
        const accent = document.createElement("span");
        accent.textContent = highlightedWord[0];
        nodes.push(accent);
      } else {
        nodes.push(document.createTextNode(lastLine));
      }
      element.replaceChildren(...nodes);
    } else {
      element.textContent = value;
    }
    element.classList.toggle("site-copy-lines", value.includes("\n"));
  });
  document.querySelectorAll("[data-site-brand]").forEach(element => {
    element.textContent = brandName;
  });

  document.querySelectorAll(".brand").forEach(brand => {
    brand.setAttribute("aria-label", `${brandName} home`);
    const nameElement = brand.querySelector(".brand-name");
    if (nameElement) {
      nameElement.textContent = brandName;
    } else {
      [...brand.childNodes].forEach(node => {
        if (node.nodeType === Node.TEXT_NODE && node.textContent.includes("Ghuman Sport")) {
          node.textContent = ` ${brandName}`;
        }
      });
    }
    const mark = brand.querySelector(".brand-mark");
    if (mark) mark.textContent = brandName.trim().charAt(0).toUpperCase();
  });
}, error => {
  console.error("The public website catalog could not be loaded:", error);
});
