/* HySocial M5 Prototyp: Kern (Shell, Kopfzeile, Navigation, oeffentliche Ansichten, Player, Sheets).
   Reines JS, Texte aus copy.js. Die Demo-Clips sind unter 1 s lang und laufen zur Ansicht mit 0,2-facher Geschwindigkeit (?real=1 = original). */
(() => {
  "use strict";
  const MEDIA = "../../../demo/media/";
  const AVATAR = MEDIA + "cover-show.jpg"; /* eine Quelle: Profilbild, Konto-Menue, Byline, Mini-Zeile */
  const SLOW = /[?&]real=1/.test(location.search) ? 1 : 0.2;
  const Q = new URLSearchParams(location.search);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const S = {
    theme: Q.get("theme") || "system",
    lang: Q.get("lang") === "en" ? "en" : "de",
    owner: Q.get("owner") !== "0",
    menu: false,
    muted: true,
    rate: 1,
    arate: 1,
    skin: "standard",
    types: Object.fromEntries(["image", "reel", "video", "podcast", "note"].map((k) => [k, !(Q.get("off") || "").split(",").includes(k)])),
    autoplay: true,
  };
  Object.defineProperty(S, "notes", { get: () => S.types.note, set: (v) => (S.types.note = v) });
  const t = (k, v = {}) => String((window.COPY[S.lang] || {})[k] ?? window.COPY.de[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? "");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const ic = (n, c = "") => `<svg class="ic ${c}" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`;
  const NAME = "Stille Stunde";
  const OWNER = "Mara Lindner";
  const BIO = "Bilder, kurze Reels, Videos und ein kleiner Podcast über Ruhe, Natur und langsame Tage. Ohne Algorithmus, ohne Likes, nur zum Anschauen und Zuhören.";
  const D = (d) => new Date(2026, 10, d, 7 + ((d * 5) % 13), (d * 17) % 60);
  const ITEMS = [
    { id: "wellen", type: "reel", title: "Wellen am Abend", desc: "Eine Sekunde Meer: Die Wellen laufen aus, bevor die Sonne untergeht.", tags: ["meer", "natur", "ruhe", "wellen"], src: "reel-wellen.mp4", dur: "0:23", date: D(25), vis: "public" },
    { id: "n-nebel", type: "note", text: "Heute früh Nebel über dem See. Kein Plan, kein Termin, nur Kaffee und der Blick aufs Wasser.", date: D(25), vis: "public" },
    { id: "nebel", type: "image", ar: 3 / 2, title: "Morgennebel am See", desc: "Der Nebel liegt noch über dem Wasser, die ersten Vögel sind wach. Eine Stunde, bevor der Tag laut wird.", tags: ["morgen", "see"], src: "bild-morgennebel.jpg", date: D(24), vis: "public" },
    { id: "markt", type: "image", ar: 9 / 16, title: "Nachtmarkt", desc: "Lichterketten und der Geruch von gebrannten Mandeln.", tags: ["nacht", "markt"], src: "bild-nachtmarkt.jpg", date: D(24), vis: "public" },
    { id: "laub", type: "image", ar: 1, title: "Herbstlaub", desc: "Ein Quadrat aus Rot und Gold.", tags: ["herbst"], src: "bild-herbstlaub.jpg", date: D(24), vis: "public" },
    { id: "bergpfad", type: "image", ar: 16 / 9, title: "Bergpfad", desc: "Der letzte Anstieg vor der Hütte. Die Beine waren sich nicht einig, der Kopf schon.", tags: ["berge"], src: "bild-bergpfad.jpg", date: D(24), vis: "public" },
    { id: "n-regen", type: "note", text: "Regen. Endlich.", date: D(24), vis: "public" },
    { id: "waldweg", type: "video", title: "Waldweg im Herbst", desc: "Ein Spaziergang ohne Ziel. Der Boden raschelt, das Licht kommt schräg durch die Bäume und bleibt in den Blättern hängen.", tags: ["herbst", "wald"], src: "video-waldweg.mp4", dur: "1:12", date: D(23), vis: "public" },
    { id: "altstadt", type: "image", ar: 4 / 3, title: "Altstadt im Regen", desc: "Nasses Pflaster, warme Fenster und niemand auf den Gassen. Regen macht die Stadt leiser.", tags: ["regen", "stadt"], src: "bild-altstadt-regen.jpg", date: D(22), vis: "public" },
    { id: "folge-2", type: "podcast", title: "Folge 2: Langsam arbeiten", desc: "Warum weniger Beiträge oft mehr sind.", tags: ["podcast"], src: "folge-2.mp3", cover: "cover-folge.jpg", dur: "0:03", date: D(21), vis: "public" },
    { id: "n-drei", type: "note", text: "Drei Dinge für einen ruhigen Tag:\n1. Das Handy im Flur lassen.\n2. Zu Fuß gehen.\n3. Etwas Warmes trinken.", date: D(21), vis: "public" },
    { id: "kaffee-bild", type: "image", ar: 5 / 4, title: "Kaffee am Fenster", desc: "Der erste Schluck, wenn noch niemand wach ist.", tags: ["kaffee"], src: "bild-kaffee-fenster.jpg", date: D(20), vis: "public" },
    { id: "wolken", type: "reel", title: "Wolken ziehen", desc: "Zehn Minuten Himmel, auf eine Handvoll Sekunden gebracht.", tags: ["himmel"], src: "reel-wolken.mp4", dur: "0:17", date: D(19), vis: "public" },
    { id: "n-lang", type: "note", text: "Ich habe diese Woche versucht, nichts zu optimieren. Kein Tracker, keine Liste, kein Ziel, kein Plan. Am Ende des Tages war ich müde auf die gute Art, und das Abendessen hat endlich wieder geschmeckt.", date: D(19), vis: "public" },
    { id: "zugfahrt", type: "video", title: "Zugfahrt nach Norden", desc: "Vier Stunden Fenster, zusammengeschnitten.", tags: ["bahn", "reisen"], src: "video-zugfahrt.mp4", dur: "2:05", date: D(17), vis: "public" },
    { id: "reel-kaffee", type: "reel", title: "Kaffee, langsam", desc: "Aufgießen, warten, riechen. Mehr passiert hier nicht.", tags: ["kaffee"], src: "reel-kaffee.mp4", dur: "0:31", date: D(16), vis: "public" },
    { id: "n-unlisted", type: "note", text: "Nur für Freunde: Die Herbstreise steht als Sammlung bereit, aber nicht auf der Startseite.", date: D(15), vis: "unlisted" },
    { id: "folge-1", type: "podcast", title: "Folge 1: Warum ich das hier mache", desc: "Eine eigene Seite statt vieler fremder Konten.", tags: ["podcast"], src: "folge-1.mp3", cover: null, dur: "0:04", date: D(14), vis: "public" },
    { id: "werkbank", type: "image", ar: 4 / 3, title: "Werkbank", desc: "Alles hat seinen Platz, bis das nächste Projekt anfängt.", tags: ["werkbank"], src: "bild-werkbank.jpg", date: D(8), vis: "private" },
  ];
  ITEMS.sort((a, b) => b.date - a.date);
  const PODCAST = { title: "Stille Stunde: der Podcast", desc: "Ein Podcast über ruhiges Arbeiten und eigene Wege. Neue Folgen, wenn sie fertig sind.", cover: "cover-show.jpg" };
  const COLLECTIONS = [
    { id: "ruhige-momente", title: "Ruhige Momente", desc: "Bilder und Reels zum Durchatmen.", vis: "public", items: ["wellen", "nebel", "altstadt", "kaffee-bild"] },
    { id: "podcast", title: "Stille Stunde: der Podcast", desc: "Alle Folgen in einer Reihenfolge.", vis: "public", items: ["folge-1", "folge-2"] },
    { id: "herbst", title: "Herbst 2026", desc: "Laub, Wald und Bahnfahrten.", vis: "unlisted", items: ["laub", "waldweg", "bergpfad", "zugfahrt"] },
  ];
  const TAGS = ["meer", "herbst", "kaffee", "regen", "wald", "morgen"];
  const TYPEICON = { image: "photo", reel: "movie", video: "video", podcast: "microphone", note: "message-circle" };
  const FILTERS = [
    ["all", "layout-grid", "mosaic.chipAll"],
    ["image", "photo", "mosaic.chipImages"],
    ["reel", "movie", "mosaic.chipReels"],
    ["video", "video", "mosaic.chipVideos"],
    ["podcast", "microphone", "mosaic.chipPodcasts"],
    ["note", "message-circle", "mosaic.chipNotes"],
  ];
  const fmtDate = (d) => new Intl.DateTimeFormat(S.lang === "en" ? "en-GB" : "de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const fmtDT = (d) =>
    S.lang === "en"
      ? new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(d)
      : new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
  const fmtLong = (d) => new Intl.DateTimeFormat(S.lang === "en" ? "en-GB" : "de-DE", { dateStyle: "long" }).format(d);
  const typeName = (ty) => t({ image: "media.typeImage", reel: "media.typeReel", video: "media.typeVideo", podcast: "media.typePodcast", note: "stream.noteLabel" }[ty]);
  const byId = (id) => ITEMS.find((i) => i.id === id);
  const cardHref = (it) => (it.type === "note" ? "#/n/" + it.id : it.type === "podcast" ? "#/podcast" : "#/feed/" + it.type + "/" + it.id);
  const visible = (it) => S.types[it.type] && it.vis === "public";
  const pubItems = () => ITEMS.filter(visible);
  const mediaEl = (it, extra = "") => (it.type === "image" || it.type === "podcast" || posterOf(it) ? `<img ${extra} src="${thumb(it)}" alt="" loading="lazy" />` : `<video ${extra} src="${thumb(it)}" muted playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video>`);
  /* Eigenes Titelbild fuer Video und Reel (sonst Bild aus dem Video) */
  const POSTERS = {};
  const posterOf = (it) => (it.type === "video" || it.type === "reel" ? POSTERS[it.id] || null : null);
  POSTERS.waldweg = "../../../demo/media/bild-bergpfad.jpg";
  POSTERS["reel-kaffee"] = "../../../demo/media/bild-kaffee-fenster.jpg";
  const coverOf = (it) => MEDIA + (it.cover || PODCAST.cover);
  const thumb = (it) => (posterOf(it) ? posterOf(it) : it.type === "image" ? MEDIA + it.src : it.type === "podcast" ? coverOf(it) : MEDIA + it.src + "#t=0.1");
  const live = (msg) => {
    const l = $("#live");
    if (!l) return;
    l.textContent = "";
    requestAnimationFrame(() => (l.textContent = msg));
  };
  let toastTimer = 0;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;
  function applyLook() {
    S.theme === "system" ? root.removeAttribute("data-theme") : root.setAttribute("data-theme", S.theme);
    root.setAttribute("data-skin", S.skin); root.setAttribute("data-chrome", Q.get("chrome") || "white");
    root.lang = S.lang;
  }

  /* ---------- Router ---------- */
  function parse() {
    const h = location.hash.replace(/^#\/?/, "");
    const [p, qs] = h.split("?");
    return { p: p.split("/").filter(Boolean), q: new URLSearchParams(qs || "") };
  }
  const go = (h) => (location.hash = h);
  let R = parse();
  const isAdmin = () => R.p[0] === "admin";
  function viewKey() {
    const p = R.p;
    if (!p.length) return "home";
    if (p[0] === "admin") return "admin";
    return { feed: "feed", p: "post", notes: "notes", n: "note", podcast: "podcast", more: "more", search: "search", collections: "collections", c: "collection", login: "auth", recovery: "auth", reset: "auth", setup: "auth" }[p[0]] || "home";
  }

  /* ---------- Kopfzeile ---------- */
  const segLang = () =>
    `<div class="seg" role="group" aria-label="${esc(t("app.language"))}">${["de", "en"].map((l) => `<button type="button" data-act="lang" data-v="${l}" aria-pressed="${S.lang === l}" aria-label="${l === "de" ? "Deutsch" : "English"}">${l.toUpperCase()}</button>`).join("")}</div>`;
  const segTheme = () =>
    `<div class="seg" role="group" aria-label="${esc(t("app.theme"))}">${[
      ["light", "sun", "app.themeLight"],
      ["dark", "moon", "app.themeDark"],
      ["system", "device-desktop", "app.themeSystem"],
    ]
      .map(([v, i, k]) => `<button type="button" data-act="theme" data-v="${v}" data-tip="${esc(t(k))}" aria-label="${esc(t(k))}" aria-pressed="${S.theme === v}">${ic(i)}</button>`)
      .join("")}</div>`;
  const hasProfile = () => ["home", "feed", "notes"].includes(viewKey());
  function topbar() {
    const admin = isAdmin();
    return `<header class="topbar">
      <a class="brand" href="${admin ? "#/admin" : "#/"}">${admin ? esc(t("adminNav.title")) : NAME}</a>
      ${hasProfile() ? `<a class="mini" href="#/" aria-label="${esc(t("shell.profileLabel", { name: NAME }))}"><img class="avatar" src="${AVATAR}" alt="" width="32" height="32" /><span>${NAME}</span></a>` : ""}
      ${admin ? `<span class="crumb only-md">${ic("layout-dashboard")}${esc(t("adminNav.title"))}</span>` : ""}
      <div class="cluster">
        ${admin ? "" : `<button class="iconbtn no-xl" type="button" data-act="search-open" data-tip="${esc(t("search.title"))}" aria-label="${esc(t("search.title"))}">${ic("search")}</button>`}
        <div class="pophost">
          ${
            S.owner
              ? `<button class="acct" type="button" data-act="acct" aria-haspopup="true" aria-expanded="${S.menu}" aria-controls="acct-menu" aria-label="${esc(t("topbar.account"))}"><img class="avatar" src="${AVATAR}" alt="" /><span class="only-lg">${OWNER}</span>${ic("chevron-down", "only-lg")}</button>`
              : `<a class="iconbtn" href="#/login" data-tip="${esc(t("login.title"))}" aria-label="${esc(t("login.title"))}">${ic("user")}</a>`
          }
          <div id="popslot">${S.menu ? menuHtml() : ""}</div>
        </div>
      </div>
    </header>`;
  }
  function menuHtml() {
    const admin = isAdmin();
    if (!S.owner)
      return `<div class="pop" id="acct-menu" role="group" aria-label="${esc(t("topbar.menu"))}"><a class="mi" href="#/more">${ic("adjustments")}${esc(t("accountMenu.appearance"))}${ic("chevron-right", "end")}</a><hr /><a class="mi" href="#/login">${ic("login-2")}${esc(t("login.title"))}</a></div>`;
    return `<div class="pop" id="acct-menu" role="group" aria-label="${esc(t("topbar.account"))}">
      <div class="who"><img class="avatar lg" src="${AVATAR}" alt="" /><span><b>${OWNER}</b><span class="muted xs">${esc(t("accountMenu.role"))}</span></span></div><hr />
      <a class="mi" href="#/admin" ${admin ? 'aria-current="page"' : ""}>${ic("layout-dashboard")}${esc(t("adminBar.label"))}${ic("chevron-right", "end")}</a>
      <a class="mi" href="#/admin/settings">${ic("settings")}${esc(t("accountMenu.settings"))}${ic("chevron-right", "end")}</a><hr />
      ${admin ? `<a class="mi" href="#/">${ic("world")}${esc(t("adminBar.toSite"))}</a>` : ""}
      <button class="mi danger" type="button" data-act="logout">${ic("logout")}${esc(t("accountMenu.logout"))}</button>
    </div>`;
  }

  /* ---------- Navigation ---------- */
  const NAV = [
    ["home", "#/", "home", "shell.tabHome"],
    ["notes", "#/notes", "message-circle", "shell.tabNotes"],
    ["more", "#/more", "menu-2", "shell.tabMore"],
  ];
  const ANAV = [
    ["", "#/admin", "layout-dashboard", "adminNav.overview"],
    ["g", "adminNav.groupContent"],
    ["media", "#/admin/media", "stack-2", "adminNav.posts"],
    ["notes", "#/admin/notes", "message-circle", "adminNav.notes"],
    ["collections", "#/admin/collections", "folders", "adminNav.collections"],
    ["g", "adminNav.groupPublish"],
    ["share", "#/admin/share", "rss", "adminNav.share"],
    ["stats", "#/admin/stats", "chart-bar", "adminNav.stats"],
    ["g", "adminNav.groupSystem"],
    ["data", "#/admin/data", "database", "adminNav.data"],
    ["settings", "#/admin/settings", "settings", "adminNav.settings"],
  ];
  const brandBlock = (href) => `<a class="brand-block" href="${href}" aria-label="${NAME}"><span class="mono" aria-hidden="true">${NAME.split(" ").map((w) => w[0]).join("")}</span><span class="name">${NAME}</span></a>`;
  function navHtml() {
    const v = viewKey();
    if (v === "admin") {
      const cur = R.p[1] || "";
      const key = cur === "upload" ? "media" : cur;
      const core = ["", "media", "notes"];
      const parts = ANAV.map((a) =>
        a[0] === "g"
          ? `<div class="nav-group only-admin-d">${esc(t(a[1]))}</div>`
          : `<a class="nav-item${core.includes(a[0]) ? "" : " only-admin-d"}" href="${a[1]}" ${a[0] === key ? 'aria-current="page"' : ""}>${ic(a[2])}<span>${esc(t(a[3]))}</span></a>`,
      );
      const add = `<div class="nav-add"><button type="button" data-act="new" aria-label="${esc(t("adminBar.new"))}">${ic("plus")}<span class="lbl-add">${esc(t("adminBar.new"))}</span></button></div>`;
      parts.splice(3, 0, add); // mobil: Uebersicht, Beitraege, +, Gedanken, Mehr
      const more = `<a class="nav-item nav-mobile-more" href="#/admin/more" ${!core.includes(key) ? 'aria-current="page"' : ""}>${ic("menu-2")}<span>${esc(t("adminBar.more"))}</span></a>`;
      return `<nav class="nav" aria-label="${esc(t("adminBar.label"))}">${brandBlock("#/admin")}${parts.join("")}${more}
</nav>`;
    }
    const cur = v === "notes" || v === "note" ? "notes" : v === "more" || v === "search" || v === "collections" || v === "collection" ? "more" : "home";
    return `<nav class="nav" aria-label="${esc(t("shell.navLabel"))}">${brandBlock("#/")}
      ${NAV.filter((n) => n[0] !== "notes" || S.types.note).map((n) => `<a class="nav-item" href="${n[1]}" ${n[0] === cur ? 'aria-current="page"' : ""}>${ic(n[2])}<span>${esc(t(n[3]))}</span></a>`).join("")}
      ${S.owner ? `<div class="nav-sep"></div><a class="nav-item only-lg" href="#/admin">${ic("layout-dashboard")}<span>${esc(t("adminBar.label"))}</span></a><button class="nav-new" type="button" data-act="new" aria-label="${esc(t("adminBar.new"))}">${ic("plus")}<span>${esc(t("adminBar.new"))}</span></button>` : ""}
    </nav>`;
  }
  function asideHtml() {
    return `<aside class="aside" aria-label="${esc(t("search.title"))}">
      <form class="search" role="search" data-form="search"><div class="input-wrap">${ic("search")}<input class="input" id="q" type="search" name="q" value="${esc(R.p[0] === "search" ? R.q.get("q") || "" : "")}" placeholder="${esc(t("topbar.searchPlaceholder"))}" aria-label="${esc(t("search.label"))}" enterkeyhint="search" autocomplete="off" /><kbd aria-hidden="true">/</kbd></div></form>
      <section><h2>${esc(t("shell.tagsHeading"))}</h2><div class="tagpills">${TAGS.map((g) => `<a class="tagpill" href="#/search?q=${g}">#${g}</a>`).join("")}</div></section>
      <p class="aside-foot">${esc(t("home.footerNote"))}</p>
    </aside>`;
  }
  const ccHtml = (c) => `<a class="cc" href="#/c/${c.id}">${mediaEl(byId(c.items.find((i) => ["image", "podcast"].includes(byId(i).type)) || c.items[0]))}<span class="ct"><b>${esc(c.title)}</b><small>${esc(c.desc)}</small></span>${ic("chevron-right")}</a>`;

  /* ---------- Gemeinsame Bausteine ---------- */
  const filterSeg = (cur, label, act) =>
    `<div class="seg filter scroll" role="group" aria-label="${esc(label)}">${FILTERS.filter((f) => f[0] === "all" || S.types[f[0]])
      .map(([k, i, key]) => `<button type="button" data-act="${act}" data-v="${k}" aria-pressed="${cur === k}" aria-label="${esc(t(key))}" ${cur === k ? "" : `data-tip="${esc(t(key))}"`}>${ic(i)}<span class="lbl">${esc(t(key))}</span></button>`)
      .join("")}</div>`;
  function actionRow(it) {
    return `<div class="actionrow"><time datetime="${it.date.toISOString()}">${fmtDT(it.date)}</time><div class="actions">
      ${S.owner ? `<a class="iconbtn" href="${it.type === "note" ? "#/admin/notes" : "#/admin/media/" + it.id}" data-tip="${esc(t("media.rowEdit"))}" aria-label="${esc(t("media.editAria", { title: it.title || it.text.slice(0, 20) }))}">${ic("pencil")}</a>` : ""}
      ${it.type !== "note" ? `<button class="iconbtn" type="button" data-act="info" data-id="${it.id}" data-tip="${esc(t("stream.info"))}" aria-label="${esc(t("stream.info"))}">${ic("info-circle")}</button>` : ""}
      <button class="iconbtn" type="button" data-act="share" data-id="${it.id}" data-tip="${esc(t("stream.share"))}" aria-label="${esc(t("stream.share"))}">${ic("share-3")}</button></div></div>`;
  }
  const tagsHtml = (it) => (it.tags?.length ? `<p class="tags">${it.tags.map((g) => `<a class="tag" href="#/search?q=${g}">#${esc(g)}</a>`).join("")}</p>` : "");
  function pbar(it) {
    return `<div class="pbar"><button class="iconbtn" type="button" data-act="vplay" aria-label="${esc(t("reel.play"))}" data-tip="${esc(t("reel.play"))}">${ic("player-play")}</button>
      <button class="iconbtn" type="button" data-act="vmute" aria-label="${esc(t("reel.unmute"))}" data-tip="${esc(t("reel.unmute"))}">${ic("volume-off")}</button>
      <button class="iconbtn rate" type="button" data-act="speed" data-scope="video" aria-label="${esc(t("player.speedButton", { rate: rateTxt(S.rate) }))}">${rateTxt(S.rate)}</button>
      <button class="iconbtn" type="button" data-act="vfull" aria-label="${esc(t("stream.fullscreen"))}" data-tip="${esc(t("stream.fullscreen"))}">${ic("maximize")}</button>
      <span class="time num" aria-hidden="true">${it.dur}</span></div>`;
  }
  const rateTxt = (r) => String(r).replace(".", S.lang === "de" ? "," : ".") + "×";
  function stageHtml(it) {
    if (it.type === "image") return `<div class="imgwrap"><a class="imgf-a" href="#/p/${it.id}"><img class="imgf" ${(it.ar || 4 / 3) < 1 ? "data-p" : ""} style="--ar:${(it.ar || 4 / 3).toFixed(4)}" src="${MEDIA + it.src}" alt="${esc(it.title)}" loading="lazy" /></a></div>`;
    return `<div class="stage" data-ratio="${it.type}" data-state="idle" data-id="${it.id}">
      <video src="${MEDIA + it.src}#t=0.1" ${posterOf(it) ? `poster="${posterOf(it)}"` : ""} muted playsinline preload="metadata" aria-label="${esc(it.title)}"></video>
      <button class="tap" type="button" data-act="vtap" aria-label="${esc(t("stream.tapToPlay"))}"><span class="big">${ic("player-play", "big-ic")}</span></button>
      ${pbar(it)}<div class="seek" role="slider" tabindex="0" aria-label="${esc(t("stream.progressLabel"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div></div>`;
  }
  function postHtml(it) {
    if (it.type === "note")
      return `<article class="post" data-type="note" id="p-${it.id}"><div class="byline"><img class="avatar" src="${AVATAR}" alt="" />${OWNER}${it.vis !== "public" ? `<span class="pill">${ic("link")}${esc(t("visibility.unlisted"))}</span>` : ""}</div>
        <a href="#/n/${it.id}" class="post-text" style="display:block;color:var(--text)">${esc(it.text)}</a>${actionRow(it)}</article>`;
    if (it.type === "podcast")
      return `<article class="post" data-type="podcast" id="p-${it.id}"><div class="podcard"><img src="${coverOf(it)}" alt="" loading="lazy" width="96" height="96" /><div><p class="kind">${ic("microphone", "ic-sm")}${esc(t("stream.podcastLabel"))} · ${it.dur}</p><h2 class="post-title">${esc(it.title)}</h2><p class="post-desc">${esc(it.desc)}</p><a class="linkrow" href="#/podcast">${esc(t("stream.openPodcast"))}${ic("arrow-narrow-right")}</a></div></div>${playerHtml(it)}${actionRow(it)}</article>`;
    return `<article class="post" data-type="${it.type}" id="p-${it.id}" aria-label="${esc(it.title + ", " + typeName(it.type))}">
      ${stageHtml(it)}<div class="post-body"><h2 class="post-title">${esc(it.title)}</h2>${it.desc ? `<p class="post-desc">${esc(it.desc)}</p>` : ""}${tagsHtml(it)}</div>${actionRow(it)}</article>`;
  }
  function playerHtml(it) {
    return `<div class="apl" data-state="idle" data-id="${it.id}" role="group" aria-label="${esc(t("player.groupLabel", { title: it.title }))}">
      <div class="tline"><span class="cur">0:00</span><div class="bar" role="slider" tabindex="0" aria-label="${esc(t("player.seekLabel"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><span class="tot">${it.dur}</span></div>
      <div class="ctl">
        <button class="iconbtn" type="button" data-pa="stop" aria-label="${esc(t("player.stop"))}" data-tip="${esc(t("player.stop"))}" disabled>${ic("player-stop")}</button>
        <button class="iconbtn" type="button" data-pa="back" aria-label="${esc(t("player.back", { seconds: 15 }))}" data-tip="${esc(t("player.back", { seconds: 15 }))}">${ic("rewind-backward-15")}</button>
        <button class="iconbtn big" type="button" data-pa="play" aria-label="${esc(t("reel.play"))}">${ic("player-play")}</button>
        <button class="iconbtn" type="button" data-pa="fwd" aria-label="${esc(t("player.forward", { seconds: 30 }))}" data-tip="${esc(t("player.forward", { seconds: 30 }))}">${ic("rewind-forward-30")}</button>
        <button class="iconbtn rate" type="button" data-act="speed" data-scope="audio" aria-label="${esc(t("player.speedButton", { rate: rateTxt(S.arate) }))}">${rateTxt(S.arate)}</button>
      </div><p class="msg" role="status"></p>
      <audio preload="metadata" src="${MEDIA + it.src}"></audio></div>`;
  }

  /* ---------- Ansichten (oeffentlich) ---------- */
  const mosaicHtml = (list) =>
    list.length
      ? `<ul class="mosaic" aria-label="${esc(t("mosaic.listLabel"))}">${list
          .map((it) => {
            const r = it.type === "reel" ? 0.5625 : it.type === "video" ? 1.7778 : it.type === "note" ? (it.text.length > 70 ? 2 : 1) : 1;
            if (it.type === "note") return `<li style="--r:${r}"><a class="tile note" href="#/n/${it.id}" aria-label="${esc(t("mosaic.tileNoteLabel", { text: it.text }))}">${esc(it.text)}</a></li>`;
            const href = it.type === "podcast" ? "#/podcast" : "#/feed/all/" + it.id;
            const lab = it.type === "podcast" ? t("mosaic.tilePodcastLabel", { title: it.title, duration: it.dur }) : t("mosaic.tileLabel", { title: it.title, type: typeName(it.type) });
            const img = it.type === "image" || it.type === "podcast" ? `<img src="${thumb(it)}" alt="" loading="lazy" />` : `<video src="${thumb(it)}" muted playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video>`;
            return `<li style="--r:${r}"><a class="tile" href="${href}" aria-label="${esc(lab)}">${img}${it.dur ? `<span class="dur" aria-hidden="true">${ic(it.type === "podcast" ? "headphones" : "player-play")}${it.dur}</span>` : ""}</a></li>`;
          })
          .join("")}</ul>`
      : `<div class="empty">${ic("layout-grid")}<h2>${esc(t("mosaic.emptyFilterTitle"))}</h2><p>${esc(t("mosaic.emptyFilterBody"))}</p><button class="btn btn-secondary" type="button" data-act="hfilter" data-v="all">${esc(t("mosaic.emptyFilterReset"))}</button></div>`;
  const LINKS = [["world", "stille-stunde.example", "https://stille-stunde.example"], ["mail", "hallo@stille-stunde.example", "mailto:hallo@stille-stunde.example"]];
  const coverOfCol = (c) => byId(c.items.find((i) => ["image", "podcast"].includes(byId(i).type)) || c.items[0]);
  const profileHead = () => `<section class="profilehead cw" id="ph" aria-label="${esc(t("shell.profileLabel", { name: NAME }))}">
    <div class="ph-top"><img class="avatar ph-av" src="${AVATAR}" alt="" width="96" height="96" /><div class="ph-main"><p class="ph-name">${NAME}</p><p class="ph-bio">${esc(BIO)}</p>
    <p class="ph-links" aria-label="${esc(t("profile.links"))}">${LINKS.map(([i, l, h]) => `<a class="linkrow" href="${h}">${ic(i)}${esc(l)}</a>`).join("")}</p></div></div>
    <ul class="hl" aria-label="${esc(t("shell.collectionsHeading"))}">${COLLECTIONS.filter((c) => c.vis === "public").map((c) => `<li><a class="hl-i" href="#/c/${c.id}">${mediaEl(coverOfCol(c), 'class="hl-c"')}<span>${esc(c.title)}</span></a></li>`).join("")}</ul></section>`;
  const SECTIONS = [["image", "photo", "mosaic.chipImages"], ["reel", "movie", "mosaic.chipReels"], ["video", "video", "mosaic.chipVideos"], ["podcast", "microphone", "mosaic.chipPodcasts"], ["note", "message-circle", "mosaic.chipNotes"]];
  function cardHtml(it) {
    const lab = it.type === "note" ? t("mosaic.tileNoteLabel", { text: it.text }) : it.type === "podcast" ? t("mosaic.tilePodcastLabel", { title: it.title, duration: it.dur }) : t("mosaic.tileLabel", { title: it.title, type: typeName(it.type) });
    const box = it.type === "note" ? `<span class="oc-m note">${esc(it.text)}</span>` : `<span class="oc-m">${mediaEl(it)}</span>`;
    return `<li class="oc" data-type="${it.type}"${it.type === "image" ? ` style="--ar:${(it.ar || 4 / 3).toFixed(4)}"` : ""}><a class="oc-a" href="${cardHref(it)}" aria-label="${esc(lab)}">${box}<span class="oc-c">${esc(it.type === "note" ? fmtDT(it.date) : it.title)}</span></a></li>`;
  }
  function overviewHtml() {
    return SECTIONS.filter((x) => S.types[x[0]])
      .map(([ty, i, k]) => {
        const list = pubItems().filter((x) => x.type === ty).slice(0, 4);
        if (!list.length) return "";
        return `<section class="osec cw" aria-labelledby="os-${ty}"><div class="osec-h"><h2 id="os-${ty}">${ic(i)}${esc(t(k))}</h2><a class="linkrow" href="#/feed/${ty}" aria-label="${esc(t("home.allOf", { type: t(k) }))}">${esc(t("home.all"))}${ic("arrow-narrow-right")}</a></div><ul class="orow" data-type="${ty}">${list.map(cardHtml).join("")}</ul></section>`;
      })
      .join("");
  }
  const feedEnd = () => `<section class="feedend" aria-labelledby="fe"><h2 id="fe">${esc(t("stream.endTitle"))}</h2><p>${esc(t("stream.endBody"))}</p><div class="row"><button class="btn btn-secondary" type="button" data-act="ftop">${ic("arrow-up")}${esc(t("stream.endTop"))}</button><a class="btn btn-ghost" href="#/">${esc(t("stream.endHome"))}</a></div></section>`;
  const footMobile = () => `<p class="foot-m cw">${esc(t("home.footerNote"))}</p>`;
  function startView(filter, id) {
    const typeName2 = (ty) => t({ image: "mosaic.chipImages", reel: "mosaic.chipReels", video: "mosaic.chipVideos", podcast: "mosaic.chipPodcasts", note: "mosaic.chipNotes" }[ty]);
    const offTypes = Object.keys(S.types).filter((k) => !S.types[k]);
    const ownerNote = S.owner && offTypes.length ? `<div class="cw"><div class="notice" style="margin-top:var(--space-2)">${ic("eye-off")}<span>${esc(t("types.ownerNote", { types: offTypes.map(typeName2).join(", ") }))} <a class="linkrow" href="#/admin/settings?tab=instance" style="min-height:0">${esc(t("types.ownerLink"))}${ic("arrow-narrow-right")}</a></span></div></div>` : "";
    if (filter !== "all" && !S.types[filter]) filter = "all-off:" + filter;
    const off = filter.startsWith("all-off:") ? filter.slice(8) : "";
    if (off) filter = "all";
    const over = filter === "all" && !off;
    const list = over || off ? [] : pubItems().filter((i) => i.type === filter);
    const body = off
      ? `<div class="cw"><div class="empty">${ic("eye-off")}<h2>${esc(t("types.offTitle", { type: typeName2(off) }))}</h2><p>${esc(t("types.offBody"))}</p><button class="btn btn-secondary" type="button" data-act="ffilter" data-v="all">${esc(t("mosaic.emptyFilterReset"))}</button></div></div>` + footMobile()
      : over
      ? overviewHtml() + footMobile()
      : (list.length ? list.map(postHtml).join("") : `<div class="cw"><div class="empty">${ic("layout-grid")}<h2>${esc(t("stream.emptyTitle"))}</h2><p>${esc(t("stream.emptyBody"))}</p><button class="btn btn-secondary" type="button" data-act="ffilter" data-v="all">${esc(t("mosaic.emptyFilterReset"))}</button></div></div>`) + feedEnd() + footMobile();
    return `<div class="feedwrap"><div class="feed" id="feed" tabindex="-1" data-mode="${over ? "overview" : filter === "reel" ? "reels" : filter}" data-start="${id || ""}">
      ${profileHead()}<div class="filterbar cw">${filterSeg(off || filter, t("mosaic.filterLabel"), "ffilter")}</div>${ownerNote}<h1 class="sr-only">${esc(t("stream.label"))}</h1>${body}</div>
      ${over || off ? "" : `<div class="feednav"><button class="iconbtn" type="button" data-act="fprev" data-tip="${esc(t("stream.prev"))}" aria-label="${esc(t("stream.prev"))}">${ic("chevron-up")}</button><button class="iconbtn" type="button" data-act="fnext" data-tip="${esc(t("stream.next"))}" aria-label="${esc(t("stream.next"))}">${ic("chevron-down")}</button></div>`}</div>`;
  }
  function feedView() {
    const f = R.p[1] && FILTERS.some((x) => x[0] === R.p[1]) ? R.p[1] : "all";
    return startView(f, R.p[2]);
  }
  const offPage = (ty) => `<div class="page"><div class="empty">${ic("eye-off")}<h1 class="h1">${esc(t("types.offTitle", { type: t({ note: "mosaic.chipNotes", podcast: "mosaic.chipPodcasts" }[ty]) }))}</h1><p>${esc(t("types.offBody"))}</p><a class="btn btn-secondary" href="#/">${esc(t("media.notFoundLink"))}</a></div></div>`;
  function notesView() {
    if (!S.types.note) return offPage("note");
    const list = ITEMS.filter((i) => i.type === "note" && (i.vis === "public" || S.owner));
    return `<div class="feedwrap"><div class="feed" id="feed" tabindex="-1" data-mode="tweets">${profileHead()}
      <div class="cw tw-h"><h1 class="h1">${esc(t("notes.title"))}</h1>${S.owner ? `<button class="composer-row" type="button" data-act="compose">${ic("pencil")}${esc(t("composer.placeholder"))}</button>` : ""}</div>
      <div aria-label="${esc(t("notes.listLabel"))}" role="list">${list.map(postHtml).join("")}</div><p class="endnote cw">${esc(t("notes.end"))}</p>${footMobile()}</div></div>`;
  }
  function noteView() {
    const it = byId(R.p[1]);
    if (!S.types.note) return offPage("note");
    if (!it) return notFound();
    return `<div class="page"><a class="backlink" href="#/notes">${ic("arrow-left")}${esc(t("notes.backTo"))}</a>
      <article class="post" style="padding-inline:0;max-width:none" data-type="note"><div class="byline"><img class="avatar" src="${AVATAR}" alt="" />${OWNER}</div>
      <p class="note-big">${esc(it.text)}</p>${actionRow(it)}</article></div>`;
  }
  function postView() {
    const it = byId(R.p[1]);
    if (!it || !S.types[it.type]) return notFound();
    return `<div class="cw"><a class="backlink" href="${it.type === "image" ? "#/feed/image" : "#/"}">${ic("arrow-left")}${esc(t("app.back"))}</a></div>${postHtml(it)}`;
  }
  const notFound = () => `<div class="page"><div class="empty">${ic("alert-circle")}<h1 class="h1">${esc(t("media.notFoundTitle"))}</h1><p>${esc(t("media.notFoundBody"))}</p><a class="btn btn-secondary" href="#/">${esc(t("media.notFoundLink"))}</a></div></div>`;
  let openEp = "";
  function podcastView() {
    if (!S.types.podcast) return offPage("podcast");
    const eps = ITEMS.filter((i) => i.type === "podcast");
    return `<div class="page"><a class="backlink" href="#/">${ic("arrow-left")}${esc(t("podcast.backTo"))}</a>
      <div class="pod-head"><img class="cov" src="${MEDIA}${PODCAST.cover}" alt="${esc(t("podcast.coverAlt", { title: PODCAST.title }))}" width="224" height="224" />
        <div><h1 class="h1" style="margin-bottom:var(--space-2)">${esc(PODCAST.title)}</h1><p class="muted" style="font-size:var(--text-sm)">${esc(PODCAST.desc)}</p>
        <div style="display:flex;gap:var(--space-2);margin-top:var(--space-3)"><button class="iconbtn" type="button" data-act="share" data-id="__pod" data-tip="${esc(t("stream.share"))}" aria-label="${esc(t("stream.share"))}">${ic("share-3")}</button></div></div></div>
      <h2 class="h-sec" style="margin-top:0">${ic("microphone")}${esc(t("podcast.episodesTitle"))}</h2>
      <ul aria-label="${esc(t("podcast.episodesLabel"))}">${eps
        .map(
          (e) => `<li class="ep" id="ep-${e.id}"><div class="ep-row"><img src="${coverOf(e)}" alt="" width="56" height="56" /><div><h3>${esc(e.title)}</h3><span class="muted xs num">${fmtDate(e.date)} · ${e.dur}</span></div>
          <button class="iconbtn accent" type="button" data-act="openep" data-id="${e.id}" data-tip="${esc(t("stream.podcastPlay"))}" aria-label="${esc(t("podcast.playEpisode", { title: e.title }))}">${ic("player-play")}</button></div>${openEp === e.id ? playerHtml(e) : ""}</li>`,
        )
        .join("")}</ul><p class="endnote">${esc(t("podcast.end"))}</p></div>`;
  }
  function moreView() {
    const tiles = [
      ["#/feed/image", "photo", "mosaic.chipImages"],
      ["#/feed/reel", "movie", "mosaic.chipReels"],
      ["#/feed/video", "video", "mosaic.chipVideos"],
      ["#/podcast", "microphone", "mosaic.chipPodcasts"],
      ["#/notes", "message-circle", "mosaic.chipNotes"],
      ["#/collections", "folders", "shell.collectionsHeading"],
    ];
    return `<div class="page"><h1>${esc(t("shell.moreTitle"))}</h1>
      <h2 class="h-sec" style="margin-top:0">${ic("layout-grid")}${esc(t("more.areas"))}</h2>
      <div class="tiles">${tiles.filter(([, , k]) => { const ty = { "mosaic.chipImages": "image", "mosaic.chipReels": "reel", "mosaic.chipVideos": "video", "mosaic.chipPodcasts": "podcast", "mosaic.chipNotes": "note" }[k]; return !ty || S.types[ty]; }).map(([h, i, k]) => `<a class="navcard" href="${h}">${ic(i)}${esc(t(k))}${ic("chevron-right")}</a>`).join("")}</div>
      <h2 class="h-sec">${ic("folders")}${esc(t("shell.collectionsHeading"))}</h2>
      <div class="cc-grid">${COLLECTIONS.filter((c) => c.vis === "public").map(ccHtml).join("")}</div>
      <h2 class="h-sec">${ic("info-circle")}${esc(t("shell.aboutHeading"))}</h2><p class="muted">${esc(BIO)}</p>
      ${S.owner ? "" : `<h2 class="h-sec">${ic("adjustments")}${esc(t("app.theme"))}</h2>
      <div class="setbox"><div class="setrow"><span>${esc(t("app.language"))}</span>${segLang()}</div><div class="setrow"><span>${esc(t("app.theme"))}</span>${segTheme()}</div></div>`}
      <h2 class="h-sec">${ic("user")}${esc(t("more.account"))}</h2>
      <div class="tiles">${S.owner ? `<a class="navcard" href="#/admin">${ic("layout-dashboard")}${esc(t("shell.moreAdmin"))}${ic("chevron-right")}</a><a class="navcard" href="#/admin/settings">${ic("settings")}${esc(t("accountMenu.settings"))}${ic("chevron-right")}</a>` : `<a class="navcard" href="#/login">${ic("login-2")}${esc(t("shell.moreLogin"))}${ic("chevron-right")}</a>`}</div>
      <div style="display:flex;gap:var(--space-4);flex-wrap:wrap;margin-top:var(--space-5)"><a class="linkrow" href="#/more">${ic("rss")}${esc(t("more.rss"))}</a><a class="linkrow" href="#/more">${ic("brand-github")}${esc(t("more.source"))}</a></div>
      <p class="muted xs" style="margin-top:var(--space-4)">${esc(t("home.footerNote"))}</p></div>`;
  }
  let searchType = "all";
  const mark = (s, q) => (q ? esc(s).replace(new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig"), "<mark>$1</mark>") : esc(s));
  function searchView() {
    const q = (R.q.get("q") || "").trim();
    if (!q)
      return `<div class="page"><h1>${esc(t("search.title"))}</h1><p class="lead">${esc(t("search.intro"))}</p>
      <h2 class="h-sec" style="margin-top:0">${ic("history")}${esc(t("search.recentTitle"))}</h2><div class="recent">${["wellen", "kaffee", "herbst"].map((w) => `<button type="button" data-act="searchq" data-v="${w}">${ic("search")}${w}</button>`).join("")}</div>
      <h2 class="h-sec">${ic("tag")}${esc(t("shell.tagsHeading"))}</h2><div class="tags">${TAGS.map((g) => `<a class="tag" href="#/search?q=${g}">#${g}</a>`).join("")}</div></div>`;
    const ql = q.toLowerCase();
    const res = pubItems().filter((i) => (i.title || i.text || "").toLowerCase().includes(ql) || (i.desc || "").toLowerCase().includes(ql) || (i.tags || []).some((g) => g.includes(ql)));
    const shown = res.filter((i) => searchType === "all" || i.type === searchType);
    return `<div class="page"><h1>${esc(t("search.resultsFor", { query: q }))}</h1>
      <div class="filterbar" style="top:var(--topbar-h)">${filterSeg(searchType, t("mosaic.filterLabel"), "stype")}</div>
      ${
        shown.length
          ? `<ul class="results" aria-label="${esc(t("search.resultsFor", { query: q }))}">${shown
              .map(
                (i) => `<li><a class="result" href="${cardHref(i)}">${i.type === "note" ? `<span class="ph">${ic("message-circle")}</span>` : mediaEl(i)}<span><b>${mark(i.title || i.text.slice(0, 80), q)}</b><span class="m">${ic(TYPEICON[i.type], "ic-sm")}${esc(typeName(i.type))} · ${fmtDate(i.date)}</span></span></a></li>`,
              )
              .join("")}</ul>`
          : `<div class="empty">${ic("search")}<h2>${esc(t("search.emptyTitle"))}</h2><p>${esc(t("search.emptyBody", { query: q }))}</p></div>`
      }</div>`;
  }
  function collectionsView() {
    return `<div class="page"><h1>${esc(t("collection.publicTitle"))}</h1><p class="lead">${esc(t("collection.publicIntro"))}</p>
      <ul class="cc-grid" aria-label="${esc(t("collection.publicListLabel"))}">${COLLECTIONS.filter((c) => c.vis === "public")
        .map((c) => `<li><a class="ccbig" href="#/c/${c.id}"><span class="mos">${c.items.slice(0, 4).map((id) => mediaEl(byId(id))).join("")}</span><b>${ic("folders")}${esc(c.title)}</b><span class="muted xs">${esc(c.desc)}</span></a></li>`)
        .join("")}</ul></div>`;
  }
  function collectionView() {
    const c = COLLECTIONS.find((x) => x.id === R.p[1]);
    if (!c) return notFound();
    return `<div class="cw"><a class="backlink" href="#/collections">${ic("arrow-left")}${esc(t("collection.pageBack"))}</a><h1 class="h1">${esc(c.title)}</h1><p class="lead muted">${esc(c.desc)}</p>
      <div style="display:flex;gap:var(--space-2);margin-bottom:var(--space-2)"><a class="btn btn-primary" href="${cardHref(byId(c.items[0]))}">${ic("player-play")}${esc(t("collection.asFeed"))}</a><button class="iconbtn" type="button" data-act="share" data-id="__col" data-tip="${esc(t("stream.share"))}" aria-label="${esc(t("stream.share"))}">${ic("share-3")}</button></div></div>
      <div class="colposts">${c.items.map(byId).map(postHtml).join("")}</div>`;
  }
  /* Passwort neu + wiederholen: Staerke-Hinweis (nur Hinweis, Mindestlaenge 12 ist die einzige Regel) und Live-Abgleich */
  const eyeBtn = (id) => `<button class="iconbtn" type="button" data-act="pweye" data-for="${id}" aria-pressed="false" data-tip="${esc(t("pw.show"))}" aria-label="${esc(t("pw.show"))}">${ic("eye")}</button>`;
  function pwBlock(p, kn, kr, help) {
    return `<div class="cols2 pwblock" data-pw-root>
      <div class="field"><label for="${p}n">${esc(t(kn))}</label><div class="input-wrap"><input class="input" id="${p}n" data-pw="n" type="password" autocomplete="new-password" aria-describedby="${p}ns ${p}nh" style="padding-left:var(--space-3);padding-right:var(--tap)" />${eyeBtn(p + "n")}</div>
        <div class="pwmeter" id="${p}ns" role="status" aria-live="polite" data-l="0"><span class="pwbars" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="pwtxt"></span></div><p class="help" id="${p}nh">${esc(t(help || "account.passwordNewHelp"))} ${esc(t("pw.hint"))}</p></div>
      <div class="field"><label for="${p}r">${esc(t(kr))}</label><div class="input-wrap"><input class="input" id="${p}r" data-pw="r" type="password" autocomplete="new-password" aria-describedby="${p}rs" style="padding-left:var(--space-3);padding-right:var(--tap)" />${eyeBtn(p + "r")}</div><p class="pwmatch" id="${p}rs" role="status" aria-live="polite"></p></div></div>`;
  }
  function pwLevel(v) {
    if (!v) return 0;
    if ([...v].length < 12) return 1;
    const cls = [/[a-zäöüß]/, /[A-ZÄÖÜ]/, /\d/, /[^A-Za-z0-9äöüÄÖÜß]/].filter((r) => r.test(v)).length;
    const len = [...v].length;
    if (cls <= 1) return 2;
    if ((len >= 16 && cls >= 3) || (len >= 14 && cls === 4)) return 4;
    return 3;
  }
  function updatePw(root) {
    const n = $('[data-pw="n"]', root).value;
    const r = $('[data-pw="r"]', root).value;
    const l = pwLevel(n);
    const m = $(".pwmeter", root);
    m.dataset.l = l;
    const names = ["", t("pw.tooShort"), t("pw.weak"), t("pw.okay"), t("pw.strong")];
    const icons = ["", "circle-x", "alert-triangle", "circle-check", "shield-check"];
    $(".pwtxt", m).innerHTML = l ? `${ic(icons[l], "ic-sm")}${esc(t("pw.strengthLabel", { level: names[l] }))}` : "";
    const mt = $(".pwmatch", root);
    const ok = r.length > 0 && r === n;
    mt.className = "pwmatch" + (r ? (ok ? " ok" : " bad") : "");
    mt.innerHTML = r ? `${ic(ok ? "circle-check" : "alert-triangle", "ic-sm")}${esc(t(ok ? "pw.match" : "pw.mismatch"))}` : "";
    const go2 = $("[data-pw-submit]", root.closest("form,section,.panel") || document);
    if (go2) go2.disabled = !(l >= 2 && ok);
  }
  function applyPwDemo() {
    const d = { short: ["abc123", ""], weak: ["aaaaaaaaaaaaaaa", ""], ok: ["Waldspaziergang", ""], strong: ["Herbst-Nebel-2026-See!", ""], mismatch: ["Herbst-Nebel-2026-See!", "Herbst-Nebel-2026"], match: ["Herbst-Nebel-2026-See!", "Herbst-Nebel-2026-See!"] }[R.q.get("pw")];
    const root = $("[data-pw-root]");
    if (!d || !root) return;
    $('[data-pw="n"]', root).value = d[0];
    $('[data-pw="r"]', root).value = d[1];
    updatePw(root);
  }
  const AUTH = {
    login: { title: "login.title", intro: "login.intro", fields: [["em", "login.email", "email", "username"], ["pw", "login.password", "password", "current-password"]], submit: "login.submit" },
    recovery: { title: "recovery.title", intro: "recovery.intro", fields: [["em", "recovery.email", "email", "username"], ["rc", "recovery.code", "text", "one-time-code", "recovery.codeHelp"]], submit: "recovery.submit" },
    reset: { title: "reset.requestTitle", intro: "reset.requestIntro", fields: [["em", "reset.email", "email", "username"]], submit: "reset.send" },
    setup: { title: "setup.title", intro: "setup.intro", step: [1, 3], fields: [["nm", "setup.name", "text", "name", "setup.nameHelp"], ["em", "setup.email", "email", "username", "setup.emailHelp"]], submit: "app.continue" },
  };
  /* Alle Auth-Ansichten: dieselbe Struktur, Karte 400 breit, im Viewport mittig; Meldungs- und Hilfeplatz sind reserviert (kein Sprung im Fehlerzustand) */
  function authView(kind) {
    let c = AUTH[kind];
    if (kind === "setup" && R.q.get("step") === "2") c = { title: "setup.methodTitle", intro: "setup.methodPasswordHelp", step: [2, 3], fields: [], pw: ["setup.password", "setup.passwordConfirm", "setup.methodPasswordHelp"], submit: "setup.createAccount" };
    if (kind === "reset" && R.q.get("state") === "new") c = { title: "reset.newTitle", intro: "reset.newPasswordHelp", fields: [], pw: ["reset.newPassword", "reset.newPasswordConfirm", "reset.newPasswordHelp"], submit: "reset.save" };
    const err = kind === "login" && R.q.get("state") === "error";
    return `<div class="login"><header class="topbar"><a class="brand" style="display:inline-flex" href="#/">${NAME}</a></header>
      <main id="main" class="authmain" tabindex="-1"><form class="authbox" data-form="login" novalidate>
        <div class="auth-head"><h1>${esc(t(c.title))}</h1><p class="muted">${esc(t(c.intro))}</p></div>
        <div class="auth-msg${kind === "login" ? " keep" : ""}">${err ? `<div class="notice bad" role="alert">${ic("alert-triangle")}<span>${esc(t("login.errorWrong"))}</span></div>` : c.step ? `<p class="help num">${esc(t("setup.stepOf", { current: c.step[0], total: c.step[1] }))}</p>` : ""}</div>
        ${c.fields
          .map(([id, k, type, ac, help], n) => {
            const bad = err && id === "pw";
            return `<div class="field"><label for="${id}">${esc(t(k))}</label>${
              id === "pw"
                ? `<div class="input-wrap"><input class="input" id="pw" type="password" autocomplete="${ac}" ${bad ? 'aria-invalid="true" aria-describedby="h-pw"' : ""} style="padding-left:var(--space-3);padding-right:var(--tap)" /><button class="iconbtn" type="button" data-act="showpw" data-tip="${esc(t("app.showPassword"))}" aria-label="${esc(t("app.showPassword"))}">${ic("eye")}</button></div>`
                : `<input class="input" id="${id}" type="${type}" autocomplete="${ac}" value="${err && id === "em" ? "mara@stille-stunde.example" : ""}" />`
            }<p class="${bad ? "err" : "help"}" id="h-${id}">${bad ? `${ic("alert-circle", "ic-sm")}${esc(t("login.errorWrongField"))}` : help ? esc(t(help)) : ""}</p></div>`;
          })
          .join("")}${c.pw ? pwBlock("a", c.pw[0], c.pw[1], c.pw[2]) : ""}
        <div class="auth-act"><button class="btn btn-primary btn-block" type="submit" ${c.pw ? "data-pw-submit disabled" : ""}>${esc(t(c.submit))}</button>
        ${kind === "login" ? `<button class="btn btn-secondary btn-block" type="button" data-act="toast" data-v="${esc(t("login.passkeyBusy"))}">${ic("fingerprint")}${esc(t("login.passkey"))}</button>` : `<a class="btn btn-secondary btn-block" href="#/login">${ic("arrow-left")}${esc(t("recovery.backToLogin"))}</a>`}</div>
        <div class="auth-links">${kind === "login" ? `<a class="linkrow" href="#/reset">${ic("key")}${esc(t("login.forgot"))}</a><a class="linkrow" href="#/recovery">${ic("lifebuoy")}${esc(t("login.recovery"))}</a>` : ""}</div></form></main></div>`;
  }

  /* ---------- Rendering ---------- */
  function render() {
    stopAll();
    R = parse();
    const v = viewKey();
    applyLook();
    const app = $("#app");
    if (v === "auth") {
      app.className = "is-login";
      app.innerHTML = authView(R.p[0]);
      document.title = t(AUTH[R.p[0]].title) + " | HySocial M5";
      applyPwDemo();
      return;
    }
    const admin = v === "admin";
    app.className = admin ? "is-admin" : "";
    let main = "";
    if (admin) main = window.M5.admin.render(R.p[1] || "", R.p[2], R);
    else main = { home: () => startView("all"), feed: feedView, post: postView, notes: notesView, note: noteView, podcast: podcastView, more: moreView, search: searchView, collections: collectionsView, collection: collectionView }[v]();
    app.innerHTML = `${topbar()}${navHtml()}<main id="main" tabindex="-1">${main}</main>${admin ? "" : asideHtml()}`;
    document.title = "HySocial M5 Prototyp";
    if (!["home", "feed", "notes"].includes(v)) window.scrollTo(0, 0);
    if (["home", "feed", "notes"].includes(v)) initFeed();
    if (v === "podcast" && openEp) initPlayers();
    initPlayers();
    applyPwDemo();
    const open = R.q.get("open");
    if (open && !render.opened) {
      render.opened = true;
      setTimeout(() => ({ menu: () => ((S.menu = true), render(), 0), new: () => openNew(), speed: () => openSpeed("video"), search: () => openSearch(), share: () => openShare("wellen"), info: () => openInfo("nebel"), embed: () => openEmbed("waldweg"), compose: () => openComposer() })[open]?.(), 60);
    }
  }

  /* ---------- Feed: aktives Video, Ton, Tempo, Fortschritt ---------- */
  let io = null;
  let activeStage = null;
  let raf = 0;
  function initFeed() {
    const feed = $("#feed");
    if (!feed) return;
    const start = feed.dataset.start;
    const fb = () => $(".filterbar")?.offsetHeight || 0;
    if (start && $("#p-" + start)) feed.scrollTop = $("#p-" + start).offsetTop - fb();
    const ph = $("#ph");
    if (ph) new IntersectionObserver(([e]) => $(".topbar")?.classList.toggle("scrolled", !e.isIntersecting), { root: feed, threshold: 0 }).observe(ph);
    io = new IntersectionObserver(
      (es) => {
        es.forEach((e) => {
          const st = $(".stage", e.target);
          if (!st || !st.dataset.id) return;
          if (e.intersectionRatio >= 0.6) activate(st);
          else if (activeStage === st) deactivate();
        });
      },
      { root: feed, threshold: [0, 0.6, 1] },
    );
    $$(".post", feed).forEach((p) => io.observe(p));
    feed.addEventListener("keydown", feedKeys);
  }
  function activate(st) {
    if (activeStage && activeStage !== st) deactivate();
    activeStage = st;
    const v = $("video", st);
    v.muted = S.muted;
    v.playbackRate = SLOW * S.rate;
    if (!reduced()) v.play().then(() => setState(st, "playing"), () => setState(st, "idle"));
    v.onended = () => setState(st, "ended");
    cancelAnimationFrame(raf);
    const tick = () => {
      if (activeStage !== st) return;
      st.querySelector(".seek").style.setProperty("--p", v.duration ? v.currentTime / v.duration : 0);
      raf = requestAnimationFrame(tick);
    };
    tick();
  }
  function deactivate() {
    if (!activeStage) return;
    $("video", activeStage).pause();
    setState(activeStage, "paused");
    activeStage = null;
  }
  function setState(st, s) {
    st.dataset.state = s;
    const b = $('[data-act="vplay"]', st);
    if (b) {
      const label = s === "playing" ? t("reel.pause") : s === "ended" ? t("stream.replay") : t("reel.play");
      b.innerHTML = ic(s === "playing" ? "player-pause" : s === "ended" ? "refresh" : "player-play");
      b.setAttribute("aria-label", label);
      b.dataset.tip = label;
    }
    $(".big", st).innerHTML = ic(s === "ended" ? "refresh" : "player-play");
  }
  function syncSound() {
    $$(".stage video").forEach((v) => (v.muted = S.muted));
    $$('[data-act="vmute"]').forEach((b) => {
      const l = S.muted ? t("reel.unmute") : t("reel.mute");
      b.innerHTML = ic(S.muted ? "volume-off" : "volume");
      b.setAttribute("aria-label", l);
      b.dataset.tip = l;
    });
  }
  function syncRate() {
    $$(".stage video").forEach((v) => (v.playbackRate = SLOW * S.rate));
    $$('[data-scope="video"]').forEach((b) => {
      b.textContent = rateTxt(S.rate);
      b.setAttribute("aria-label", t("player.speedButton", { rate: rateTxt(S.rate) }));
      b.classList.toggle("ring", S.rate !== 1);
    });
    $$('[data-scope="audio"]').forEach((b) => {
      b.textContent = rateTxt(S.arate);
      b.setAttribute("aria-label", t("player.speedButton", { rate: rateTxt(S.arate) }));
      b.classList.toggle("ring", S.arate !== 1);
    });
    $$(".apl audio").forEach((a) => (a.playbackRate = S.arate));
  }
  function vplay(st) {
    const v = $("video", st);
    const s = st.dataset.state;
    if (s === "ended") v.currentTime = 0;
    if (s === "playing") {
      v.pause();
      setState(st, "paused");
    } else {
      activeStage = st;
      activate(st);
      v.muted = S.muted;
      v.play().then(() => setState(st, "playing"), () => {});
    }
  }
  function vtap(st) {
    const s = st.dataset.state;
    if (s !== "playing") return vplay(st);
    S.muted = !S.muted;
    syncSound();
    const big = $(".big", st);
    big.innerHTML = ic(S.muted ? "volume-off" : "volume");
    big.classList.add("flash");
    setTimeout(() => {
      big.classList.remove("flash");
      big.innerHTML = ic("player-play");
    }, 650);
    live(S.muted ? t("stream.soundOff") : t("stream.soundOn"));
  }
  function feedKeys(e) {
    if (e.target.closest("input,textarea,[role=slider]")) return;
    const k = e.key;
    const feed = $("#feed");
    const posts = $$(".post,.feedend", feed);
    const idx = () => {
      const y = feed.scrollTop + (feed.querySelector(".filterbar")?.offsetHeight || 0) + 8;
      let n = 0;
      posts.forEach((p, i) => p.offsetTop <= y && (n = i));
      return n;
    };
    const jump = (i) => {
      i = Math.max(0, Math.min(posts.length - 1, i));
      feed.scrollTo({ top: posts[i].offsetTop - (feed.querySelector(".filterbar")?.offsetHeight || 0), behavior: "auto" });
    };
    if (["ArrowDown", "j", "J", "PageDown"].includes(k)) (e.preventDefault(), jump(idx() + 1));
    else if (["ArrowUp", "k", "K", "PageUp"].includes(k)) (e.preventDefault(), jump(idx() - 1));
    else if (k === "Home") (e.preventDefault(), jump(0));
    else if (k === "End") (e.preventDefault(), jump(posts.length - 1));
    else if (k === "m" || k === "M") ((S.muted = !S.muted), syncSound());
    else if (k === ">" || k === "<") {
      const R = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
      S.rate = R[Math.max(0, Math.min(6, R.indexOf(S.rate) + (k === ">" ? 1 : -1)))];
      syncRate();
    } else if (k === " " && !e.target.closest("button,a") && activeStage) (e.preventDefault(), vplay(activeStage));
  }
  function seekDrag(el, getRatioCb) {
    const move = (e) => {
      const r = el.getBoundingClientRect();
      getRatioCb(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
    };
    el.addEventListener("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId);
      move(e);
      el.onpointermove = move;
    });
    el.addEventListener("pointerup", () => (el.onpointermove = null));
  }

  /* ---------- Podcast-Player ---------- */
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  function initPlayers() {
    $$(".apl").forEach((p) => {
      if (p.dataset.init) return;
      p.dataset.init = "1";
      const a = $("audio", p);
      const bar = $(".bar", p);
      const set = (st, msg = "") => {
        p.dataset.state = st;
        $(".msg", p).textContent = msg;
        const pl = $('[data-pa="play"]', p);
        const lab = st === "playing" ? t("reel.pause") : st === "ended" ? t("player.replay") : t("reel.play");
        pl.innerHTML = ic(st === "playing" ? "player-pause" : st === "ended" ? "refresh" : "player-play");
        pl.setAttribute("aria-label", lab);
        $('[data-pa="stop"]', p).disabled = a.currentTime === 0 && st !== "playing";
        $('[data-pa="fwd"]', p).disabled = st === "ended";
      };
      const sync = () => {
        const d = a.duration || 4;
        bar.style.setProperty("--p", a.currentTime / d);
        bar.setAttribute("aria-valuenow", Math.round((a.currentTime / d) * 100));
        bar.setAttribute("aria-valuetext", t("player.seekValue", { current: mmss(a.currentTime), total: mmss(d) }));
        $(".cur", p).textContent = mmss(a.currentTime);
        $('[data-pa="stop"]', p).disabled = a.currentTime === 0 && p.dataset.state !== "playing";
      };
      a.addEventListener("timeupdate", sync);
      a.addEventListener("ended", () => set("ended", t("player.ended")));
      a.addEventListener("error", () => set("error", t("player.loadError")));
      a.playbackRate = S.arate;
      p.addEventListener("click", (e) => {
        const b = e.target.closest("[data-pa]");
        if (!b) return;
        const k = b.dataset.pa;
        if (k === "play") {
          if (a.paused || a.ended) {
            $$(".apl audio").forEach((o) => o !== a && o.pause());
            if (a.ended) a.currentTime = 0;
            set("loading", t("player.loading"));
            a.playbackRate = S.arate;
            a.play().then(() => set("playing"), () => set("error", t("player.loadError")));
          } else {
            a.pause();
            set("paused");
          }
        } else if (k === "stop") {
          a.pause();
          a.currentTime = 0;
          set("idle", t("player.stopped"));
          sync();
        } else if (k === "back") (a.currentTime = Math.max(0, a.currentTime - 15), sync());
        else if (k === "fwd") (a.currentTime = Math.min(a.duration || 4, a.currentTime + 30), sync());
      });
      seekDrag(bar, (r) => ((a.currentTime = r * (a.duration || 4)), sync()));
      bar.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight") ((a.currentTime += 1), sync());
        if (e.key === "ArrowLeft") ((a.currentTime = Math.max(0, a.currentTime - 1)), sync());
      });
      set("idle");
    });
    $$(".stage .seek").forEach((s) => {
      if (s.dataset.init) return;
      s.dataset.init = "1";
      seekDrag(s, (r) => {
        const v = $("video", s.parentElement);
        if (v.duration) v.currentTime = r * v.duration;
        s.style.setProperty("--p", r);
      });
    });
  }
  function stopAll() {
    cancelAnimationFrame(raf);
    activeStage = null;
    io?.disconnect();
    $$("audio,video").forEach((m) => m.pause());
  }

  /* ---------- Sheets ---------- */
  let opener = null;
  function sheet(html, { wide = false, cls = "" } = {}) {
    let d = $("#dlg");
    if (d) d.remove();
    d = document.createElement("dialog");
    d.id = "dlg";
    d.className = "sheet " + (wide ? "wide " : "") + cls;
    d.innerHTML = `<div class="grab" aria-hidden="true"></div><div class="sheet-in">${html}</div>`;
    document.body.appendChild(d);
    d.addEventListener("click", (e) => e.target === d && d.close());
    const grab = $(".grab", d);
    let y0 = 0, t0 = 0, dy = 0;
    grab.style.touchAction = "none";
    grab.addEventListener("pointerdown", (e) => ((y0 = e.clientY), (t0 = e.timeStamp), (dy = 0), grab.setPointerCapture(e.pointerId), (d.style.transition = "none")));
    grab.addEventListener("pointermove", (e) => {
      if (!y0) return;
      dy = Math.max(0, e.clientY - y0);
      d.style.transform = `translateY(${dy}px)`;
    });
    grab.addEventListener("pointerup", (e) => {
      if (!y0) return;
      const v = dy / Math.max(1, e.timeStamp - t0);
      y0 = 0;
      d.style.transition = "transform var(--dur-base) var(--ease-out)";
      if (dy > 96 || v > 0.5) {
        d.style.transform = "translateY(100%)";
        setTimeout(() => d.close(), 160);
      } else d.style.transform = "";
    });
    d.addEventListener("close", () => {
      d.remove();
      opener?.isConnected && opener.focus();
    });
    d.showModal();
    return d;
  }
  const head = (title) => `<div class="sheet-h"><h2>${esc(title)}</h2><button class="iconbtn" type="button" data-act="close" aria-label="${esc(t("shell.close"))}">${ic("x")}</button></div>`;
  function openInfo(id) {
    const it = byId(id);
    sheet(`${head(t("stream.infoTitle"))}<h3 class="post-title">${esc(it.title)}</h3>${it.desc ? `<p class="post-desc" style="margin-top:var(--space-2)">${esc(it.desc)}</p>` : ""}${tagsHtml(it)}<p class="muted xs" style="margin-top:var(--space-2)">${esc(t("media.publishedOn", { date: fmtLong(it.date) }))}</p>${["video", "reel"].includes(it.type) ? `<p class="muted xs">${esc(t("stream.noCaptions"))}</p>` : ""}`);
  }
  function openShare(id) {
    const it = byId(id);
    const url = "https://stille-stunde.example/" + (it ? "feed/" + id : "");
    sheet(`${head(t("shareSheet.title"))}<div class="stack4">${it && it.type !== "note" ? `<div><span class="lbl-t">${esc(t("poster.ogPreview"))}</span><div class="ogprev">${it.type === "podcast" ? `<img src="${coverOf(it)}" alt="" />` : mediaEl(it)}</div></div>` : ""}<div class="field"><label for="shl">${esc(t("shareSheet.linkLabel"))}</label><input class="input" id="shl" readonly value="${url}" style="font-family:var(--font-mono);font-size:var(--text-sm)" /></div>
      <div class="sharerow"><button class="btn btn-primary" type="button" data-act="copy" data-v="${url}">${ic("copy")}${esc(t("shareSheet.copyLink"))}</button><button class="btn btn-secondary" type="button" data-act="toast" data-v="${esc(t("shareSheet.systemShare"))}">${ic("share-3")}${esc(t("shareSheet.systemShare"))}</button></div>${it && it.type !== "note" ? `<button class="btn btn-secondary btn-block" type="button" data-act="embed" data-id="${id}" ${it.vis !== "public" ? "disabled" : ""}>${ic("code")}${esc(t("embed.button"))}</button>${it.vis !== "public" ? `<p class="help">${esc(t("embed.blockedShort"))}</p>` : ""}` : ""}<p class="help" role="status" id="shs"></p></div>`);
  }
  const EMB = { size: 1 };
  function embedDims(it, k) {
    const w = [[480, 270], [640, 360], [800, 450]][k];
    if (it.type === "reel") return [[270, 480], [360, 640], [450, 800]][k];
    if (it.type === "podcast") return [w[0], 152];
    if (it.type === "image") return [w[0], Math.round(w[0] / (it.ar || 4 / 3))];
    return w;
  }
  function openEmbed(id) {
    const it = byId(id);
    const [w, h] = embedDims(it, EMB.size);
    const code = `<iframe src="https://stille-stunde.example/embed/${id}" width="${w}" height="${h}" title="${esc(it.title)}" allow="fullscreen" allowfullscreen loading="lazy" style="border:0;max-width:100%"></iframe>`;
    const portrait = it.type === "reel";
    sheet(`${head(t("embed.title"))}<div class="stack4"><p class="help">${esc(t("embed.intro"))}</p>
      <div class="field"><span class="lbl-t">${esc(t("embed.sizeLabel"))}</span><div class="seg" role="group" aria-label="${esc(t("embed.sizeLabel"))}">${["embed.sizeSmall", "embed.sizeMedium", "embed.sizeLarge"].map((k, n) => `<button type="button" data-act="esize" data-id="${id}" data-v="${n}" aria-pressed="${EMB.size === n}">${esc(t(k))}</button>`).join("")}</div></div>
      <div class="field"><label for="emb">${esc(t("embed.codeLabel"))}</label><textarea class="input" id="emb" readonly rows="4" style="font-family:var(--font-mono);font-size:var(--text-sm)">${esc(code)}</textarea></div>
      <button class="btn btn-primary btn-block" type="button" data-act="copy-embed">${ic("copy")}${esc(t("embed.copy"))}</button>
      <div><span class="lbl-t">${esc(t("embed.preview"))}</span><div class="embprev" style="aspect-ratio:${w}/${h};${portrait ? "height:14rem" : "width:min(100%,20rem)"}">${it.type === "podcast" ? `${ic("microphone")}` : mediaEl(it)}</div><p class="help" style="margin-top:var(--space-1)">${esc(t("embed.previewNote", { w, h }))}</p></div>
      <div class="notice">${ic("info-circle")}<span>${esc(t("embed.blocked"))} ${esc(t("embed.policyHint"))}</span></div><p class="help">${esc(t("embed.ratioNote"))}</p></div>`, { wide: true });
  }
  function openNew() {
    sheet(`${head(t("newSheet.title"))}${[
      ["photo-up", "newSheet.media", "newSheet.mediaHelp", "#/admin/upload"],
      ["message-circle", "newSheet.note", "newSheet.noteHelp", "compose"],
      ["microphone", "newSheet.podcast", "newSheet.podcastHelp", "#/admin/upload?type=podcast"],
    ]
      .map(([i, a, b, h]) => `<button class="newrow" type="button" ${h === "compose" && !S.types.note ? 'aria-disabled="true" style="opacity:.6"' : ""} data-act="${h === "compose" && !S.types.note ? "noop" : "newgo"}" data-v="${h}"><span class="ico">${ic(i)}</span><span><b>${esc(t(a))}</b><small>${esc(h === "compose" && !S.types.note ? t("newSheet.noteOff") : t(b))}</small></span>${ic("chevron-right")}</button>`)
      .join("")}`);
  }
  function openSpeed(scope) {
    const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    const cur = scope === "audio" ? S.arate : S.rate;
    const d = sheet(`${head(t("player.speedTitle"))}<div class="speedsl"><output class="speedval" id="spv" for="spd" aria-live="polite">${rateTxt(cur)}</output>
      <input class="range" id="spd" type="range" min="0" max="6" step="1" value="${Math.max(0, RATES.indexOf(cur))}" style="--p:${Math.max(0, RATES.indexOf(cur)) / 6}" aria-label="${esc(t("player.speedTitle"))}" aria-valuetext="${rateTxt(cur)}" />
      <div class="speedticks" aria-hidden="true">${RATES.map((r) => `<span${r === cur ? ' class="on"' : ""}>${r === 1 ? rateTxt(r) : ""}${r === 0.5 || r === 2 ? rateTxt(r) : ""}</span>`).join("")}</div></div>`, {});
    const sl = d.querySelector("#spd");
    sl.addEventListener("input", () => {
      const r = RATES[Number(sl.value)];
      scope === "audio" ? (S.arate = r) : (S.rate = r);
      sl.style.setProperty("--p", Number(sl.value) / 6);
      sl.setAttribute("aria-valuetext", rateTxt(r));
      d.querySelector("#spv").textContent = rateTxt(r);
      d.querySelectorAll(".speedticks span").forEach((x, k) => x.classList.toggle("on", k === Number(sl.value)));
      syncRate();
    });
  }
  function openComposer(id) {
    const it = id ? byId(id) : null;
    const vis = it ? it.vis : "public";
    const d = sheet(`${head(t(it ? "composer.editTitle" : "composer.title"))}<div class="stack4"><div class="field"><label for="cn">${esc(t("composer.fieldLabel"))}</label><textarea class="input" id="cn" maxlength="260" placeholder="${esc(t("composer.placeholder"))}" aria-describedby="cc">${esc(it ? it.text : "")}</textarea><div class="mcount" id="cc">0 / 200</div></div>
      <div class="field"><span class="lbl-t">${esc(t("composer.visibilityLegend"))}</span><div class="seg" role="group" aria-label="${esc(t("composer.visibilityLegend"))}">${[["public", "world"], ["unlisted", "link"], ["private", "lock"]].map(([v, i2]) => `<button type="button" data-act="vis" aria-pressed="${v === vis}">${ic(i2)}${esc(t("visibility." + v))}</button>`).join("")}</div></div>
      <button class="btn btn-primary btn-block" type="button" data-act="publish" disabled>${esc(t(it ? "composer.save" : "composer.publish"))}</button></div>`);
    const ta = $("#cn", d);
    const upd = () => {
      const n = [...ta.value.trim()].length;
      const c = $("#cc", d);
      c.textContent = `${n} / 200`;
      c.className = "mcount " + (n > 200 ? "bad" : n >= 180 ? "warn" : "");
      $('[data-act="publish"]', d).disabled = n === 0 || n > 200;
    };
    ta.addEventListener("input", upd);
    upd();
    ta.focus();
  }
  function openSearch() {
    let d = $("#sov");
    d?.remove();
    d = document.createElement("dialog");
    d.id = "sov";
    d.className = "searchov";
    d.setAttribute("aria-label", t("search.title"));
    d.innerHTML = `<form class="top" role="search" data-form="search"><div class="input-wrap" style="flex:1">${ic("search")}<input class="input" id="qm" type="search" name="q" placeholder="${esc(t("topbar.searchPlaceholder"))}" aria-label="${esc(t("search.label"))}" enterkeyhint="search" autocomplete="off" /></div><button class="iconbtn" type="button" data-act="close-search" aria-label="${esc(t("shell.close"))}">${ic("x")}</button></form>
      <div class="body"><h2 class="h-sec" style="margin-top:0">${ic("history")}${esc(t("search.recentTitle"))}</h2><div class="recent">${["wellen", "kaffee", "herbst"].map((w) => `<button type="button" data-act="searchq" data-v="${w}">${ic("search")}${w}</button>`).join("")}</div>
      <h2 class="h-sec">${ic("tag")}${esc(t("shell.tagsHeading"))}</h2><div class="tags">${TAGS.map((g) => `<a class="tag" href="#/search?q=${g}" data-act="close-search">#${g}</a>`).join("")}</div></div>`;
    document.body.appendChild(d);
    d.showModal();
    $("#qm", d).focus();
  }

  /* ---------- Tooltip (eine Instanz, 350 ms Hover, sofort bei Tastaturfokus) ---------- */
  let tipEl = null;
  let tipTimer = 0;
  let lastTip = 0;
  function showTip(el, now) {
    hideTip();
    const txt = el.dataset.tip;
    if (!txt) return;
    tipTimer = setTimeout(
      () => {
        tipEl = document.createElement("div");
        tipEl.className = "tip";
        tipEl.setAttribute("role", "tooltip");
        tipEl.textContent = txt;
        document.body.appendChild(tipEl);
        const r = el.getBoundingClientRect();
        const w = tipEl.offsetWidth;
        tipEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
        const below = r.bottom + 8 + tipEl.offsetHeight < innerHeight;
        tipEl.style.top = (below ? r.bottom + 8 : r.top - tipEl.offsetHeight - 8) + "px";
        if (Date.now() - lastTip < 600) tipEl.style.animation = "none";
      },
      now || Date.now() - lastTip < 600 ? 0 : 350,
    );
  }
  function hideTip() {
    clearTimeout(tipTimer);
    if (tipEl) (tipEl.remove(), (tipEl = null), (lastTip = Date.now()));
  }

  /* ---------- Events ---------- */
  function onClick(e) {
    const el = e.target.closest("[data-act]");
    if (!el) {
      if (S.menu && !e.target.closest(".pophost")) ((S.menu = false), render());
      return;
    }
    const a = el.dataset.act;
    const v = el.dataset.v;
    opener = el;
    hideTip();
    const A = {
      acct: () => ((S.menu = !S.menu), render(), $(".acct,.pophost .iconbtn")?.focus()),
      lang: () => ((S.lang = v), render()),
      theme: () => ((S.theme = v), render()),
      logout: () => ((S.owner = false), (S.menu = false), (location.hash = "#/"), render(), toast(t("login.loggedOut"))),
      new: () => ((S.menu = false), render(), openNew()),
      newgo: () => {
        $("#dlg")?.close();
        v === "compose" ? setTimeout(openComposer, 30) : go(v);
      },
      close: () => $("#dlg")?.close(),
      "close-search": () => $("#sov")?.close(),
      "search-open": () => openSearch(),
      searchq: () => ($("#sov")?.close(), go("#/search?q=" + v)),
      ffilter: () => go(v === "all" ? "#/" : "#/feed/" + v),
      embed: () => openEmbed(el.dataset.id),
      esize: () => ((EMB.size = Number(v)), openEmbed(el.dataset.id)),
      "copy-embed": () => (navigator.clipboard?.writeText($("#emb").value).catch(() => {}), toast(t("embed.copied"))),
      vfull: () => {
        const st = el.closest(".stage");
        document.fullscreenElement ? document.exitFullscreen() : st.requestFullscreen?.().catch(() => toast(t("stream.fullscreen")));
      },
      stype: () => ((searchType = v), render()),
      share: () => openShare(el.dataset.id),
      info: () => openInfo(el.dataset.id),
      compose: () => openComposer(el.dataset.id),
      speed: () => openSpeed(el.dataset.scope),
      setrate: () => {
        const r = Number(v);
        el.dataset.scope === "audio" ? (S.arate = r) : (S.rate = r);
        $$(".speedgrid button").forEach((b) => b.setAttribute("aria-pressed", String(b === el)));
        syncRate();
        live(t("player.speedChanged", { rate: rateTxt(r) }));
        setTimeout(() => $("#dlg")?.close(), 180);
      },
      vplay: () => vplay(el.closest(".stage")),
      vtap: () => vtap(el.closest(".stage")),
      vmute: () => ((S.muted = !S.muted), syncSound()),
      openep: () => ((openEp = openEp === el.dataset.id ? "" : el.dataset.id), render(), openEp && $(`#ep-${openEp} [data-pa="play"]`)?.focus()),
      ftop: () => $("#feed").scrollTo({ top: 0, behavior: "auto" }),
      fnext: () => $("#feed").scrollBy({ top: $("#feed").clientHeight * 0.8, behavior: reduced() ? "auto" : "smooth" }),
      fprev: () => $("#feed").scrollBy({ top: -$("#feed").clientHeight * 0.8, behavior: reduced() ? "auto" : "smooth" }),
      copy: () => {
        navigator.clipboard?.writeText(v).catch(() => {});
        const s = $("#shs");
        if (s) s.textContent = t("shareSheet.copied");
        toast(t("shareSheet.copied"));
      },
      toast: () => toast(v),
      vis: () => $$(".seg button", el.parentElement).forEach((b) => b.setAttribute("aria-pressed", String(b === el))),
      publish: () => ($("#dlg")?.close(), toast(t("composer.published"))),
      pweye: () => {
        const i = $("#" + el.dataset.for);
        const on = i.type === "password";
        i.type = on ? "text" : "password";
        const l = t(on ? "pw.hide" : "pw.show");
        el.setAttribute("aria-pressed", String(on));
        el.setAttribute("aria-label", l);
        el.dataset.tip = l;
        el.innerHTML = ic(on ? "eye-off" : "eye");
      },
      showpw: () => {
        const i = $("#pw");
        i.type = i.type === "password" ? "text" : "password";
        el.innerHTML = ic(i.type === "password" ? "eye" : "eye-off");
      },
    }[a];
    if (A) A();
    else window.M5.admin?.act?.(a, el, v);
  }
  function onSubmit(e) {
    const f = e.target.closest("[data-form]");
    if (!f) return;
    e.preventDefault();
    if (f.dataset.form === "search") {
      const q = new FormData(f).get("q").toString().trim();
      $("#sov")?.close();
      go("#/search?q=" + encodeURIComponent(q));
    } else if (f.dataset.form === "login") {
      const btn = $('[type="submit"]', f);
      if ($("[data-pw]")) {
        toast(t("account.passwordChanged"));
        return;
      }
      if (!$("#pw")) {
        toast(t("login.passkeyBusy"));
        return;
      }
      if (!$("#em").value || !$("#pw").value) {
        toast(t("errors.required"));
        return;
      }
      btn.setAttribute("aria-busy", "true");
      btn.textContent = t("login.submitting");
      setTimeout(() => ((S.owner = true), go("#/admin")), 700);
    } else window.M5.admin?.submit?.(f);
  }
  document.addEventListener("fullscreenchange", () => $$('[data-act="vfull"]').forEach((b) => { const on = !!document.fullscreenElement; const l = on ? t("stream.fullscreenExit") : t("stream.fullscreen"); b.innerHTML = ic(on ? "minimize" : "maximize"); b.setAttribute("aria-label", l); b.dataset.tip = l; }));
  document.addEventListener("input", (e) => {
    const r = e.target.closest?.("[data-pw-root]");
    if (r) updatePw(r);
  });
  document.addEventListener("click", onClick);
  document.addEventListener("submit", onSubmit);
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse") return;
    const el = e.target.closest("[data-tip]");
    el ? showTip(el) : hideTip();
  });
  document.addEventListener("focusin", (e) => {
    if (e.target.matches?.("[data-tip]:focus-visible")) showTip(e.target, true);
  });
  document.addEventListener("focusout", hideTip);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideTip();
      if (S.menu) ((S.menu = false), render(), $(".acct,.pophost .iconbtn")?.focus());
    }
    if (e.key === "/" && !e.target.closest("input,textarea,select") && !isAdmin() && !$("dialog[open]")) {
      e.preventDefault();
      const q = $("#q");
      q && q.offsetParent ? q.focus() : openSearch();
    }
  });
  window.addEventListener("hashchange", () => {
    S.menu = false;
    render();
  });
  document.addEventListener("input", (e) => e.target.id === "q" && !e.target.value && false);
  window.M5 = { POSTERS, posterOf, setPoster: (id, src) => (src ? (POSTERS[id] = src) : delete POSTERS[id]), pwBlock, cardHref, fmtDT, openEmbed, mediaEl, S, t, esc, ic, ITEMS, PODCAST, COLLECTIONS, MEDIA, fmtDate, fmtLong, typeName, TYPEICON, thumb, coverOf, byId, toast, live, rateTxt, openNew, openComposer, sheet, head, render, go, segLang, segTheme, NAME, OWNER, FILTERS, filterSeg, admin: null };
  window.addEventListener("DOMContentLoaded", () => {
    applyLook();
    render();
  });
  if (document.readyState !== "loading") (applyLook(), render());
})();
