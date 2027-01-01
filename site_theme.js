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

// --- Advanced theme extras: dark mode toggle + scroll reveal ---
(function initThemeExtras() {
  const root = document.documentElement;
  const saved = localStorage.getItem("ghuman-mode");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.mode = saved || (prefersDark ? "dark" : "light");

  const actions = document.querySelector(".header-actions") || document.querySelector("header") || document.body;
  if (actions && !document.querySelector(".theme-toggle")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme-toggle";
    const sync = () => { btn.textContent = root.dataset.mode === "dark" ? "☀ Light" : "🌙 Dark"; };
    sync();
    btn.addEventListener("click", () => {
      root.dataset.mode = root.dataset.mode === "dark" ? "light" : "dark";
      localStorage.setItem("ghuman-mode", root.dataset.mode);
      sync();
    });
    actions.appendChild(btn);
  }

  const targets = document.querySelectorAll(
    ".court-card, .step, .section-heading, .how-intro, .hero-content"
  );
  targets.forEach(el => el.classList.add("reveal"));
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { threshold: 0.12 });
  targets.forEach(el => io.observe(el));

  // Court cards load from the server later; reveal those too.
  const grid = document.getElementById("court-grid");
  if (grid) {
    new MutationObserver(() => {
      grid.querySelectorAll(".court-card:not(.reveal)").forEach(el => {
        el.classList.add("reveal"); io.observe(el);
      });
    }).observe(grid, { childList: true });
  }
})();

// Sports marquee strip under the hero (home page only).
(function addMarquee() {
  const hero = document.querySelector('.hero');
  if (!hero || document.querySelector('.marquee-strip')) return;
  const strip = document.createElement('div');
  strip.className = 'marquee-strip';
  const words = 'BOOK YOUR COURT ✦ PLAY MORE ✦ GHUMAN SPORT ✦ YOUR GAME YOUR CITY ✦ ';
  strip.innerHTML = '<div>' + words.repeat(4) + '</div>';
  hero.after(strip);
})();

// Keep toggle alive: login rebuilds header-actions and wipes it.
(function keepToggle() {
  const ensure = () => {
    if (document.querySelector('.theme-toggle:not(.drawer-toggle)')) return;
    const root = document.documentElement;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-toggle';
    const sync = () => { btn.textContent = root.dataset.mode === 'dark' ? '☀ Light' : '🌙 Dark'; };
    sync();
    btn.addEventListener('click', () => {
      root.dataset.mode = root.dataset.mode === 'dark' ? 'light' : 'dark';
      localStorage.setItem('ghuman-mode', root.dataset.mode);
      sync();
    });
    const host = document.querySelector('.header-actions') || document.querySelector('header') || document.body;
    host.appendChild(btn);
  };
  ensure();
  new MutationObserver(ensure).observe(document.body, { childList: true, subtree: true });
})();

// Mobile hamburger + right slide drawer on every page.
(function addDrawer() {
  if (document.querySelector('.hamburger')) return;
  const header = document.querySelector('header') || document.querySelector('.site-header, .dashboard-header, .admin-header');
  const burger = document.createElement('button');
  burger.type = 'button'; burger.className = 'hamburger'; burger.textContent = '☰';
  burger.setAttribute('aria-label', 'Open menu');
  const backdrop = document.createElement('div'); backdrop.className = 'drawer-backdrop';
  const drawer = document.createElement('nav'); drawer.className = 'drawer';
  const close = document.createElement('button');
  close.type = 'button'; close.className = 'drawer-close'; close.textContent = '✕';
  drawer.appendChild(close);
  const links = [
    ['Home', 'index.html'], ['Explore courts', 'index.html#courts'],
    ['My account', 'city_index.html'], ['My bookings', 'mybooking_index.html'],
    ['Book now', 'booknow_index.html'], ['Sign in', 'signin_index.html'],
    ['Create account', 'signup_index.html'], ['Admin', 'admin_index.html']
  ];
  links.forEach(([label, href]) => {
    const a = document.createElement('a'); a.textContent = label; a.href = href; drawer.appendChild(a);
  });
  // Sign out inside drawer triggers the page's own sign-out button if present.
  const signOut = document.createElement('button');
  signOut.type = 'button'; signOut.className = 'drawer-link'; signOut.textContent = 'Sign out';
  signOut.addEventListener('click', () => {
    const real = [...document.querySelectorAll('button, a')]
      .find(el => /sign out|logout/i.test(el.textContent) && !el.closest('.drawer'));
    if (real) real.click(); else location.href = 'signin_index.html';
  });
  drawer.appendChild(signOut);
  const toggle = document.createElement('button');
  toggle.type = 'button'; toggle.className = 'theme-toggle drawer-toggle';
  const root = document.documentElement;
  const sync = () => { toggle.textContent = root.dataset.mode === 'dark' ? '☀ Light' : '🌙 Dark'; };
  sync();
  toggle.addEventListener('click', () => {
    root.dataset.mode = root.dataset.mode === 'dark' ? 'light' : 'dark';
    localStorage.setItem('ghuman-mode', root.dataset.mode); sync();
  });
  drawer.appendChild(toggle);
  document.body.append(backdrop, drawer);
  if (header) header.appendChild(burger);
  else { burger.style.cssText = 'position:fixed;top:16px;right:5%;z-index:80'; document.body.appendChild(burger); }
  const setOpen = open => document.body.classList.toggle('drawer-open', open);
  burger.addEventListener('click', () => setOpen(true));
  close.addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', () => setOpen(false));
  drawer.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setOpen(false)));
})();

