/* HySocial M4 Prototyp. Reines JS ohne Abhängigkeiten, Texte aus copy.js (aus copy.de.json erzeugt).
   Die Demo-Clips sind unter 1 s lang; zur Ansicht läuft die Wiedergabe mit 0,2-facher Geschwindigkeit
   (nur Prototyp, mit ?real=1 in Originalgeschwindigkeit). Die Demo-Folgen sind 3 bis 4 s lang (Zeit und Sprünge
   um 15 und 30 s klemmen deshalb an den Grenzen). */
(() => {
  "use strict";
  const MEDIA = "../../../demo/media/";
  const SLOW = /[?&]real=1/.test(location.search) ? 1 : 0.2;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const t = (k, v = {}) => (window.COPY[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? "");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const ic = (n, cls = "") => `<svg class="ic ${cls}" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`;
  const NAME = "Mara Lindner";
  const BIO = "Bilder, Reels und kleine Gedanken aus dem Alltag. Ohne Zähler, ohne Algorithmus.";
  const AVATAR = MEDIA + "cover-show.jpg";

  /* ---------- Daten (neueste zuerst) ---------- */
  const D = (d) => new Date(2026, 10, d, 9, 0);
  const ITEMS = [
    { id: "wellen", type: "reel", title: "Wellen am Abend", desc: "Das Meer kurz vor Sonnenuntergang. Ohne Filter, nur Geduld und ein ruhiges Handgelenk.", tags: ["meer", "abend"], src: "reel-wellen.mp4", dur: "0:23", date: D(24) },
    { id: "n-wecker", type: "note", text: "Heute zum ersten Mal seit Wochen ohne Wecker aufgewacht. Der Kaffee schmeckt nach Ruhe.", date: D(24), vis: "public" },
    { id: "altstadt", type: "image", title: "Altstadt im Regen", desc: "Pflastersteine, Schirme und ein Fenster, das warm leuchtet.", tags: ["regen", "stadt"], src: "bild-altstadt-regen.jpg", date: D(23) },
    { id: "waldweg", type: "video", title: "Waldweg im Herbst", desc: "Ein Spaziergang ohne Ziel. Der Boden raschelt, das Licht kommt schräg durch die Bäume und bleibt in den Blättern hängen.", tags: ["herbst", "wald"], src: "video-waldweg.mp4", dur: "1:42", date: D(22) },
    { id: "folge-2", type: "podcast", title: "Folge 2: Langsam arbeiten", desc: "Warum weniger Beiträge oft mehr sind.", tags: ["podcast"], src: "folge-2.mp3", cover: "cover-folge.jpg", dur: "0:03", date: D(21) },
    { id: "kaffee-bild", type: "image", title: "Kaffee am Fenster", desc: "Der erste Schluck, wenn noch niemand wach ist.", tags: ["kaffee"], src: "bild-kaffee-fenster.jpg", date: D(20) },
    { id: "wolken", type: "reel", title: "Wolken ziehen", desc: "Zehn Minuten Himmel, auf eine Handvoll Sekunden gebracht.", tags: ["himmel"], src: "reel-wolken.mp4", dur: "0:17", date: D(19) },
    { id: "n-langsam", type: "note", text: "Kurz notiert: Wer langsamer arbeitet, bemerkt mehr.", date: D(18), vis: "public" },
    { id: "bergpfad", type: "image", title: "Bergpfad", desc: "Der letzte Anstieg vor der Hütte. Die Beine waren sich nicht einig, der Kopf schon.", tags: ["berge"], src: "bild-bergpfad.jpg", date: D(17) },
    { id: "zugfahrt", type: "video", title: "Zugfahrt nach Norden", desc: "Vier Stunden Fenster, zusammengeschnitten.", tags: ["bahn", "reisen"], src: "video-zugfahrt.mp4", dur: "2:05", date: D(16) },
    { id: "reel-kaffee", type: "reel", title: "Kaffee, langsam", desc: "Aufgießen, warten, riechen. Mehr passiert hier nicht.", tags: ["kaffee"], src: "reel-kaffee.mp4", dur: "0:31", date: D(15) },
    { id: "n-strassenbahn", type: "note", text: "Straßenbahn, Regen, ein Gespräch über nichts. Genau so mag ich Donnerstage. Äpfel, Öl, Übermut, Straße: alles passt hinein.", date: D(14), vis: "public" },
    { id: "nebel", type: "image", title: "Morgennebel", desc: "Um sieben sieht das Tal aus wie ein Gedanke, den man gleich vergisst.", tags: ["morgen"], src: "bild-morgennebel.jpg", date: D(13) },
    { id: "folge-1", type: "podcast", title: "Folge 1: Warum ich das hier mache", desc: "Eine eigene Seite statt vieler fremder Konten.", tags: ["podcast"], src: "folge-1.mp3", cover: null, dur: "0:04", date: D(12) }, // ohne eigenes Cover: Fallback auf das Podcast-Cover
    { id: "laub", type: "image", title: "Herbstlaub", desc: "", tags: ["herbst"], src: "bild-herbstlaub.jpg", date: D(11) },
    { id: "n-lang", type: "note", text: "Ich habe lange gedacht, ein guter Beitrag müsse laut sein. Inzwischen glaube ich: auffindbar und ehrlich reicht. Wenn ihn dann jemand sieht, gut. Wenn nicht, liegt er trotzdem da.", date: D(10), vis: "public" },
    { id: "markt", type: "image", title: "Nachtmarkt", desc: "Lichterketten und der Geruch von gebrannten Mandeln.", tags: ["nacht", "markt"], src: "bild-nachtmarkt.jpg", date: D(9) },
    { id: "werkbank", type: "image", title: "Werkbank", desc: "Alles hat seinen Platz, bis das nächste Projekt anfängt.", tags: ["werkbank"], src: "bild-werkbank.jpg", date: D(8) },
  ];
  // Der Podcast hat genau ein Cover (1:1). Folgen ohne eigenes Cover erben es (it.cover ?? PODCAST.cover).
  const PODCAST = { id: "podcast", title: "Langsam gedacht", desc: "Ein Podcast über ruhiges Arbeiten und eigene Wege. Neue Folgen, wenn sie fertig sind.", cover: "cover-show.jpg" };
  const COLLECTIONS = ["Stille Stunde", "Herbst 2026", "Unterwegs"];
  const TAGS = ["meer", "abend", "herbst", "kaffee", "bahn", "markt", "werkbank"];

  /* ---------- Zustand ---------- */
  const store = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const saved = (() => {
    try {
      return JSON.parse(store?.getItem("hy-m4") || "{}");
    } catch {
      return {};
    }
  })();
  const S = Object.assign(
    { theme: "system", skin: "standard", notes: true, autoplay: true, owner: false, simRM: false, simSave: false, simAudioErr: false, simSlow: false },
    saved,
    // Ton und Tempo werden nie gespeichert (Datenschutz, gilt bis zum Neuladen); Video/Reel und Podcast haben je ein eigenes Tempo
    { muted: true, soundTouched: false, homeFilter: "all", feedFilter: "all", rate: 1, arate: 1 },
  );
  const persist = () => {
    try {
      store?.setItem("hy-m4", JSON.stringify({ theme: S.theme, skin: S.skin, notes: S.notes, autoplay: S.autoplay, owner: S.owner, simRM: S.simRM, simSave: S.simSave, simAudioErr: S.simAudioErr, simSlow: S.simSlow }));
    } catch {}
  };
  const root = document.documentElement;
  const reduced = () => S.simRM || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canAuto = () => S.autoplay && !reduced() && !S.simSave && !navigator.connection?.saveData;
  function applyLook() {
    S.theme === "system" ? root.removeAttribute("data-theme") : root.setAttribute("data-theme", S.theme);
    root.setAttribute("data-skin", S.skin);
    root.classList.toggle("rm", S.simRM);
  }
  const fmtDate = (d) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short" }).format(d);
  const fmtLong = (d) => new Intl.DateTimeFormat("de-DE", { dateStyle: "long" }).format(d);
  const typeName = (ty) => ({ image: t("media.typeImage"), reel: t("media.typeReel"), video: t("media.typeVideo"), podcast: t("media.typePodcast"), note: t("stream.noteLabel") })[ty];
  const visible = (it) => it.type !== "note" || (S.notes && (it.vis === "public" || S.owner));
  const byId = (id) => ITEMS.find((i) => i.id === id);
  const live = (msg) => {
    const l = $("#live");
    l.textContent = "";
    requestAnimationFrame(() => (l.textContent = msg));
  };
  let toastTimer = 0;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3500);
  }

  /* ---------- Router ---------- */
  let view = "home";
  function parse() {
    const p = (location.hash.replace(/^#\/?/, "") || "").split("/").filter(Boolean);
    if (p[0] === "admin" && S.owner) return { view: "admin", sub: p[1] || "media" };
    if (p[0] === "feed") return { view: "feed", id: p[1] };
    if (p[0] === "notes") return S.notes ? { view: "notes" } : { view: "home" };
    if (p[0] === "n") return S.notes && byId(p[1]) ? { view: "note", id: p[1] } : { view: "home" };
    if (p[0] === "podcast") return { view: "podcast", id: p[1] };
    if (p[0] === "more") return { view: "more" };
    return { view: "home" };
  }
  function route() {
    const r = parse();
    const prev = view;
    view = r.view;
    $$(".view").forEach((v) => {
      v.hidden = v.id !== "view-" + view;
      if (v.hidden && v.id !== "view-feed") v.innerHTML = "";
    });
    if (view !== "feed") $("#feed").innerHTML = "";
    stopAudio();
    document.body.classList.toggle("is-admin", view === "admin");
    if (prev === "feed" && view !== "feed") deactivate();
    renderNav();
    renderAside();
    ({ home: renderHome, feed: () => renderFeedView(r.id), notes: renderNotes, note: () => renderNote(r.id), podcast: () => renderPodcast(r.id), more: renderMore, admin: () => renderAdmin(r.sub) })[view]();
    if (view !== "feed") window.scrollTo(0, 0);
    document.title = "HySocial M4 Prototyp";
  }
  const nav = (h) => (location.hash = h);

  /* ---------- Navigation ---------- */
  function renderNav() {
    const el = $("#nav");
    el.classList.toggle("on-media", view === "feed");
    if (view === "admin") {
      const cur = parse().sub;
      const it = (sub, label, icon) => `<a class="nav-item" href="#/admin/${sub}" ${cur === sub ? 'aria-current="page"' : ""}><span class="nav-ic">${ic(icon)}</span><span>${esc(label)}</span></a>`;
      el.setAttribute("aria-label", t("adminBar.label"));
      el.innerHTML = `<div class="nav-brand">${esc(t("adminBar.label"))}</div>${it("media", t("adminBar.media"), "photo")}${it("collections", t("adminBar.collections"), "grid")}<div class="nav-plus"><button type="button" id="plus" aria-label="${esc(t("adminBar.new"))}">${ic("plus")}<span class="plus-label">${esc(t("adminBar.new"))}</span></button></div>${it("share", t("adminBar.share"), "share")}${it("more", t("adminBar.more"), "menu")}`;
      $("#plus").onclick = (e) => openNew(e.currentTarget);
      return;
    }
    const tabs = [
      ["home", "#/", t("shell.tabHome"), "home"],
      ["feed", lastFeed ? "#/feed/" + lastFeed : "#/feed", t("shell.tabFeed"), "play"],
      ...(S.notes ? [["notes", "#/notes", t("shell.tabNotes"), "note"]] : []),
      ["more", "#/more", t("shell.tabMore"), "menu"],
    ];
    const cur = view === "note" ? "notes" : view === "podcast" ? "home" : view;
    el.setAttribute("aria-label", t("shell.navLabel"));
    el.innerHTML =
      `<div class="nav-brand">${esc(NAME)}</div>` +
      tabs.map(([k, h, l, i]) => `<a class="nav-item" href="${h}" ${cur === k ? 'aria-current="page"' : ""}><span class="nav-ic">${ic(i)}</span><span>${esc(l)}</span></a>`).join("") +
      `<div class="nav-foot">${esc(t("home.footerNote"))}</div>`;
  }
  function renderAside() {
    $("#aside").innerHTML = `<section><h2>${esc(t("shell.aboutHeading"))}</h2><p>${esc(BIO)}</p></section>
      <section><h2>${esc(t("shell.collectionsHeading"))}</h2><ul>${COLLECTIONS.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></section>
      <section><h2>${esc(t("shell.tagsHeading"))}</h2><ul class="tags-inline">${TAGS.map((g) => `<li><span class="muted">#${esc(g)}</span></li>`).join("")}</ul></section>`;
  }

  /* ---------- Start: Profil, Chips, Mosaik ---------- */
  // Symbole nur aus Tabler (outline). Inaktive Chips zeigen nur das Symbol, der aktive Symbol und Wort.
  const CHIP_IC = { all: "grid", image: "photo", reel: "movie", reels: "movie", video: "video", videos: "video", podcast: "mic", note: "note" };
  function chipsHtml(items, cur, label) {
    return `<div class="chips" role="group" aria-label="${esc(label)}">${items.map(([k, l]) => `<button type="button" class="chip" data-k="${k}" data-tip="${esc(l)}" aria-label="${esc(l)}" aria-pressed="${k === cur}">${ic(CHIP_IC[k])}<span class="chip-l">${esc(l)}</span></button>`).join("")}</div>`;
  }
  const homeChips = () => [["all", t("mosaic.chipAll")], ["image", t("mosaic.chipImages")], ["reel", t("mosaic.chipReels")], ["video", t("mosaic.chipVideos")], ["podcast", t("mosaic.chipPodcasts")], ...(S.notes ? [["note", t("mosaic.chipNotes")]] : [])];

  /* Tooltip: ein gemeinsames Element, bei Maus-Hover (nach 350 ms) und Tastaturfokus, Escape schließt (WCAG 1.4.13) */
  const tip = $("#tip");
  let tipTimer = 0;
  let tipHideT = 0;
  let tipWarm = false;
  let tipWarmT = 0;
  let tipOff = null;
  function showTip(c) {
    if (c.getAttribute("aria-pressed") === "true" || tipOff === c) return;
    clearTimeout(tipHideT);
    tip.textContent = c.dataset.tip;
    tip.classList.toggle("on-media", !!c.closest(".on-media"));
    tip.classList.toggle("warm", tipWarm); // zweiter Tooltip direkt nach dem ersten: ohne Animation
    const r = c.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
    tip.style.top = r.bottom - 2 + "px";
    tip.classList.add("show");
  }
  function hideTip(delay = 0) {
    clearTimeout(tipTimer);
    clearTimeout(tipHideT);
    tipHideT = setTimeout(() => {
      if (!tip.classList.contains("show")) return;
      tip.classList.remove("show");
      tipWarm = true;
      clearTimeout(tipWarmT);
      tipWarmT = setTimeout(() => (tipWarm = false), 600);
    }, delay);
  }
  const chipOf = (e) => e.target.closest?.(".chip");
  document.addEventListener("pointerover", (e) => {
    const c = chipOf(e);
    if (!c || e.pointerType !== "mouse") return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => showTip(c), tipWarm ? 0 : 350);
  });
  document.addEventListener("pointerout", (e) => {
    const c = chipOf(e);
    if (!c || e.pointerType !== "mouse") return;
    if (tipOff === c) tipOff = null;
    hideTip(120);
  });
  document.addEventListener("focusin", (e) => {
    const c = chipOf(e);
    if (c?.matches(":focus-visible")) showTip(c);
  });
  document.addEventListener("focusout", (e) => {
    if (chipOf(e)) {
      tipOff = null;
      hideTip();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && tip.classList.contains("show")) {
      tipOff = document.activeElement.closest?.(".chip") || null;
      hideTip();
    }
  });
  document.addEventListener("click", (e) => chipOf(e) && hideTip());
  tip.addEventListener("pointerenter", () => clearTimeout(tipHideT));
  tip.addEventListener("pointerleave", () => hideTip(100));
  document.addEventListener("scroll", () => hideTip(), { capture: true, passive: true });

  // Seitenverhältnis je Typ, strikt: Reel 9:16, Video 16:9, Bild und Podcast 1:1, Gedanke 1:1 oder 2:1
  const ratioOf = (it) => ({ image: 1, podcast: 1, reel: 9 / 16, video: 16 / 9 })[it.type] ?? (it.text.length > 70 ? 2 : 1);
  function tileHtml(it) {
    const href = it.type === "podcast" ? `#/podcast/${it.id}` : `#/feed/${it.id}`;
    const img = (src) => `<img src="${MEDIA + src}" alt="" loading="lazy" decoding="async" onload="this.classList.add('ld')">`;
    const dur = (ic2) => `<span class="dur" aria-hidden="true">${ic(ic2, "ic-fill ic-sm")}${it.dur}</span>`;
    const li = (inner) => `<li style="--r:${ratioOf(it).toFixed(4)}">${inner}</li>`;
    if (it.type === "image") return li(`<a class="tile t-image" href="${href}" aria-label="${esc(t("mosaic.tileLabel", { title: it.title, type: typeName("image") }))}">${img(it.src)}</a>`);
    if (it.type === "podcast") return li(`<a class="tile t-podcast" href="${href}" aria-label="${esc(t("mosaic.tilePodcastLabel", { title: it.title, duration: it.dur }))}">${img(it.cover || PODCAST.cover)}<span class="dur" aria-hidden="true">${ic("headphones", "ic-sm")}${it.dur}</span></a>`);
    if (it.type === "note") return li(`<a class="tile t-note" href="${href}" aria-label="${esc(t("mosaic.tileNoteLabel", { text: it.text }))}"><span>${esc(it.text)}</span></a>`);
    const cls = it.type === "reel" ? "t-reel" : "t-video";
    return li(`<a class="tile ${cls}" href="${href}" aria-label="${esc(t("mosaic.tileLabel", { title: it.title, type: typeName(it.type) }))}"><video src="${MEDIA + it.src}#t=0.1" muted playsinline preload="metadata" tabindex="-1" aria-hidden="true" onloadeddata="this.classList.add('ld')"></video>${dur("play")}</a>`);
  }
  function renderHome() {
    const el = $("#view-home");
    if (S.homeFilter === "note" && !S.notes) S.homeFilter = "all";
    const list = ITEMS.filter(visible).filter((i) => S.homeFilter === "all" || i.type === S.homeFilter);
    let body;
    if (!ITEMS.some(visible)) body = `<div class="state"><h2>${esc(t("mosaic.emptyTitle"))}</h2><p>${esc(t("mosaic.emptyBody"))}</p></div>`;
    else if (!list.length) body = `<div class="state"><h2>${esc(t("mosaic.emptyFilterTitle"))}</h2><p>${esc(t("mosaic.emptyFilterBody"))}</p><button class="btn btn-quiet" type="button" data-k="all">${esc(t("mosaic.emptyFilterReset"))}</button></div>`;
    else body = `<ul class="mosaic" aria-label="${esc(t("mosaic.listLabel"))}">${list.map(tileHtml).join("")}</ul><p class="end-note">${esc(t("mosaic.end"))}</p>`;
    el.innerHTML = `<div class="view-home-wrap"><header class="profile"><img class="avatar" src="${AVATAR}" alt="${esc(t("shell.avatarAlt", { name: NAME }))}"><div class="profile-main"><h1>${esc(NAME)}</h1><p>${esc(BIO)}</p></div><button type="button" class="icon-btn" id="profile-share" aria-label="${esc(t("stream.share"))}">${ic("share")}</button></header>
      <div class="sticky-chips">${chipsHtml(homeChips(), S.homeFilter, t("mosaic.filterLabel"))}</div><div class="mosaic-box">${body}</div></div>`;
    el.onclick = (e) => {
      const c = e.target.closest("[data-k]");
      if (c) {
        S.homeFilter = c.dataset.k;
        renderHome();
        $(`#view-home .chip[data-k="${S.homeFilter}"]`)?.focus();
      }
      if (e.target.closest("#profile-share")) openShare({ id: "", title: NAME }, e.target.closest("button"));
    };
  }

  /* ---------- Tempo (Video, Reel, Podcast: gleiche Stufen, gleiche Bedienung) ---------- */
  const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const fmtRate = (r) => t("player.speedValue", { rate: new Intl.NumberFormat("de-DE").format(r) });
  function setRate(scope, r) {
    if (scope === "audio") {
      S.arate = r;
      $$("audio").forEach((a) => (a.playbackRate = r));
      $$(".aplayer").forEach(apSync);
    } else {
      S.rate = r;
      $$(".pl video").forEach((v) => (v.playbackRate = SLOW * r));
      syncLabels();
    }
    live(t("player.speedChanged", { rate: fmtRate(r) }));
  }
  function openSpeed(scope, opener) {
    const cur = scope === "audio" ? S.arate : S.rate;
    openSheet(
      "sheet-speed",
      `<div class="sheet-head"><h2 id="speed-title">${esc(t("player.speedTitle"))}</h2>${closeBtn()}</div>
      <fieldset class="vis"><legend class="visually-hidden">${esc(t("player.speedTitle"))}</legend><div class="seg" style="padding-inline:0">${RATES.map((r) => `<label><input type="radio" name="rate" value="${r}" ${r === cur ? "checked" : ""}>${esc(fmtRate(r))}${r === 1 ? `<small>${esc(t("player.speedNormal"))}</small>` : ""}</label>`).join("")}</div></fieldset>`,
      opener,
      (d) => {
        d.onchange = (e) => setRate(scope, +e.target.value);
        // Mausklick oder Tippen schließt nach der Wahl, Pfeiltasten (detail 0) probieren nur aus
        d.onclick = (e) => {
          // Block ohne Rückgabewert: ein "false" aus onclick würde die Radio-Auswahl per Pfeiltaste verhindern
          if (e.target.matches("input[name=rate]") && e.detail > 0) setTimeout(() => closeSheet(d), 180);
        };
        setTimeout(() => $("input:checked", d)?.focus(), 30);
      },
    );
  }
  const stepRate = (scope, dir) => {
    const i = RATES.indexOf(scope === "audio" ? S.arate : S.rate);
    const n = RATES[Math.min(RATES.length - 1, Math.max(0, i + dir))];
    n !== RATES[i] ? setRate(scope, n) : live(t("player.speedChanged", { rate: fmtRate(n) }));
  };

  /* ---------- Feed ---------- */
  let io = null;
  let lastFeed = "";
  let activeEl = null;
  let raf = 0;
  const ratios = new Map();
  const feed = () => $("#feed");
  const feedList = () => ITEMS.filter(visible).filter((i) => S.feedFilter === "all" || (S.feedFilter === "reels" ? i.type === "reel" : i.type === "video"));
  const feedChips = () => [["all", t("stream.chipAll")], ["reels", t("stream.chipReels")], ["videos", t("stream.chipVideos")]];

  // eager: Videokarten laden das erste Bild sofort (im Produkt: Poster-Datei), Reels erst in der Nachbarschaft
  const vidHtml = (it, eager) => `<video muted playsinline ${eager ? `preload="metadata" src="${MEDIA + it.src}#t=0.1"` : 'preload="none"'} data-src="${MEDIA + it.src}" tabindex="-1" aria-hidden="true"></video><button type="button" class="tap" data-a="tap" aria-label="${esc(t("reel.unmute"))}"></button>`;
  const overlayHtml = () => `<div class="flash" aria-hidden="true"><span></span></div>
      <div class="slide-err"><p>${esc(t("stream.videoError"))}</p><button type="button" class="btn" data-a="retry">${esc(t("app.retry"))}</button></div>
      <div class="progress" role="slider" tabindex="0" aria-label="${esc(t("stream.progressLabel"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="track"><div class="fill"></div></div></div>`;
  const rateBtn = () => `<button type="button" class="fbtn fbtn-rate" data-a="speed"></button>`;
  const soundBtn = () => `<button type="button" class="fbtn" data-a="sound"></button>`;
  const ppBtn = () => `<button type="button" class="fbtn" data-a="pp"></button>`;
  const tagsHtml = (it) => `<p class="tags">${it.tags.map((g) => `<a href="#/feed" data-tag>#${esc(g)}</a>`).join("")}</p>`;

  // Reel: 9:16-Bühne, Rail rechts (oben nach unten: Tempo, Ton, Pause, Teilen, Info)
  function slideHtml(it, n, total) {
    const lbl = t("stream.slideLabel", { title: it.title, type: typeName(it.type), current: n, total });
    return `<section class="slide pl" id="s-${it.id}" data-id="${it.id}" data-type="${it.type}" data-state="idle" role="group" aria-roledescription="${esc(t("stream.label"))}" aria-label="${esc(lbl)}">
      <div class="stage"><div class="clip">
        ${vidHtml(it)}
        <div class="scrim"></div>
        <div class="meta"><h2>${esc(it.title)}</h2>${it.desc ? `<p class="desc">${esc(it.desc)}</p>` : ""}${tagsHtml(it)}</div>
        <div class="hint" aria-hidden="true"><span>${esc(t("stream.soundHint"))}</span></div>
        ${overlayHtml()}
      </div>
      <div class="rail" role="group" aria-label="${esc(t("stream.actionsLabel"))}">
        ${rateBtn()}${soundBtn()}${ppBtn()}
        <button type="button" class="fbtn" data-a="share" aria-label="${esc(t("stream.share"))}">${ic("share")}</button>
        <button type="button" class="fbtn" data-a="info" aria-label="${esc(t("stream.info"))}">${ic("info")}</button>
      </div></div></section>`;
  }
  // Video: Karte mit 16:9-Player, Titel in voller Breite darunter, dann Beschreibung, Tags, Zeile mit Datum, Teilen, Info
  function vcardHtml(it, n, total) {
    const lbl = t("stream.slideLabel", { title: it.title, type: typeName(it.type), current: n, total });
    return `<article class="card vcard pl" id="s-${it.id}" data-id="${it.id}" data-type="video" data-state="idle" aria-label="${esc(lbl)}">
      <div class="vframe">${vidHtml(it, true)}${overlayHtml()}</div>
      <div class="vrow"><div class="vctl" role="group" aria-label="${esc(t("stream.actionsLabel"))}">${ppBtn()}${soundBtn()}${rateBtn()}</div><div class="row-btns"><button type="button" class="icon-btn" data-a="info" aria-label="${esc(t("stream.info"))}">${ic("info")}</button><button type="button" class="icon-btn" data-a="share" data-id="${it.id}" aria-label="${esc(t("stream.share"))}">${ic("share")}</button></div></div>
      <div class="vbody"><h2>${esc(it.title)}</h2><p class="vmeta"><time datetime="${it.date.toISOString()}">${fmtDate(it.date)}</time> · ${it.dur}</p>${it.desc ? `<p class="desc">${esc(it.desc)}</p>` : ""}${tagsHtml(it)}</div></article>`;
  }

  /* Podcast-Player (Folgenseite und Feed-Karte): Position, Stopp, 15 zurück, Start/Pause, 30 vor, Tempo */
  const SKIP_BACK = 15;
  const SKIP_FWD = 30;
  const fmtT = (s) => {
    s = Math.max(0, Math.floor(s || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  function playerHtml(it) {
    const src = S.simAudioErr ? MEDIA + "folge-fehlt.mp3" : MEDIA + it.src;
    return `<div class="aplayer" data-state="idle" data-src="${MEDIA + it.src}" role="group" aria-label="${esc(t("player.groupLabel", { title: it.title }))}">
      <audio preload="metadata" src="${src}"></audio>
      <div class="ap-seekrow"><span class="ap-t ap-cur" aria-hidden="true">0:00</span><input class="ap-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="${esc(t("player.seekLabel"))}"><span class="ap-t ap-tot" aria-hidden="true">–:––</span></div>
      <div class="ap-ctl">
        <button type="button" class="apb" data-a="a-stop" aria-label="${esc(t("player.stop"))}">${ic("stop")}</button>
        <button type="button" class="apb" data-a="a-back" aria-label="${esc(t("player.back", { seconds: SKIP_BACK }))}">${ic("back15")}</button>
        <button type="button" class="apb apb-main" data-a="a-pp"></button>
        <button type="button" class="apb" data-a="a-fwd" aria-label="${esc(t("player.forward", { seconds: SKIP_FWD }))}">${ic("fwd30")}</button>
        <button type="button" class="apb apb-rate" data-a="a-speed"></button>
      </div>
      <div class="ap-msg"><span role="status"></span><button type="button" class="btn btn-quiet" data-a="a-retry" hidden>${esc(t("app.retry"))}</button></div>
    </div>`;
  }
  function apSet(p, st, msg = "") {
    p.dataset.state = st;
    $(".ap-msg [role=status]", p).textContent = msg;
    $(".ap-msg", p).classList.toggle("on", !!msg);
    $('[data-a="a-retry"]', p).hidden = st !== "error";
    apSync(p);
  }
  function apSync(p) {
    const au = $("audio", p);
    const st = p.dataset.state;
    const dur = isFinite(au.duration) ? au.duration : 0;
    const cur = au.currentTime || 0;
    const err = st === "error";
    const playing = st === "playing" || (st === "loading" && !au.paused);
    const pp = $('[data-a="a-pp"]', p);
    pp.innerHTML = ic(playing ? "pause" : st === "ended" ? "replay" : "play", playing || st !== "ended" ? "ic-fill" : "");
    pp.setAttribute("aria-label", playing ? t("reel.pause") : st === "ended" ? t("player.replay") : t("reel.play"));
    pp.disabled = err;
    $('[data-a="a-stop"]', p).disabled = err || (cur <= 0 && au.paused);
    $('[data-a="a-back"]', p).disabled = err || cur <= 0;
    $('[data-a="a-fwd"]', p).disabled = err || st === "ended" || (dur > 0 && cur >= dur);
    const sp = $('[data-a="a-speed"]', p);
    sp.textContent = fmtRate(S.arate);
    sp.setAttribute("aria-label", t("player.speedButton", { rate: fmtRate(S.arate) }));
    sp.classList.toggle("mod", S.arate !== 1);
    const seek = $(".ap-seek", p);
    const frac = dur ? Math.min(1, cur / dur) : 0;
    if (document.activeElement !== seek || !seek.matches(":active")) seek.value = Math.round(frac * 1000);
    seek.style.setProperty("--p", frac * 100 + "%");
    seek.setAttribute("aria-valuetext", t("player.seekValue", { current: fmtT(cur), total: dur ? fmtT(dur) : "–:––" }));
    seek.disabled = err || !dur;
    $(".ap-cur", p).textContent = fmtT(cur);
    $(".ap-tot", p).textContent = dur ? fmtT(dur) : "–:––";
  }
  function apTick(p) {
    apSync(p);
    cancelAnimationFrame(p._raf);
    if (!$("audio", p).paused) p._raf = requestAnimationFrame(() => apTick(p));
  }
  function initPlayer(p) {
    const au = $("audio", p);
    au.playbackRate = S.arate;
    au.addEventListener("loadedmetadata", () => apSync(p));
    au.addEventListener("play", () => {
      $$("audio").forEach((x) => x !== au && !x.paused && x.pause());
      apSet(p, au.readyState >= 3 ? "playing" : "loading", au.readyState >= 3 ? "" : t("player.loading"));
      apTick(p);
    });
    au.addEventListener("playing", () => {
      apSet(p, "playing");
      apTick(p);
    });
    au.addEventListener("waiting", () => !au.paused && apSet(p, "loading", t("player.loading")));
    au.addEventListener("pause", () => !au.ended && p.dataset.state !== "idle" && p.dataset.state !== "error" && apSet(p, "paused"));
    au.addEventListener("ended", () => apSet(p, "ended", t("player.ended")));
    au.addEventListener("error", () => apSet(p, "error", t("player.loadError")));
    au.addEventListener("timeupdate", () => au.paused && apSync(p));
    const seek = $(".ap-seek", p);
    seek.addEventListener("input", () => {
      if (au.duration) au.currentTime = (seek.value / 1000) * au.duration;
      if (p.dataset.state === "ended" && au.currentTime < au.duration) apSet(p, "paused");
      apSync(p);
    });
    apSync(p);
  }
  const apPlay = (p) => {
    const au = $("audio", p);
    if (au.ended) au.currentTime = 0;
    if (S.simSlow && !p._warm) {
      // Simulation langsames Netz: Zustand "lädt" für 1,8 s sichtbar
      p._warm = true;
      apSet(p, "loading", t("player.loading"));
      setTimeout(() => au.play().catch(() => {}), 1800);
      return;
    }
    au.play().catch(() => au.error && apSet(p, "error", t("player.loadError")));
  };
  function apAction(a, p) {
    const au = $("audio", p);
    if (a === "a-pp") au.paused || au.ended ? apPlay(p) : au.pause();
    else if (a === "a-stop") {
      au.pause();
      au.currentTime = 0;
      apSet(p, "idle", t("player.stopped"));
    } else if (a === "a-back") {
      au.currentTime = Math.max(0, au.currentTime - SKIP_BACK);
      if (p.dataset.state === "ended") apSet(p, "paused");
      apSync(p);
    } else if (a === "a-fwd") {
      const to = au.currentTime + SKIP_FWD;
      au.currentTime = Math.min(au.duration || to, to);
      if (au.paused && au.duration && to >= au.duration) apSet(p, "ended", t("player.ended"));
      apSync(p);
    } else if (a === "a-speed") openSpeed("audio", $('[data-a="a-speed"]', p));
    else if (a === "a-retry") {
      au.src = p.dataset.src;
      au.load();
      apSet(p, "idle");
    }
  }

  function podCardHtml(it) {
    return `<article class="card podcard" data-id="${it.id}" aria-label="${esc(it.title)}"><div class="pod"><img class="pod-cover" src="${MEDIA + (it.cover || PODCAST.cover)}" alt="" width="1024" height="1024"><div class="pod-main"><h2>${esc(it.title)}</h2><p>${esc(t("stream.podcastLabel"))}, ${it.dur}</p><a class="pod-link" href="#/podcast/${it.id}">${esc(t("stream.openPodcast"))}</a></div></div>${playerHtml(it)}</article>`;
  }
  function cardHtml(it) {
    if (it.type === "image")
      return `<article class="card" data-id="${it.id}" aria-label="${esc(it.title)}"><img class="full" src="${MEDIA + it.src}" alt="${esc(it.title)}" loading="lazy" decoding="async"><div class="card-body"><h2>${esc(it.title)}</h2>${it.desc ? `<p>${esc(it.desc)}</p>` : ""}</div><div class="card-row"><time datetime="${it.date.toISOString()}">${fmtDate(it.date)}</time><button type="button" class="icon-btn" data-a="share" data-id="${it.id}" aria-label="${esc(t("stream.share"))}">${ic("share")}</button></div></article>`;
    if (it.type === "podcast") return podCardHtml(it);
    return `<article class="card" data-id="${it.id}" aria-label="${esc(t("notes.rowLabel", { date: fmtDate(it.date) }))}"><div class="note-row">${noteInner(it)}</div></article>`;
  }
  function noteInner(it) {
    const hint = it.vis !== "public" ? `<span class="note-hint">${esc(t("visibility." + it.vis))}</span>` : "";
    return `<img class="avatar" src="${AVATAR}" alt=""><div class="note-main"><div class="note-meta"><b>${esc(NAME)}</b><a href="#/n/${it.id}" style="text-decoration:none"><time datetime="${it.date.toISOString()}">${fmtDate(it.date)}</time></a>${hint}</div><a class="note-text" href="#/n/${it.id}">${esc(it.text)}</a><div class="note-actions"><button type="button" class="icon-btn" data-a="share" data-id="${it.id}" aria-label="${esc(t("stream.share"))}">${ic("share")}</button></div></div>`;
  }
  const stopAudio = () => $$("audio").forEach((a) => a.pause());
  function renderFeedView(id) {
    stopAudio();
    if (id && byId(id) && !feedList().includes(byId(id))) S.feedFilter = "all";
    const list = feedList();
    $("#feed-chips").innerHTML = chipsHtml(feedChips(), S.feedFilter, t("stream.filterLabel"));
    const f = feed();
    f.dataset.mode = S.feedFilter;
    if (io) io.disconnect();
    ratios.clear();
    activeEl = null;
    if (!list.length) {
      f.innerHTML = `<div class="feed-end"><h2>${esc(t("stream.emptyTitle"))}</h2><p>${esc(t("stream.emptyBody"))}</p></div>`;
      return;
    }
    let html = "";
    let stack = "";
    const flush = () => {
      if (stack) html += `<section class="stack" data-stack>${stack}</section>`;
      stack = "";
    };
    list.forEach((it, i) => {
      if (it.type === "reel") {
        flush();
        html += slideHtml(it, i + 1, list.length);
      } else stack += it.type === "video" ? vcardHtml(it, i + 1, list.length) : cardHtml(it);
    });
    flush();
    html += `<div class="feed-end" data-end><h2>${esc(t("stream.endTitle"))}</h2><p>${esc(t("stream.endBody"))}</p><div class="actions"><button type="button" class="btn" data-a="top">${ic("arrow-up")}${esc(t("stream.endTop"))}</button><a class="btn btn-quiet" href="#/" style="text-decoration:none">${esc(t("stream.endHome"))}</a></div></div>`;
    f.innerHTML = html;
    $$(".pl", f).forEach(initPl);
    $$(".aplayer", f).forEach(initPlayer);
    syncLabels();
    io = new IntersectionObserver(onIntersect, { root: f, threshold: [0, 0.25, 0.5, 0.75, 1] });
    $$(".pl", f).forEach((c) => io.observe(c));
    if (id) {
      const el = $(`[data-id="${id}"]`, f);
      if (el) f.scrollTop = el.classList.contains("card") ? Math.max(el.closest(".stack").offsetTop, el.offsetTop - 64) : el.offsetTop;
    } else f.scrollTop = 0;
    updateArrows();
    f.focus({ preventScroll: true });
  }
  function initPl(s) {
    const v = $("video", s);
    v.addEventListener("play", () => {
      setState(s, "playing");
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    });
    v.addEventListener("pause", () => !v.ended && setState(s, "paused"));
    v.addEventListener("ended", () => {
      setState(s, "ended");
      progress(s, 1);
    });
    v.addEventListener("error", () => v.getAttribute("src") && setState(s, "error"));
    v.addEventListener("timeupdate", () => $(".progress", s).setAttribute("aria-valuenow", Math.round(((v.currentTime || 0) / (v.duration || 1)) * 100)));
    const bar = $(".progress", s);
    const seek = (e) => {
      const r = bar.getBoundingClientRect();
      if (v.duration) v.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * v.duration;
      progress(s, v.duration ? v.currentTime / v.duration : 0);
    };
    bar.addEventListener("pointerdown", (e) => {
      bar.setPointerCapture(e.pointerId);
      bar.classList.add("drag");
      seek(e);
    });
    bar.addEventListener("pointermove", (e) => bar.classList.contains("drag") && seek(e));
    bar.addEventListener("pointerup", () => bar.classList.remove("drag"));
    bar.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 0.05, ArrowLeft: -0.05, Home: -1, End: 1 }[e.key];
      if (d === undefined || !v.duration) return;
      e.preventDefault();
      v.currentTime = Math.min(v.duration, Math.max(0, v.currentTime + d * v.duration));
      progress(s, v.currentTime / v.duration);
    });
    setState(s, "idle");
  }
  const progress = (s, p) => ($(".fill", s).style.transform = `scaleX(${p})`);
  function tick() {
    const v = activeEl && $("video", activeEl);
    if (!v) return;
    if (v.duration) progress(activeEl, v.currentTime / v.duration);
    if (!v.paused && !v.ended) raf = requestAnimationFrame(tick);
  }
  function setState(s, st) {
    s.dataset.state = st;
    const fl = $(".flash > span", s);
    const icon = st === "ended" ? "replay" : st === "error" ? "x" : "play";
    if (st !== "playing" && !fl.classList.contains("keep")) fl.innerHTML = ic(icon, icon === "play" ? "ic-fill" : "");
    syncLabels();
  }
  function syncLabels() {
    $$(".pl", feed()).forEach((s) => {
      const st = s.dataset.state;
      $('[data-a="sound"]', s).innerHTML = ic(S.muted ? "vol-off" : "vol");
      $('[data-a="sound"]', s).setAttribute("aria-label", S.muted ? t("reel.unmute") : t("reel.mute"));
      const playing = st === "playing";
      $('[data-a="pp"]', s).innerHTML = ic(playing ? "pause" : "play", "ic-fill");
      $('[data-a="pp"]', s).setAttribute("aria-label", playing ? t("reel.pause") : st === "ended" ? t("stream.replay") : t("reel.play"));
      $('[data-a="tap"]', s).setAttribute("aria-label", st === "ended" ? t("stream.replay") : st === "idle" || st === "paused" ? t("stream.tapToPlay") : S.muted ? t("reel.unmute") : t("reel.mute"));
      const rb = $('[data-a="speed"]', s);
      rb.textContent = fmtRate(S.rate);
      rb.setAttribute("aria-label", t("player.speedButton", { rate: fmtRate(S.rate) }));
      rb.classList.toggle("mod", S.rate !== 1);
    });
  }
  function ensureSrc(v) {
    if (!v.getAttribute("src")) {
      v.src = v.dataset.src + "#t=0.1"; // erstes Bild als Platzhalter; echtes Produkt: Poster-Datei
    }
  }
  function loadNear(s) {
    const slides = $$(".pl", feed());
    const i = slides.indexOf(s);
    slides.forEach((x, j) => {
      const v = $("video", x);
      if (Math.abs(j - i) <= 1) {
        ensureSrc(v);
        v.preload = j === i ? "auto" : "metadata";
      }
    });
  }
  // Aktiv wird das Element mit dem größten Sichtanteil ab 50 %; bei Gleichstand das erste im Dokument
  function onIntersect(entries) {
    for (const e of entries) ratios.set(e.target, e.intersectionRatio);
    let best = null;
    let bestR = 0.4999;
    ratios.forEach((r, el) => {
      if (r > bestR) {
        best = el;
        bestR = r;
      }
    });
    if (best !== activeEl) best ? activate(best) : deactivate();
    updateArrows();
  }
  function activate(s) {
    deactivate();
    activeEl = s;
    s.classList.add("is-active");
    lastFeed = s.dataset.id;
    history.replaceState(null, "", "#/feed/" + s.dataset.id);
    const v = $("video", s);
    loadNear(s);
    v.muted = S.muted;
    const hint = $(".hint", s);
    if (hint && !S.soundTouched && S.muted && $$(".pl", feed())[0] === s) {
      hint.classList.add("show");
      setTimeout(() => hint.classList.remove("show"), 3500);
    }
    const all = $$("[data-id]", feed());
    live(t("stream.announce", { title: byId(s.dataset.id).title, type: typeName(s.dataset.type), current: all.indexOf(s) + 1, total: all.length }));
    if (canAuto()) play(s);
    else setState(s, "idle");
  }
  function deactivate() {
    if (!activeEl) return;
    const v = $("video", activeEl);
    v.pause();
    cancelAnimationFrame(raf);
    activeEl.classList.remove("is-active");
    $(".hint", activeEl)?.classList.remove("show");
    activeEl = null;
  }
  function play(s) {
    const v = $("video", s);
    ensureSrc(v);
    if (v.ended) v.currentTime = 0;
    v.muted = S.muted;
    v.playbackRate = SLOW * S.rate;
    const p = v.play();
    if (p) p.catch(() => setState(s, "idle"));
  }
  function toggleSound(s) {
    S.muted = !S.muted;
    S.soundTouched = true;
    $$(".pl video", feed()).forEach((v) => (v.muted = S.muted));
    $$(".hint", feed()).forEach((h) => h.classList.remove("show"));
    flash(s, S.muted ? "vol-off" : "vol");
    syncLabels();
    live(S.muted ? t("stream.soundOff") : t("stream.soundOn"));
  }
  function flash(s, icon) {
    const f = $(".flash", s);
    const span = $("span", f);
    span.classList.add("keep");
    span.innerHTML = ic(icon);
    f.classList.add("show");
    clearTimeout(f._t);
    f._t = setTimeout(() => {
      f.classList.remove("show");
      span.classList.remove("keep");
      setState(s, s.dataset.state);
    }, 650);
  }
  function togglePlay(s) {
    const v = $("video", s);
    s.dataset.state === "playing" ? v.pause() : play(s);
  }
  // Schritte: jede Folie, jede Karte, das Ende (so springen Pfeiltasten auch innerhalb eines Stapels Karte für Karte)
  const steps = () => $$(".slide, .card, .feed-end", feed());
  function cur() {
    const f = feed();
    const ch = steps();
    let i = 0;
    ch.forEach((c, k) => c.offsetTop <= f.scrollTop + 8 + (c.classList.contains("card") ? 64 : 0) && (i = k));
    return i;
  }
  function go(d, smooth) {
    const ch = steps();
    const n = ch[Math.min(ch.length - 1, Math.max(0, cur() + d))];
    n?.scrollIntoView({ block: "start", behavior: smooth && !reduced() ? "smooth" : "auto" });
  }
  function updateArrows() {
    const ch = steps();
    $("#feed-prev").disabled = cur() <= 0;
    $("#feed-next").disabled = cur() >= ch.length - 1;
  }
  const activeOrNearest = () => activeEl || $(".pl", feed());

  /* Delegation Feed, Podcast-Seite */
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || !b.closest("#view-feed, #view-notes, #view-note, #view-podcast")) return;
    const a = b.dataset.a;
    const p = b.closest(".aplayer");
    if (p && a.startsWith("a-")) return apAction(a, p);
    if (a === "ep-open") return openEpisode(b.closest(".ep"), true);
    const s = b.closest(".pl");
    if (a === "tap") {
      const st = s.dataset.state;
      st === "ended" ? play(s) : st === "idle" || st === "paused" ? play(s) : toggleSound(s);
    } else if (a === "sound") toggleSound(s);
    else if (a === "speed") openSpeed("video", b);
    else if (a === "pp") (s.dataset.state === "ended" ? play(s) : togglePlay(s));
    else if (a === "retry") {
      const v = $("video", s);
      v.removeAttribute("src");
      play(s);
    } else if (a === "share") openShare(byId(b.dataset.id || s?.dataset.id) || PODCAST, b);
    else if (a === "info") openInfo(byId(s.dataset.id), b);
    else if (a === "top") feed().scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
  });
  $("#feed-chips").addEventListener("click", (e) => {
    const c = e.target.closest("[data-k]");
    if (!c) return;
    S.feedFilter = c.dataset.k;
    history.replaceState(null, "", "#/feed");
    renderFeedView();
    $(`#feed-chips .chip[data-k="${S.feedFilter}"]`)?.focus();
  });
  $("#feed-prev").onclick = () => go(-1, true);
  $("#feed-next").onclick = () => go(1, true);
  let sc = 0;
  $("#feed").addEventListener("scroll", () => (sc ||= requestAnimationFrame(() => ((sc = 0), updateArrows()))), { passive: true });

  // Kürzel nur im Feed-Bereich (WCAG 2.1.4): Tastatur-Listener am Feed-View, nicht am Dokument
  $("#view-feed").addEventListener("keydown", (e) => {
    if (view !== "feed" || $("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest("input,textarea,select,[role=slider]")) return;
    const s = activeOrNearest();
    const k = e.key;
    if (k === "ArrowDown" || k === "PageDown" || k === "j") go(1, false);
    else if (k === "ArrowUp" || k === "PageUp" || k === "k") go(-1, false);
    else if (k === "Home") feed().scrollTop = 0;
    else if (k === "End") feed().scrollTop = feed().scrollHeight;
    else if (k === " " && !e.target.closest("button,a")) s && togglePlay(s);
    else if ((k === "m" || k === "M") && s) toggleSound(s);
    else if ((k === "i" || k === "I") && s) openInfo(byId(s.dataset.id), document.activeElement);
    else if (k === ">" || k === "<") stepRate("video", k === ">" ? 1 : -1);
    else return;
    e.preventDefault();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) activeEl && $("video", activeEl).pause();
    else if (activeEl && canAuto()) play(activeEl);
  });

  /* ---------- Podcast-Seite: Cover 1:1, darunter die Folgen ---------- */
  function openEpisode(li, start) {
    $$(".ep").forEach((x) => {
      if (x === li) return;
      $("audio", x)?.pause();
      x.dataset.open = "false";
      $(".ep-player", x).hidden = true;
    });
    li.dataset.open = "true";
    $(".ep-player", li).hidden = false;
    const p = $(".aplayer", li);
    if (start) {
      apPlay(p);
      $(".apb-main", p).focus();
    }
  }
  function renderPodcast(id) {
    const eps = ITEMS.filter((i) => i.type === "podcast");
    const row = (it) => `<li class="ep" data-id="${it.id}" data-open="false"><div class="ep-head"><img class="ep-cover" src="${MEDIA + (it.cover || PODCAST.cover)}" alt="${esc(t("podcast.episodeCoverAlt", { title: it.title }))}" width="1024" height="1024"><div class="ep-main"><h3>${esc(it.title)}</h3><p>${fmtDate(it.date)} · <span class="tnum">${it.dur}</span></p></div><button type="button" class="apb ep-play" data-a="ep-open" aria-label="${esc(t("podcast.playEpisode", { title: it.title }))}">${ic("play", "ic-fill")}</button></div><div class="ep-player" hidden>${playerHtml(it)}</div></li>`;
    $("#view-podcast").innerHTML = `<div class="narrow podpage"><a class="back" href="#/">${ic("back")}${esc(t("podcast.backTo"))}</a>
      <header class="pod-head"><img class="pod-cover-lg" src="${MEDIA + PODCAST.cover}" alt="${esc(t("podcast.coverAlt", { title: PODCAST.title }))}" width="1024" height="1024"><div class="pod-head-main"><h1>${esc(PODCAST.title)}</h1><p>${esc(PODCAST.desc)}</p><button type="button" class="icon-btn" data-a="share" aria-label="${esc(t("stream.share"))}">${ic("share")}</button></div></header>
      ${eps.length ? `<h2 class="group-title">${esc(t("podcast.episodesTitle"))}</h2><ul class="eps" aria-label="${esc(t("podcast.episodesLabel"))}">${eps.map(row).join("")}</ul><p class="end-note">${esc(t("podcast.end"))}</p>` : `<div class="state"><h2>${esc(t("podcast.emptyTitle"))}</h2><p>${esc(t("podcast.emptyBody"))}</p></div>`}</div>`;
    $$("#view-podcast .aplayer").forEach(initPlayer);
    const li = id && $(`#view-podcast .ep[data-id="${id}"]`);
    if (li) {
      openEpisode(li, false);
      li.scrollIntoView({ block: "center" });
    }
  }

  /* ---------- Gedanken ---------- */
  function noteRow(it) {
    return `<li class="note-row">${noteInner(it)}</li>`;
  }
  function renderNotes() {
    const list = ITEMS.filter((i) => i.type === "note" && visible(i));
    $("#view-notes").innerHTML = `<div class="narrow"><header class="page-head"><h1>${esc(t("notes.title"))}</h1></header>
      ${S.owner ? `<button type="button" class="composer-bar" id="cmp-open">${ic("pencil")}<span>${esc(t("composer.placeholder"))}</span></button>` : ""}
      ${list.length ? `<ul aria-label="${esc(t("notes.listLabel"))}">${list.map(noteRow).join("")}</ul><p class="end-note">${esc(t("notes.end"))}</p>` : `<div class="state"><h2>${esc(t("notes.emptyTitle"))}</h2><p>${esc(t("notes.emptyBody"))}</p></div>`}</div>`;
    $("#cmp-open")?.addEventListener("click", (e) => openComposer(e.currentTarget));
  }
  function renderNote(id) {
    const it = byId(id);
    $("#view-note").innerHTML = `<div class="narrow"><h1 class="visually-hidden">${esc(t("notes.pageTitle", { date: fmtLong(it.date) }))}</h1><a class="back" href="#/notes">${ic("back")}${esc(t("notes.backTo"))}</a>
      <div class="note-big">${esc(it.text)}</div>
      <div class="note-meta" style="padding:0 var(--gutter)"><b>${esc(NAME)}</b><time datetime="${it.date.toISOString()}">${fmtLong(it.date)}</time></div>
      <div class="note-actions" style="padding:var(--space-2) var(--space-3)"><button type="button" class="icon-btn" data-a="share" data-id="${it.id}" aria-label="${esc(t("stream.share"))}">${ic("share")}</button></div></div>`;
  }

  /* ---------- Mehr ---------- */
  const sw = (id, label, help, on) => `<label class="switch"><span>${esc(label)}<small>${esc(help)}</small></span><input type="checkbox" id="${id}" ${on ? "checked" : ""}></label>`;
  function prefsHtml() {
    return `${sw("p-notes", t("prefs.notesLabel"), t("prefs.notesHelp"), S.notes)}${sw("p-auto", t("prefs.autoplayLabel"), t("prefs.autoplayHelp"), S.autoplay)}`;
  }
  function bindPrefs(root2) {
    $("#p-notes", root2).onchange = (e) => {
      S.notes = e.target.checked;
      persist();
      toast(t("prefs.saved"));
      renderNav();
      if (!S.notes && (S.homeFilter === "note")) S.homeFilter = "all";
    };
    $("#p-auto", root2).onchange = (e) => {
      S.autoplay = e.target.checked;
      persist();
      toast(t("prefs.saved"));
    };
  }
  function renderMore() {
    const radio = (name, val, label, cur) => `<label><input type="radio" name="${name}" value="${val}" ${cur === val ? "checked" : ""}>${esc(label)}</label>`;
    $("#view-more").innerHTML = `<div class="narrow"><header class="page-head"><h1>${esc(t("shell.moreTitle"))}</h1></header>
      <h2 class="group-title">${esc(t("shell.aboutHeading"))}</h2><p class="para">${esc(BIO)}</p>
      <h2 class="group-title">${esc(t("shell.collectionsHeading"))}</h2><ul class="list">${COLLECTIONS.map((c) => `<li class="list-item">${ic("grid")}<span>${esc(c)}</span></li>`).join("")}</ul>
      <h2 class="group-title">${esc(t("shell.tagsHeading"))}</h2><p class="para">${TAGS.map((g) => "#" + esc(g)).join("  ")}</p>
      <h2 class="group-title">${esc(t("shell.moreTheme"))}</h2>
      <div class="list"><fieldset style="border:0;margin:0;padding:0"><legend class="visually-hidden">${esc(t("theme.modeLegend"))}</legend><div class="seg">${radio("theme", "system", t("app.themeSystem"), S.theme)}${radio("theme", "light", t("app.themeLight"), S.theme)}${radio("theme", "dark", t("app.themeDark"), S.theme)}</div></fieldset>
      <fieldset style="border:0;margin:0;padding:0"><legend class="visually-hidden">${esc(t("theme.skinLegend"))}</legend><div class="seg">${radio("skin", "standard", t("theme.standard"), S.skin)}${radio("skin", "warm", t("theme.warm"), S.skin)}${radio("skin", "kontrast", t("theme.kontrast"), S.skin)}</div></fieldset></div>
      <h2 class="group-title">${esc(t("shell.moreAdmin"))}</h2>
      <div class="list">${S.owner ? `<a class="list-item" href="#/admin/media">${ic("sliders")}<span>${esc(t("shell.moreAdmin"))}</span></a>` : `<div class="list-item"><span>${esc(t("shell.moreLogin"))}</span></div>`}</div>
      <h2 class="group-title">Prototyp-Schalter</h2>
      <div class="list">${sw("p-owner", "Als Inhaberin angemeldet", "Zeigt Verwaltung, den Gedanken-Editor und die Admin-Leiste.", S.owner)}${prefsHtml()}${sw("p-rm", "Reduzierte Bewegung simulieren", "Wie prefers-reduced-motion: keine Übergänge, kein Autoplay.", S.simRM)}${sw("p-save", "Datensparmodus simulieren", "Wie Save-Data: Videos starten erst nach Tippen.", S.simSave)}${sw("p-aslow", "Podcast: langsames Netz simulieren", "Der Player zeigt beim Start 2 Sekunden den Zustand Lädt.", S.simSlow)}${sw("p-aerr", "Podcast: Ladefehler simulieren", "Die Audiodatei fehlt, der Player zeigt den Fehlerzustand mit Erneut versuchen.", S.simAudioErr)}</div></div>`;
    const v = $("#view-more");
    v.onchange = (e) => {
      const n = e.target.name;
      if (n === "theme") S.theme = e.target.value;
      if (n === "skin") S.skin = e.target.value;
      if (n) {
        applyLook();
        persist();
      }
    };
    bindPrefs(v);
    $("#p-owner", v).onchange = (e) => {
      S.owner = e.target.checked;
      persist();
      renderMore();
    };
    $("#p-rm", v).onchange = (e) => {
      S.simRM = e.target.checked;
      applyLook();
      persist();
    };
    $("#p-save", v).onchange = (e) => {
      S.simSave = e.target.checked;
      persist();
    };
    $("#p-aslow", v).onchange = (e) => {
      S.simSlow = e.target.checked;
      persist();
    };
    $("#p-aerr", v).onchange = (e) => {
      S.simAudioErr = e.target.checked;
      persist();
    };
  }

  /* ---------- Verwaltung ---------- */
  function renderAdmin(sub) {
    const rows = ITEMS.filter((i) => i.type !== "note").map((i) => `<li class="list-item"><img class="thumb" alt="" src="${MEDIA + (i.cover || (i.type === "image" ? i.src : "cover-show.jpg"))}"><span><b style="font-weight:600">${esc(i.title)}</b><small>${esc(typeName(i.type))} · ${esc(t("visibility.public"))}</small></span></li>`).join("");
    const body = {
      media: `<ul class="list">${rows}</ul>`,
      collections: `<ul class="list">${COLLECTIONS.map((c) => `<li class="list-item">${ic("grid")}<span>${esc(c)}</span></li>`).join("")}</ul>`,
      share: `<p class="para">${esc(t("share.pageIntro"))}</p>`,
      more: `<h2 class="group-title">${esc(t("prefs.title"))}</h2><div class="list">${prefsHtml()}</div><div class="list"><a class="list-item" href="#/">${ic("back")}<span>${esc(t("stream.endHome"))}</span></a><button class="list-item" type="button" id="logout" style="color:var(--danger)"><span>Abmelden</span></button></div>`,
    }[sub] || "";
    const title = { media: t("adminBar.media"), collections: t("adminBar.collections"), share: t("adminBar.share"), more: t("adminBar.more") }[sub];
    $("#view-admin").innerHTML = `<div class="narrow"><header class="page-head"><h1>${esc(title)}</h1></header>${body}</div>`;
    if (sub === "more") {
      bindPrefs($("#view-admin"));
      $("#logout").onclick = () => {
        S.owner = false;
        persist();
        nav("#/");
      };
    }
  }

  /* ---------- Sheets ---------- */
  function openSheet(id, html, opener, onOpen) {
    const d = $("#" + id);
    $(".sheet-panel", d).innerHTML = `<div class="sheet-handle" aria-hidden="true"></div>${html}`;
    d._opener = opener || document.activeElement;
    d.showModal();
    requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add("open")));
    drag(d);
    onOpen?.(d);
  }
  function closeSheet(d) {
    if (!d.open || d.classList.contains("closing")) return;
    d.classList.remove("open");
    d.classList.add("closing");
    setTimeout(
      () => {
        d.classList.remove("closing");
        d.close();
        d._opener?.focus?.();
      },
      reduced() ? 0 : 200,
    );
  }
  function requestClose(d) {
    if (d.id === "sheet-composer" && !d._force) {
      const ta = $("#cmp-text", d);
      if (ta && ta.value.trim() && !$(".confirm", d)) return confirmDiscard(d);
    }
    closeSheet(d);
  }
  function drag(d) {
    const h = $(".sheet-handle", d);
    const p = $(".sheet-panel", d);
    let y0 = 0;
    let t0 = 0;
    let dy = 0;
    let on = false;
    h.onpointerdown = (e) => {
      on = true;
      y0 = e.clientY;
      t0 = performance.now();
      h.setPointerCapture(e.pointerId);
      p.style.transition = "none";
    };
    h.onpointermove = (e) => {
      if (!on) return;
      dy = Math.max(0, e.clientY - y0);
      p.style.transform = `translateY(${dy}px)`;
    };
    h.onpointerup = () => {
      if (!on) return;
      on = false;
      const v = dy / Math.max(1, performance.now() - t0);
      p.style.transition = "";
      p.style.transform = "";
      if (dy > 96 || v > 0.5) requestClose(d);
      dy = 0;
    };
  }
  $$("dialog.sheet").forEach((d) => {
    d.addEventListener("cancel", (e) => {
      e.preventDefault();
      requestClose(d);
    });
    d.addEventListener("click", (e) => {
      if (e.target === d || e.target.closest("[data-close]")) requestClose(d);
    });
  });
  const closeBtn = () => `<button type="button" class="icon-btn" data-close aria-label="${esc(t("shell.close"))}">${ic("x")}</button>`;

  function openInfo(it, opener) {
    openSheet("sheet-info", `<div class="sheet-head"><h2 id="info-title">${esc(t("stream.infoTitle"))}</h2>${closeBtn()}</div>
      <h3 style="margin:0;font-size:var(--text-lg);letter-spacing:var(--tracking-tight)">${esc(it.title)}</h3>
      <p class="muted">${esc(typeName(it.type))}${it.dur ? " · " + it.dur : ""} · ${esc(t("media.publishedOn", { date: fmtLong(it.date) }))}</p>
      ${it.desc ? `<p>${esc(it.desc)}</p>` : ""}<p class="muted">${esc(t("stream.noCaptions"))}</p>
      <div class="info-tags">${it.tags.map((g) => `<a href="#/feed">#${esc(g)}</a>`).join("")}</div>`, opener);
  }
  function openShare(it, opener) {
    const url = `https://instanz.example/${it.type === "note" ? "n" : "p"}/${it.id || ""}`;
    openSheet("sheet-share", `<div class="sheet-head"><h2 id="share-title">${esc(t("shareSheet.title"))}</h2>${closeBtn()}</div>
      <p class="muted" style="margin-bottom:var(--space-2)">${esc(it.title || it.text || "")}</p>
      <div class="share-link"><input id="share-url" readonly value="${esc(url)}" aria-label="${esc(t("shareSheet.linkLabel"))}"><button type="button" class="btn" id="share-copy">${ic("link")}${esc(t("shareSheet.copyLink"))}</button></div>
      ${navigator.share ? `<div class="sheet-actions"><button type="button" class="btn btn-quiet" id="share-sys">${esc(t("shareSheet.systemShare"))}</button></div>` : ""}
      <p class="muted" id="share-msg" role="status"></p>`, opener, (d) => {
      $("#share-copy", d).onclick = async () => {
        try {
          await navigator.clipboard.writeText(url);
          $("#share-msg", d).textContent = t("shareSheet.copied");
        } catch {
          $("#share-url", d).select();
          $("#share-msg", d).textContent = t("shareSheet.copyFailed");
        }
      };
      $("#share-sys", d)?.addEventListener("click", () => navigator.share({ title: it.title || NAME, url }).catch(() => {}));
    });
  }
  function openNew(opener) {
    const opt = (id, icon, b, small, off) => `<button type="button" class="sheet-opt" id="${id}" ${off ? 'aria-disabled="true"' : ""}><span class="ic-wrap">${ic(icon)}</span><span><b>${esc(b)}</b><small>${esc(small)}</small></span></button>`;
    openSheet("sheet-new", `<div class="sheet-head"><h2 id="new-title">${esc(t("newSheet.title"))}</h2>${closeBtn()}</div><div class="sheet-list">
      ${opt("n-media", "photo", t("newSheet.media"), t("newSheet.mediaHelp"))}${opt("n-note", "pencil", t("newSheet.note"), S.notes ? t("newSheet.noteHelp") : t("newSheet.noteOff"), !S.notes)}${opt("n-pod", "mic", t("newSheet.podcast"), t("newSheet.podcastHelp"))}</div>`, opener, (d) => {
      const later = (id) => ($(id, d).onclick = () => (closeSheet(d), toast("Im Prototyp nicht verdrahtet.")));
      later("#n-media");
      later("#n-pod");
      $("#n-note", d).onclick = (e) => {
        if (e.currentTarget.getAttribute("aria-disabled") === "true") return;
        const o = d._opener;
        closeSheet(d);
        setTimeout(() => openComposer(o), reduced() ? 0 : 220);
      };
    });
  }
  const MAX = 200;
  function openComposer(opener) {
    const vis = ["public", "unlisted", "private"];
    openSheet("sheet-composer", `<div class="sheet-head"><h2 id="composer-title">${esc(t("composer.title"))}</h2>${closeBtn()}</div>
      <div id="cmp-form"><div class="field"><label class="lbl" for="cmp-text">${esc(t("composer.fieldLabel"))}</label>
      <textarea id="cmp-text" placeholder="${esc(t("composer.placeholder"))}" aria-describedby="cmp-count cmp-err" autocomplete="off"></textarea>
      <div class="meter" id="cmp-meter"><i></i></div>
      <div class="count"><span class="err" id="cmp-err"></span><span class="n" id="cmp-count"></span></div></div>
      <fieldset class="vis"><legend>${esc(t("composer.visibilityLegend"))}</legend><div class="seg" style="padding-inline:0">${vis.map((v, i) => `<label><input type="radio" name="vis" value="${v}" ${i ? "" : "checked"}>${esc(t("visibility." + v))}</label>`).join("")}</div></fieldset>
      <div class="sheet-actions"><button type="button" class="btn" id="cmp-pub" disabled>${esc(t("composer.publish"))}</button></div></div>
      <p class="visually-hidden" id="cmp-live" aria-live="polite"></p>`, opener, (d) => {
      const ta = $("#cmp-text", d);
      const btn = $("#cmp-pub", d);
      let lastBucket = "";
      const upd = () => {
        const n = [...ta.value.trim()].length; // Unicode-Zeichen (Codepunkte), nicht UTF-16
        const over = n - MAX;
        $("#cmp-count", d).textContent = t("composer.counter", { count: n, max: MAX });
        $("#cmp-count", d).className = "n" + (over > 0 ? " over" : MAX - n <= 20 ? " warn" : "");
        $("#cmp-meter i", d).style.transform = `scaleX(${Math.min(1, n / MAX)})`;
        $("#cmp-meter", d).classList.toggle("over", over > 0);
        $("#cmp-err", d).textContent = over > 0 ? t("composer.tooLong", { over, max: MAX }) : "";
        ta.setAttribute("aria-invalid", over > 0);
        btn.disabled = n < 1 || over > 0;
        const left = MAX - n;
        const bucket = over > 0 ? "over" : [0, 5, 10, 20].find((b) => left <= b) ?? "";
        if (bucket !== lastBucket && bucket !== "") $("#cmp-live", d).textContent = over > 0 ? t("composer.tooLong", { over, max: MAX }) : t("composer.remaining", { remaining: left });
        lastBucket = bucket;
      };
      ta.addEventListener("input", upd);
      upd();
      setTimeout(() => ta.focus(), reduced() ? 0 : 60);
      btn.onclick = () => {
        btn.disabled = true;
        btn.textContent = t("composer.publishing");
        setTimeout(() => {
          const v = $('input[name="vis"]:checked', d).value;
          ITEMS.unshift({ id: "n-" + Date.now(), type: "note", text: ta.value.trim(), date: new Date(), vis: v });
          d._force = true;
          closeSheet(d);
          toast(t("composer.published"));
          route();
        }, 650);
      };
    });
    $("#sheet-composer")._force = false;
  }
  function confirmDiscard(d) {
    $("#cmp-form", d).hidden = true;
    const c = document.createElement("div");
    c.className = "confirm";
    c.innerHTML = `<p style="font-weight:600;font-size:var(--text-lg)" id="cf-t">${esc(t("composer.discardTitle"))}</p><p class="muted">${esc(t("composer.discardBody"))}</p><div class="sheet-actions"><button type="button" class="btn btn-danger" id="cf-yes">${esc(t("composer.discardConfirm"))}</button><button type="button" class="btn" id="cf-no">${esc(t("composer.discardKeep"))}</button></div>`;
    $(".sheet-panel", d).append(c);
    $("#cf-no", d).focus();
    $("#cf-no", d).onclick = () => {
      c.remove();
      $("#cmp-form", d).hidden = false;
      $("#cmp-text", d).focus();
    };
    $("#cf-yes", d).onclick = () => {
      d._force = true;
      closeSheet(d);
    };
  }

  /* ---------- Start ---------- */
  document.querySelectorAll("[data-t]").forEach((n) => (n.textContent = t(n.dataset.t)));
  document.querySelectorAll("[data-t-aria]").forEach((n) => n.setAttribute("aria-label", t(n.dataset.tAria)));
  applyLook();
  addEventListener("hashchange", route);
  route();
})();