// Drawer keep-alive + login-aware links + shared toggle sync.
(function drawerCare() {
  const care = () => {
    if (!document.querySelector('.hamburger') && document.querySelector('header')) {
      location.reload; // header rebuilt before drawer code; next load injects
    }
    const realOut = [...document.querySelectorAll('button, a')]
      .some(el => /sign out|logout/i.test(el.textContent) && !el.closest('.drawer'));
    document.querySelectorAll('.drawer a').forEach(a => {
      if (/sign in|create account/i.test(a.textContent)) a.style.display = realOut ? 'none' : '';
    });
    document.querySelectorAll('.drawer .drawer-link').forEach(b => {
      if (/sign out/i.test(b.textContent)) b.style.display = realOut ? '' : 'none';
    });
    const root = document.documentElement;
    document.querySelectorAll('.theme-toggle').forEach(t => {
      t.textContent = root.dataset.mode === 'dark' ? '☀ Light' : '🌙 Dark';
    });
  };
  care();
  new MutationObserver(() => { clearTimeout(window.__dc); window.__dc = setTimeout(care, 300); })
    .observe(document.body, { childList: true, subtree: true });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') document.body.classList.remove('drawer-open');
  });
})();

// Drawer active page highlight.
(function drawerActive() {
  const here = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.drawer a').forEach(a => {
    if ((a.getAttribute('href') || '').split('#')[0] === here) a.classList.add('is-active');
  });
})();

// Custom dropdowns for search selects (city / sport / start time).
(function customDropdowns() {
  const build = select => {
    if (select.dataset.dd) return;
    select.dataset.dd = '1';
    const wrap = document.createElement('div'); wrap.className = 'custom-dd';
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'custom-dd-btn';
    const list = document.createElement('div'); list.className = 'custom-dd-list';
    const sync = () => {
      btn.textContent = select.options[select.selectedIndex]?.textContent || '';
      list.querySelectorAll('.custom-dd-item').forEach((item, i) =>
        item.classList.toggle('is-selected', i === select.selectedIndex));
    };
    const fill = () => {
      list.innerHTML = '';
      [...select.options].forEach((opt, i) => {
        const item = document.createElement('button');
        item.type = 'button'; item.className = 'custom-dd-item'; item.textContent = opt.textContent;
        item.addEventListener('click', () => {
          select.selectedIndex = i;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          wrap.classList.remove('open'); sync();
        });
        list.appendChild(item);
      });
      sync();
    };
    btn.addEventListener('click', e => {
      e.stopPropagation();
      document.querySelectorAll('.custom-dd.open').forEach(d => { if (d !== wrap) d.classList.remove('open'); });
      fill(); wrap.classList.toggle('open');
    });
    document.addEventListener('click', () => wrap.classList.remove('open'));
    select.classList.add('dd-hidden');
    select.after(wrap); wrap.append(btn, list); fill();
    new MutationObserver(fill).observe(select, { childList: true });
    select.addEventListener('change', sync);
  };
  const scan = () => document.querySelectorAll('.search-field select').forEach(build);
  scan();
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
})();

// Premium footer on every page (replaces plain footer if present).
(function premiumFooter() {
  if (document.querySelector('.premium-footer')) return;
  if (/signin|signup/.test(location.pathname)) return;
  const old = document.querySelector('.site-footer, .dashboard-footer, footer');
  const footer = document.createElement('footer');
  footer.className = 'premium-footer';
  footer.innerHTML =
    '<div class="footer-marquee">BOOK YOUR COURT ✦ PLAY MORE ✦ GHUMAN SPORT ✦ YOUR GAME YOUR CITY ✦</div>' +
    '<div class="footer-grid">' +
    '<div><div class="footer-brand">Ghuman Sport<span>.</span></div>' +
    '<p>Your game, your city. Find the best courts near you, bring your team, and get playing.</p></div>' +
    '<div><h4>Explore</h4><a href="index.html">Home</a><a href="index.html#courts">Explore courts</a>' +
    '<a href="booknow_index.html">Book now</a></div>' +
    '<div><h4>Account</h4><a href="city_index.html">My account</a>' +
    '<a href="mybooking_index.html">My bookings</a><a href="signin_index.html">Sign in</a>' +
    '<a href="signup_index.html">Create account</a></div>' +
    '<div><h4>Company</h4><a href="admin_index.html">Admin</a>' +
    '<a href="index.html#how-it-works">How it works</a></div>' +
    '</div>' +
    '<div class="footer-bottom"><span>© 2027 Ghuman Sport. All rights reserved.</span>' +
    '<span>Good games start here.</span></div>';
  if (old) old.replaceWith(footer); else document.body.appendChild(footer);
})();

// Always open fresh: hard-refresh once per open with cache-busting URL.
(function freshOpen() {
  try {
    if (sessionStorage.getItem('ghuman-fresh')) return;
    sessionStorage.setItem('ghuman-fresh', '1');
    const url = new URL(location.href);
    if (!url.searchParams.has('fresh')) {
      url.searchParams.set('fresh', Date.now().toString(36));
      location.replace(url.toString());
    }
  } catch (e) { /* private mode: skip */ }
})();
