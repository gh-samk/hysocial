/* HySocial M5 Prototyp: Verwaltung. Einheitlicher Seitenaufbau: Titelzeile (Titel links, Aktionen rechts), darunter 12-Spalten-Raster. */
(() => {
  "use strict";
  const { S, t, esc, ic, ITEMS, MEDIA, PODCAST, COLLECTIONS, fmtDate, typeName, TYPEICON, thumb, coverOf, byId, toast, rateTxt, sheet, head, render, go } = window.M5;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const D = (d, h = 9) => new Date(2026, 10, d, h, 0);
  const EXTRA = [
    { id: "ki-1", type: "image", title: "Hafen im Morgenlicht", ai: true, vis: "private", date: new Date(2026, 10, 25, 8, 2), src: "bild-werkbank.jpg", ar: 4 / 3, key: "Claude Desktop" },
    { id: "ki-2", type: "video", title: "Zugfahrt, Schnitt 2", ai: true, vis: "private", date: new Date(2026, 10, 25, 7, 41), src: "video-zugfahrt.mp4", dur: "1:48", key: "Claude Desktop" },
    { id: "ki-3", type: "podcast", title: "Folge 3: Entwurf", ai: true, vis: "private", date: new Date(2026, 10, 24, 22, 15), src: "folge-2.mp3", cover: null, dur: "0:03", key: "Claude Desktop" },
    { id: "sonnenaufgang", type: "video", title: "Sonnenaufgang am Hafen", status: "processing", pct: 62, vis: "private", date: D(25, 11), src: "video-zugfahrt.mp4", dur: "3:40" },
    { id: "trailer", type: "podcast", title: "Podcast-Trailer", status: "processing", pct: 18, vis: "private", date: D(25, 10), src: "folge-1.mp3", cover: null, dur: "1:05" },
    { id: "hochzeit", type: "video", title: "Hochzeit_final_v3.avi", status: "failed", vis: "private", date: D(24, 18), src: "video-zugfahrt.mp4", dur: "-" },
  ];
  const POSTS = () => ITEMS.filter((i) => i.type !== "note").concat(EXTRA).sort((a, b) => b.date - a.date);
  const pill = (k, i, txt) => `<span class="pill ${k}">${ic(i)}${esc(txt)}</span>`;
  const visPill = (v) => ({ public: pill("ok", "world", t("visibility.public")), unlisted: pill("", "link", t("visibility.unlisted")), private: pill("", "lock", t("visibility.private")) })[v];
  const statusPill = (it) => (it.ai ? pill("acc", "robot", t("ai.draftPill")) : it.status === "processing" ? pill("warn", "hourglass-low", t("media.statusProcessing")) : it.status === "failed" ? pill("bad", "alert-triangle", t("media.statusFailed")) : visPill(it.vis));
  const phead = (title, icon, acts = "", opts = {}) =>
    `<div class="phead"><div class="ttl">${opts.back ? `<a class="iconbtn" href="${opts.back}" data-tip="${esc(t("app.back"))}" aria-label="${esc(t("app.back"))}">${ic("arrow-left")}</a>` : ""}<h1>${opts.back ? "" : ic(icon)}${esc(title)}</h1></div><div class="acts">${acts}</div>${opts.sub ? `<p class="sub">${esc(opts.sub)}</p>` : ""}</div>`;
  const btn = (cls, icon, label, attrs = "") => `<button class="btn ${cls}" type="button" ${attrs}>${icon ? ic(icon) : ""}${esc(label)}</button>`;
  const ibtn = (icon, label, attrs = "", cls = "") => `<button class="iconbtn ${cls}" type="button" ${attrs} data-tip="${esc(label)}" aria-label="${esc(label)}">${ic(icon)}</button>`;
  const ilink = (icon, label, href, cls = "") => `<a class="iconbtn ${cls}" href="${href}" data-tip="${esc(label)}" aria-label="${esc(label)}">${ic(icon)}</a>`;
  const thumbEl = (it) => (it.ai ? `<span class="thw">${thumbEl0(it)}<i class="aib" title="${esc(t("ai.fromAi"))}">${ic("robot", "ic-sm")}</i></span>` : thumbEl0(it));
  const thumbEl0 = (it) =>
    it.status ? `<span class="th">${ic(it.status === "failed" ? "alert-triangle" : "hourglass-low")}</span>` : it.type === "image" || it.type === "podcast" || window.M5.posterOf(it) ? `<img class="th" src="${thumb(it)}" alt="" loading="lazy" width="48" height="48" />` : `<video class="th" src="${thumb(it)}" muted playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video>`;
  const meta = (it) => `<span class="m">${ic(TYPEICON[it.type])}${esc(typeName(it.type))}<span aria-hidden="true">·</span>${fmtDate(it.date)}${it.dur && it.dur !== "-" ? `<span aria-hidden="true">·</span>${it.dur}` : ""}</span>`;
  const rowActs = (it) =>
    it.ai ? `<div class="rowacts">${ilink("eye", t("ai.review"), "#/admin/media/" + it.id)}${ilink("pencil", t("media.rowEdit"), "#/admin/media/" + it.id)}${ibtn("world-upload", t("ai.publish"), `data-act="aipub" data-id="${it.id}"`)}${ibtn("trash", t("ai.discard"), `data-act="aidisc" data-id="${it.id}"`, "danger")}</div>` :
    `<div class="rowacts">${ilink("pencil", t("media.rowEdit"), "#/admin/media/" + it.id)}${it.status ? ibtn("external-link", t("media.rowView"), "disabled") : ilink("external-link", t("media.rowView"), window.M5.cardHref(it))}${it.status === "failed" ? ibtn("refresh", t("media.retry"), `data-act="retry" data-id="${it.id}"`) : ibtn("link", t("visibility.copyLink"), `data-act="copy" data-v="https://stille-stunde.example/p/${it.id}"`)}${ibtn("trash", t("media.rowDelete"), `data-act="del" data-id="${it.id}"`, "danger")}</div>`;
  const copyField = (id, label, val, hint) =>
    `<div class="field"><label for="${id}">${esc(label)}</label><div class="copyfield"><input class="input" id="${id}" readonly value="${val}" />${ibtn("copy", t("share.copy"), `data-act="copy" data-v="${val}"`, "")}</div>${hint ? `<p class="help">${esc(hint)}</p>` : ""}</div>`;
  const sw = (id, label, help, on) => `<div class="switch"><span><span id="${id}">${esc(label)}</span>${help ? `<span class="help" style="display:block">${esc(help)}</span>` : ""}</span><button type="button" role="switch" aria-checked="${on}" aria-labelledby="${id}" data-act="sw"></button></div>`;
  const swt = (id, icon, label, help, on, act, v, disabled, hint) => `<div class="switch"><span class="sw-l">${ic(icon)}<span><span id="${id}">${esc(label)}</span><span class="help" style="display:block" id="${id}h">${esc(help)}${disabled && hint ? " " + esc(hint) : ""}</span></span></span><button type="button" role="switch" aria-checked="${on}" aria-labelledby="${id}" aria-describedby="${id}h" data-act="${act}" ${v ? `data-v="${v}"` : ""} ${disabled ? "disabled" : ""}></button></div>`;

  /* ---------- Uebersicht ---------- */
  function dashboard() {
    const recent = POSTS().filter((i) => !i.status).slice(0, 5);
    const DR = EXTRA.filter((x) => x.ai);
    const proc = EXTRA.filter((x) => x.status);
    const LIVE = POSTS().filter((i) => !i.status && i.vis === "public");
    const qa = [
      ["photo-up", "newSheet.media", "newSheet.mediaHelp", `data-act="newgo" data-v="#/admin/upload"`],
      ["message-circle", "newSheet.note", "newSheet.noteHelp", `data-act="newgo" data-v="compose"`],
      ["microphone", "newSheet.podcast", "newSheet.podcastHelp", `data-act="newgo" data-v="#/admin/upload?type=podcast"`],
      ["folder-plus", "dash.qaCollection", "dash.qaCollectionHelp", `data-act="newgo" data-v="#/admin/collections"`],
    ];
    return `<div class="apage">${phead(t("adminNav.overview"), "layout-dashboard", `${ilink("external-link", t("adminBar.toSite"), "#/", "no-md")}<a class="btn btn-secondary only-md" href="#/">${ic("external-link")}${esc(t("adminBar.toSite"))}</a>`, { sub: t("dash.sub") })}
      <div class="grid12">
        ${DR.length ? `<a class="notice acc s12" href="#/admin/media?ai=1" style="grid-column:span 12;align-items:center;color:var(--text);background:var(--accent-soft);border-color:var(--accent)">${ic("robot")}<span style="flex:1"><b>${esc(t(DR.length === 1 ? "dash.draftOne" : "dash.draftsTitle", { n: DR.length }))}</b><br /><span class="muted xs">${esc(t("dash.draftsBody"))}</span></span><span class="btn btn-primary">${esc(t("dash.draftsCta"))}${ic("arrow-narrow-right")}</span></a>` : ""}
        ${qa.map(([i, a, b, at]) => `<button class="qa s3 m6" type="button" ${at}><span class="ico">${ic(i)}</span><span><b>${esc(t(a))}</b><small>${esc(t(b))}</small></span></button>`).join("")}
        <a class="stat s3 m6" href="#/admin/media"><div class="top"><span>${esc(t("dash.live"))}</span>${ic("circle-check")}</div><div class="val num">${LIVE.length}</div><div class="hint">${esc(t("dash.liveHint", { n: LIVE.filter((i) => i.date >= D(19)).length }))}</div></a>
        <a class="stat s3 m6" href="#/admin/media"><div class="top"><span>${esc(t("dash.processing"))}</span>${ic("hourglass-low")}</div><div class="val num">2</div><div class="hint">${esc(t("dash.processingHint"))}</div></a>
        <a class="stat bad s3 m6" href="#/admin/media"><div class="top"><span>${esc(t("dash.failed"))}</span>${ic("alert-triangle")}</div><div class="val num">1</div><div class="hint">${esc(t("dash.failedHint"))}</div></a>
        <div class="stat s3 m6"><div class="top"><span>${esc(t("dash.storage"))}</span>${ic("database")}</div><div class="val num">2,4 <small>${esc(t("dash.storageOf", { total: "20 GB" }))}</small></div><div class="meter" style="--v:.12" role="img" aria-label="${esc(t("dash.storageAria", { used: "2,4 GB", total: "20 GB" }))}"><i></i></div></div>
        <section class="panel s7" aria-labelledby="h-rec"><div class="panel-head"><h2 id="h-rec">${esc(t("dash.recent"))}</h2><a class="linkrow" href="#/admin/media">${esc(t("dash.allPosts"))}${ic("arrow-narrow-right")}</a></div>
          <ul class="rows">${recent.map((it) => `<li>${thumbEl(it)}<div><b>${esc(it.title)}</b>${meta(it)}</div><div class="rowacts">${ilink("pencil", t("media.rowEdit"), "#/admin/media/" + it.id)}${ilink("external-link", t("media.rowView"), window.M5.cardHref(it))}</div></li>`).join("")}</ul></section>
        <section class="panel s5" aria-labelledby="h-proc"><div class="panel-head"><h2 id="h-proc">${esc(t("dash.queue"))}</h2></div>
          <ul class="rows">${proc.map((it) => `<li>${thumbEl(it)}<div><b>${esc(it.title)}</b>${it.status === "failed" ? `<span class="m" style="color:var(--danger);flex-wrap:nowrap;align-items:flex-start">${ic("alert-triangle")}${esc(t("media.errorUnsupported"))}</span>` : `<div class="meter" style="--v:${it.pct / 100};margin-top:var(--space-1)" role="progressbar" aria-valuenow="${it.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(it.title)}"><i></i></div><span class="m num">${it.pct} %</span>`}</div>${it.status === "failed" ? `<div class="rowacts">${ibtn("refresh", t("media.retry"), `data-act="retry" data-id="${it.id}"`)}${ibtn("trash", t("media.rowDelete"), `data-act="del" data-id="${it.id}"`, "danger")}</div>` : "<span></span>"}</li>`).join("")}</ul></section>
        <section class="panel s5" aria-labelledby="h-st"><div class="panel-head"><h2 id="h-st">${esc(t("dash.health"))}</h2></div>
          <dl class="kv" style="margin:0"><div><dt>${ic("server")}${esc(t("dash.worker"))}</dt><dd>${pill("ok", "circle-check", t("dash.running"))}</dd></div>
          <div><dt>${ic("database")}${esc(t("dash.database"))}</dt><dd>${pill("ok", "circle-check", t("dash.ok"))}</dd></div>
          <div><dt>${ic("cloud")}${esc(t("dash.storage"))}</dt><dd>2,4 / 20 GB</dd></div></dl>
          <div class="meter stack" style="margin-top:var(--space-2)" role="img" aria-label="${esc(t("dash.storageSplit"))}"><i style="--v:.067"></i><i style="--v:.025"></i><i style="--v:.015"></i></div>
          <div class="legend"><span>${esc(t("media.typeVideos"))} 1,6 GB</span><span>${esc(t("media.typeImages"))} 0,5 GB</span><span>Audio 0,3 GB</span></div></section>
        <section class="panel s7" aria-labelledby="h-bk"><div class="panel-head"><h2 id="h-bk">${esc(t("backup.title"))}</h2>${btn("btn-secondary", "history", t("backup.runNow"), 'data-act="backup"')}</div>
          <ul class="rows">${[["25.11.2026, 03:00", "14,2 MB", true], ["24.11.2026, 03:00", "14,0 MB"], ["23.11.2026, 03:00", "13,9 MB"]].map(([d, s, n]) => `<li><span class="th">${ic("database")}</span><div><b class="num">${d}</b><span class="m">${s}</span></div>${n ? pill("ok", "circle-check", t("dash.current")) : ilink("download", t("export.title"), "#/admin/data")}</li>`).join("")}</ul>
          <div class="notice warn" style="margin-top:var(--space-3)">${ic("alert-triangle")}<span>${esc(t("backup.sameDiskNote").split(".")[0] + ".")}</span></div></section>
      </div></div>`;
  }

  /* ---------- Beitraege ---------- */
  const ML = { type: "all", vis: "all", q: "", ai: false };
  function mediaList(q) {
    if (q?.get("ai") && !mediaList.s) ((mediaList.s = 1), (ML.ai = true));
    const list = POSTS().filter((i) => (ML.type === "all" || i.type === ML.type) && (ML.vis === "all" || (ML.vis === "failed" ? i.status === "failed" : i.vis === ML.vis && !i.status)) && (!ML.q || i.title.toLowerCase().includes(ML.q.toLowerCase())) && (!ML.ai || i.ai));
    const nAi = EXTRA.filter((x) => x.ai).length;
    const f = [["all", "layout-grid", "media.filterAll"], ["image", "photo", "mosaic.chipImages"], ["reel", "movie", "mosaic.chipReels"], ["video", "video", "mosaic.chipVideos"], ["podcast", "microphone", "mosaic.chipPodcasts"]];
    return `<div class="apage">${phead(t("adminNav.posts"), "stack-2", btn("btn-primary", "plus", t("adminBar.new"), 'data-act="new"'))}
      <div class="toolbar"><div class="seg" role="group" aria-label="${esc(t("ai.filterDrafts"))}"><button type="button" data-act="mai" aria-pressed="${ML.ai}">${ic("robot")}${esc(t("ai.filterDrafts"))} (${nAi})</button></div><div class="seg filter" role="group" aria-label="${esc(t("media.filterType"))}">${f.map(([k, i, key]) => `<button type="button" data-act="mtype" data-v="${k}" aria-pressed="${ML.type === k}" aria-label="${esc(t(key))}" ${ML.type === k ? "" : `data-tip="${esc(t(key))}"`}>${ic(i)}<span class="lbl">${esc(t(key))}</span></button>`).join("")}</div>
        <select class="input" style="width:auto" aria-label="${esc(t("media.filterStatus"))}" data-change="mvis">${[["all", "media.filterAll"], ["public", "visibility.public"], ["unlisted", "visibility.unlisted"], ["private", "visibility.private"], ["failed", "media.statusFailed"]].map(([v, k]) => `<option value="${v}" ${ML.vis === v ? "selected" : ""}>${esc(t(k))}</option>`).join("")}</select>
        <form class="grow" role="search" data-form="mlist"><div class="input-wrap">${ic("search")}<input class="input" type="search" name="q" value="${esc(ML.q)}" placeholder="${esc(t("list.searchPlaceholder"))}" aria-label="${esc(t("list.searchPlaceholder"))}" /></div></form></div>
      ${ML.ai && list.length ? `<div class="toolbar" role="group" aria-label="${esc(t("ai.filterDrafts"))}">${btn("btn-primary", "world-upload", t("ai.bulkPublish"), 'data-act="aipuball"')}${btn("btn-danger", "trash", t("ai.bulkDiscard"), 'data-act="aidiscall"')}</div>` : ""}
      ${
        list.length
          ? `<div class="panel flush only-tbl"><div class="tbl-wrap"><table class="tbl"><caption class="sr-only">${esc(t("media.listLabel"))}</caption><thead><tr><th scope="col" style="width:3.5rem"><span class="sr-only">${esc(t("media.previewTitle"))}</span></th><th scope="col">${esc(t("media.colTitle"))}</th><th scope="col">${esc(t("media.colStatus"))}</th><th scope="col">${esc(t("media.colDate"))}</th><th scope="col" class="r">${esc(t("media.colActions"))}</th></tr></thead><tbody>${list
              .map((it) => `<tr><td>${thumbEl(it)}</td><td class="t"><b>${esc(it.title)}</b><span class="m xs muted" style="display:flex;gap:4px;align-items:center">${ic(TYPEICON[it.type], "ic-sm")}${esc(typeName(it.type))}</span></td><td>${statusPill(it)}</td><td class="num">${fmtDate(it.date)}</td><td class="a r">${rowActs(it).replace('class="rowacts"', 'class="rowacts" style="justify-content:flex-end"')}</td></tr>`)
              .join("")}</tbody></table></div></div>
        <ul class="rows cards only-list panel" style="padding:var(--space-2) var(--space-4)">${list.map((it) => `<li>${thumbEl(it)}<div><b>${esc(it.title)}</b>${meta(it)}<div style="margin-top:var(--space-1)">${statusPill(it)}</div></div>${rowActs(it)}</li>`).join("")}</ul>
        <p class="endnote">${esc(t("list.count", { shown: list.length, total: POSTS().length }))}</p>`
          : `<div class="empty">${ic("stack-2")}<h2>${esc(t("media.emptyFiltered"))}</h2>${btn("btn-secondary", "", t("media.emptyFilteredReset"), 'data-act="mreset"')}</div>`
      }</div>`;
  }

  /* ---------- Hochladen ---------- */
  function upload(q) {
    const pod = q.get("type") === "podcast";
    return `<div class="apage">${phead(pod ? t("newSheet.podcast") : t("newSheet.media"), "photo-up", "", { back: "#/admin/media" })}
      <div class="grid12"><div class="s7 stack4"><div class="dropzone">${ic("cloud")}<b>${esc(t("upload.drop"))}</b><span class="muted xs">${esc(pod ? t("upload.formatsAudio") : t("upload.formats"))}</span>${btn("btn-primary", "upload", t("upload.choose"), 'data-act="toast" data-v="' + esc(t("upload.chosen")) + '"')}</div>
        <section class="panel" aria-labelledby="h-q"><div class="panel-head"><h2 id="h-q">${esc(t("upload.queue"))}</h2></div>
          <ul>${[
            ["Kaffee_am_Fenster.jpg", "ready", 100],
            ["Wellen_Reel.mp4", "ready", 100, "wellen"],
            ["Waldweg_Herbst.mp4", "uploading", 64],
            ["Sonnenaufgang_Hafen.mov", "processing", 62],
            ["Hochzeit_final_v3.avi", "failed", 0],
          ]
            .map(
              ([n, s, p, vid]) => `<li class="upl"><span class="th">${ic(s === "failed" ? "alert-triangle" : s === "ready" ? "circle-check" : "photo-up")}</span><div style="min-width:0"><b class="wrap" style="font-weight:var(--weight-strong)">${esc(n)}</b>${s === "failed" ? `<span class="err">${ic("alert-circle", "ic-sm")}${esc(t("media.errorUnsupported"))}</span>` : `<div class="meter" style="--v:${p / 100};margin-top:var(--space-1)" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(n)}"><i></i></div><span class="help">${esc(t({ ready: "media.statusReady", uploading: "media.statusUploading", processing: "media.statusProcessing" }[s]))} ${s === "ready" ? "" : p + " %"}</span>`}</div>${s === "failed" ? ibtn("refresh", t("media.retry"), 'data-act="toast" data-v="' + esc(t("media.retrying")) + '"') : s === "ready" ? `<div class="rowacts">${vid ? ilink("photo", t("poster.setLater"), "#/admin/media/" + vid + "#poster") : ""}${ilink("pencil", t("media.rowEdit"), "#/admin/media/" + (vid || "kaffee-bild"))}</div>` : ibtn("x", t("export.cancel"), 'data-act="toast" data-v="' + esc(t("export.cancelled")) + '"')}</li>`,
            )
            .join("")}</ul></section></div>
        <aside class="panel s5"><h2 class="panel-h">${esc(t("upload.tipsTitle"))}</h2><ul class="stack2" style="margin-top:var(--space-3)">${["upload.tipFormat", "upload.tipRatio", "upload.tipPoster", "upload.tipLeave"].map((k) => `<li style="display:flex;gap:var(--space-2);font-size:var(--text-sm)">${ic("circle-check", "ic-sm")}<span>${esc(t(k))}</span></li>`).join("")}</ul></aside></div></div>`;
  }

  /* ---------- Beitrag bearbeiten ---------- */
  let dirty = false;
  /* ---------- Titelbild (Video und Reel) ---------- */
  const PS = {};
  const pInfo = (it) => { const reel = it.type === "reel"; return { reel, ratio: reel ? "9:16" : "16:9", ar: reel ? 9 / 16 : 16 / 9, min: reel ? 360 : 640, max: 5 }; };
  function pDemo(it, q) {
    const m = q?.get("poster");
    pDemo.seen = pDemo.seen || {};
    if (!m || pDemo.seen[it.id + ":" + m + ":" + location.search]) return;
    pDemo.seen[it.id + ":" + m + ":" + location.search] = 1;
    const P = window.M5.POSTERS;
    PS[it.id] = { init: m, st: "idle", err: "", warn: "" };
    if (m === "auto") delete P[it.id];
    else P[it.id] = P[it.id] || MEDIA + "bild-bergpfad.jpg";
    if (m === "loading") PS[it.id].st = "loading";
    if (m === "errformat") PS[it.id] = { init: m, st: "error", err: "poster.errFormat", warn: "" };
    if (m === "errbig") PS[it.id] = { init: m, st: "error", err: "poster.errBig", warn: "" };
    if (m === "errsmall") PS[it.id] = { init: m, st: "error", err: "poster.errSmall", warn: "" };
    if (m === "ratio") PS[it.id].warn = "4:3";
  }
  function posterPanel(it) {
    const o = pInfo(it);
    const st = PS[it.id] || { st: "idle", err: "", warn: "" };
    const src = window.M5.posterOf(it);
    const box = `<div class="ptbox" style="aspect-ratio:${o.reel ? "9 / 16" : "16 / 9"};${o.reel ? "width:min(100%,11rem)" : "width:100%;max-width:28rem"}" role="img" aria-label="${esc(t("poster.previewLabel", { ratio: o.ratio }))}">${src ? `<img src="${src}" alt="" />` : `<video src="${MEDIA + it.src}#t=0.1" muted playsinline preload="metadata" aria-hidden="true"></video>`}${st.st === "loading" ? `<div class="ptbusy" role="status">${ic("hourglass-low")}<span>${esc(t("poster.loading"))}</span></div>` : ""}</div>`;
    const sp = (n, k) => `<div class="pv"><div class="pvb" style="aspect-ratio:${k}">${src ? `<img src="${src}" alt="" />` : `<video src="${MEDIA + it.src}#t=0.1" muted playsinline preload="metadata" aria-hidden="true"></video>`}</div><span>${esc(t(n))}</span></div>`;
    return `<section class="panel stack4" aria-labelledby="h-pt" id="poster"><div class="panel-head" style="margin:0"><h2 id="h-pt">${esc(t("poster.title"))}</h2>${src ? pill("acc", "photo", t("poster.stateCustom")) : pill("", "refresh", t("poster.stateAuto"))}</div>
      <p class="help">${esc(t("poster.intro"))}</p>${box}
      <div class="rowacts" style="margin:0" role="group" aria-label="${esc(t("poster.title"))}">${ibtn("photo-up", t("poster.upload"), 'data-act="ptup"')}${ibtn("camera", t("poster.pick"), `data-act="ptpick" data-id="${it.id}"`)}${ibtn("refresh", t("poster.reset"), `data-act="ptreset" data-id="${it.id}" ${src ? "" : "disabled"}`)}<input type="file" id="pf" accept="image/jpeg,image/png,image/webp" data-id="${it.id}" hidden /></div>
      <p class="help">${esc(t("poster.formatHint", { max: o.max, min: o.min }))} ${esc(t("poster.cropHint", { ratio: o.ratio }))}${src ? "" : " " + esc(t("poster.autoNote"))}</p>
      ${st.st === "error" ? `<div class="notice bad" role="alert">${ic("alert-triangle")}<span>${esc(t(st.err, { max: o.max, min: o.min }))}</span></div>` : ""}${st.warn ? `<div class="notice warn" role="status">${ic("alert-triangle")}<span>${esc(t("poster.ratioWarn", { got: st.warn, ratio: o.ratio }))}</span></div>` : ""}
      <div><span class="lbl-t">${esc(t("poster.whereTitle"))}</span><div class="pv-strip">${sp("poster.whereFeed", o.reel ? "9 / 16" : "16 / 9")}${sp("poster.whereStart", o.reel ? "9 / 16" : "16 / 9")}${sp("poster.whereSearch", "1 / 1")}${sp("poster.whereShare", "1.91 / 1")}</div></div></section>`;
  }
  function pCheck(file, it, done) {
    const o = pInfo(it);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return done({ err: "poster.errFormat" });
    if (file.size > o.max * 1048576) return done({ err: "poster.errBig" });
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      if (im.naturalWidth < o.min) return done({ err: "poster.errSmall" });
      const dev = Math.abs(im.naturalWidth / im.naturalHeight / o.ar - 1) > 0.02;
      const g = (w, h) => { const r = w / h; return [[1, 1], [4, 3], [3, 2], [16, 9], [9, 16], [5, 4], [3, 4], [2, 3]].find(([x, y]) => Math.abs(r - x / y) < 0.03)?.join(":") || r.toFixed(2) + ":1"; };
      done({ url, warn: dev ? g(im.naturalWidth, im.naturalHeight) : "" });
    };
    im.onerror = () => done({ err: "poster.errFormat" });
    im.src = url;
  }
  function pPick(it) {
    const o = pInfo(it);
    const d = sheet(`${head(t("poster.pickTitle"))}<div class="stack4"><div class="ptbox" style="aspect-ratio:${o.reel ? "9 / 16" : "16 / 9"};${o.reel ? "width:min(100%,12rem)" : "width:100%"}"><video id="pkv" src="${MEDIA + it.src}#t=0.1" muted playsinline preload="auto"></video></div>
      <div class="field"><label for="pks">${esc(t("poster.pickSlider"))}</label><input class="range" id="pks" type="range" min="0" max="1000" value="100" aria-valuetext="0:00" /><span class="mcount num" id="pkt">0:00</span></div>
      <button class="btn btn-primary btn-block" type="button" id="pkok">${ic("check")}${esc(t("poster.pickApply"))}</button></div>`);
    const v = $("#pkv", d), sl = $("#pks", d);
    const mmss = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
    const seek = () => { const du = v.duration || 1; v.currentTime = (sl.value / 1000) * du; $("#pkt", d).textContent = mmss(v.currentTime); sl.setAttribute("aria-valuetext", mmss(v.currentTime)); };
    sl.addEventListener("input", seek);
    $("#pkok", d).addEventListener("click", () => {
      let src = MEDIA + it.src;
      try {
        const W = o.reel ? 720 : 1280, H = o.reel ? 1280 : 720;
        const c = document.createElement("canvas"); c.width = W; c.height = H;
        const k = Math.max(W / v.videoWidth, H / v.videoHeight);
        c.getContext("2d").drawImage(v, (W - v.videoWidth * k) / 2, (H - v.videoHeight * k) / 2, v.videoWidth * k, v.videoHeight * k);
        src = c.toDataURL("image/jpeg", 0.9);
      } catch {}
      window.M5.setPoster(it.id, src);
      PS[it.id] = { st: "idle", err: "", warn: "" };
      d.close();
      render();
      toast(t("poster.saved"));
    });
  }
  function editMedia(id, q) {
    const it = POSTS().find((i) => i.id === id);
    if (!it) return `<div class="apage">${phead(t("media.editTitle"), "pencil", "", { back: "#/admin/media" })}<div class="empty">${ic("alert-circle")}<h2>${esc(t("media.editNotFoundTitle"))}</h2><p>${esc(t("media.editNotFoundBody"))}</p><a class="btn btn-secondary" href="#/admin/media">${esc(t("media.editNotFoundLink"))}</a></div></div>`;
    pDemo(it, q);
    const vis = [["public", "world"], ["unlisted", "link"], ["password", "lock"], ["private", "eye-off"]];
    const prev = it.type === "image" ? `<img src="${MEDIA + it.src}" alt="${esc(it.title)}" />` : it.type === "podcast" ? `<img src="${coverOf(it)}" alt="" style="aspect-ratio:1" />` : `<video src="${MEDIA + it.src}#t=0.1" muted playsinline preload="metadata"></video>`;
    return `<div class="apage">${phead(t("media.editTitle"), "pencil", `<span id="dirty" ${dirty ? "" : "hidden"}>${pill("warn", "alert-triangle", t("media.unsaved"))}</span>${it.ai ? pill("acc", "robot", t("ai.draftPill")) + ibtn("trash", t("ai.discard"), `data-act="aidisc" data-id="${it.id}"`, "danger") : `<a class="btn btn-secondary" href="${window.M5.cardHref(it)}">${ic("external-link")}${esc(t("media.rowView"))}</a>`}${btn(it.ai ? "btn-secondary" : "btn-primary", "device-floppy", t("media.save"), 'data-act="save"')}${it.ai ? btn("btn-primary", "world-upload", t("ai.publish"), `data-act="aipub" data-id="${it.id}"`) : ""}`, { back: "#/admin/media", sub: it.title })}
      ${it.ai ? `<div class="notice" style="margin-bottom:var(--space-4);background:var(--accent-soft);border-color:var(--accent)">${ic("robot")}<span>${esc(t("ai.editNote", { key: it.key }))}</span></div>` : ""}
      <form class="grid12" data-form="edit" novalidate>
        <div class="s5 stack4"><section class="panel flush" aria-labelledby="h-pv"><div class="panel-head" style="padding:var(--space-2) var(--space-2) 0 var(--space-4)"><h2 id="h-pv">${esc(t("media.previewTitle"))}</h2></div><div class="preview">${prev}</div></section>
          <section class="panel" aria-labelledby="h-fi"><div class="panel-head"><h2 id="h-fi">${esc(t("media.metaTitle"))}</h2></div><dl class="kv" style="margin:0"><div><dt>${ic("calendar")}${esc(t("media.colDate"))}</dt><dd>${fmtDate(it.date)}</dd></div><div><dt>${ic("clock")}${esc(t("player.durationLabel", { duration: "" }).trim())}</dt><dd>${it.dur || "-"}</dd></div><div><dt>${ic("database")}${esc(t("backup.colSize"))}</dt><dd>${it.type === "image" ? "1,8 MB" : "24,6 MB"}</dd></div></dl></section></div>
        <div class="s7 stack4"><section class="panel stack4" aria-labelledby="h-d"><h2 class="panel-h" id="h-d">${esc(t("edit.details"))}</h2>
          <div class="field"><label for="ti">${esc(t("media.fieldTitle"))}</label><input class="input" id="ti" value="${esc(it.title)}" maxlength="120" /><p class="help">${esc(t("media.fieldTitleHelp", { max: 120 }))}</p></div>
          <div class="field"><label for="de">${esc(t("media.fieldDescription"))}</label><textarea class="input" id="de" maxlength="500">${esc(it.desc || "")}</textarea><div class="mcount num">${(it.desc || "").length} / 500</div></div>
          <div class="field"><span class="lbl-t" id="tg">${esc(t("edit.tags"))}</span><div class="chips-in" aria-labelledby="tg">${(it.tags || []).map((g) => `<span class="pill">#${esc(g)}<button type="button" data-act="rmtag" aria-label="${esc(t("edit.removeTag", { tag: g }))}">${ic("x", "ic-sm")}</button></span>`).join("")}<input aria-label="${esc(t("edit.addTag"))}" placeholder="${esc(t("edit.addTag"))}" /></div></div></section>
          ${it.type === "video" || it.type === "reel" ? posterPanel(it) : ""}
          <section class="panel stack4" aria-labelledby="h-v"><h2 class="panel-h" id="h-v">${esc(t("visibility.legend"))}</h2><div class="choices" role="group" aria-labelledby="h-v">${vis.map(([v, i]) => `<button type="button" class="choice" data-act="choice" aria-pressed="${it.vis === v}">${ic(i)}<b>${esc(t("visibility." + v))}</b><small>${esc(t("visibility." + v + "Help").split(".")[0] + ".")}</small></button>`).join("")}</div><p class="help">${esc(t("visibility.changedNote"))}</p></section>
          <section class="panel" aria-labelledby="h-c"><h2 class="panel-h" id="h-c" style="margin-bottom:var(--space-2)">${esc(t("adminNav.collections"))}</h2>${COLLECTIONS.map((c) => `<label class="switch" style="min-height:var(--tap)"><span>${esc(c.title)}</span><input type="checkbox" style="width:20px;height:20px;accent-color:var(--accent)" ${c.items.includes(it.id) ? "checked" : ""} /></label>`).join("")}</section>
          <section class="panel danger-zone" aria-labelledby="h-z"><div class="panel-head"><h2 id="h-z" style="color:var(--danger)">${esc(t("edit.dangerTitle"))}</h2></div><p class="help" style="margin-bottom:var(--space-3)">${esc(t("edit.dangerBody"))}</p>${btn("btn-danger", "trash", t("media.deleteConfirm"), `data-act="del" data-id="${it.id}"`)}</section></div></form></div>`;
  }

  /* ---------- Gedanken ---------- */
  function notesAdmin() {
    const notes = [{ id: "n-ki", text: "Der erste Frost liegt auf den Wiesen. Heute früh war alles weiß und still.", date: new Date(2026, 10, 25, 7, 20), vis: "private", ai: true }, ...ITEMS.filter((i) => i.type === "note")];
    const acts = (n) => n.ai ? `<div class="rowacts" style="justify-content:flex-end">${ibtn("pencil", t("ai.review"), 'data-act="compose"')}${ibtn("external-link", t("media.rowView"), "disabled")}${ibtn("world-upload", t("ai.publish"), 'data-act="toast" data-v="' + esc(t("ai.published")) + '"')}${ibtn("trash", t("ai.discard"), 'data-act="delnote"', "danger")}</div>` :  `<div class="rowacts" style="justify-content:flex-end">${ibtn("pencil", t("notes.edit"), `data-act="compose" data-id="${n.id}"`)}${ilink("external-link", t("media.rowView"), "#/n/" + n.id)}${ibtn("link", t("visibility.copyLink"), `data-act="copy" data-v="https://stille-stunde.example/n/${n.id}"`)}${ibtn("trash", t("notes.delete"), 'data-act="delnote"', "danger")}</div>`;
    return `<div class="apage">${phead(t("adminNav.notes"), "message-circle", btn("btn-primary", "plus", t("composer.title"), 'data-act="compose"'))}
      <div class="panel flush only-tbl"><div class="tbl-wrap"><table class="tbl"><caption class="sr-only">${esc(t("notes.listLabel"))}</caption><thead><tr><th scope="col">${esc(t("notes.colText"))}</th><th scope="col">${esc(t("media.colDate"))}</th><th scope="col">${esc(t("media.colStatus"))}</th><th scope="col" class="r">${esc(t("media.colActions"))}</th></tr></thead><tbody>${notes
        .map((n) => `<tr><td class="t" style="max-width:32rem"><b style="font-weight:var(--weight-medium);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden">${esc(n.text)}</b></td><td class="num" style="white-space:nowrap">${window.M5.fmtDT(n.date)}</td><td>${n.ai ? pill("acc", "robot", t("ai.draftPill")) : visPill(n.vis)}</td><td class="a r">${acts(n)}</td></tr>`)
        .join("")}</tbody></table></div></div>
      <ul class="rows cards only-list panel" style="padding:var(--space-2) var(--space-4)" aria-label="${esc(t("notes.listLabel"))}">${notes
        .map((n) => `<li><span class="th">${ic("message-circle")}</span><div><b style="font-weight:var(--weight-medium);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden">${esc(n.text)}</b><span class="m"><span class="num">${window.M5.fmtDT(n.date)}</span></span><div style="margin-top:var(--space-1)">${n.ai ? pill("acc", "robot", t("ai.draftPill")) : visPill(n.vis)}</div></div>${acts(n)}</li>`)
        .join("")}</ul></div>`;
  }

  /* ---------- Sammlungen ---------- */
  function collectionsAdmin() {
    return `<div class="apage">${phead(t("adminNav.collections"), "folders", btn("btn-primary", "folder-plus", t("collection.newButton"), 'data-act="toast" data-v="' + esc(t("collection.created")) + '"'))}
      <ul class="coll-admin" aria-label="${esc(t("collection.listLabel"))}">${COLLECTIONS.map(
        (c) => `<li class="cadmin"><div class="mos">${c.items.slice(0, 4).map((id) => window.M5.mediaEl(byId(id))).join("")}</div><div><h3>${esc(c.title)}</h3><p class="muted xs">${esc(t("collection.itemCount", { n: c.items.length }))}</p></div>
        <div class="foot">${visPill(c.vis)}<div class="rowacts">${ibtn("pencil", t("collection.editAria", { title: c.title }), 'data-act="toast" data-v="' + esc(t("collection.editTitle")) + '"')}${ilink("external-link", t("collection.viewAria", { title: c.title }), "#/c/" + c.id)}${ibtn("trash", t("collection.deleteAria", { title: c.title }), 'data-act="del" data-id="' + c.id + '"', "danger")}</div></div></li>`,
      ).join("")}<li><button class="cadmin add" type="button" data-act="toast" data-v="${esc(t("collection.created"))}" style="width:100%">${ic("folder-plus")}<b>${esc(t("collection.newButton"))}</b><span class="muted xs">${esc(t("collection.emptyBody"))}</span></button></li></ul></div>`;
  }

  /* ---------- Teilen und Feeds ---------- */
  function shareAdmin() {
    return `<div class="apage">${phead(t("adminNav.share"), "rss", btn("btn-primary", "device-floppy", t("share.save"), 'data-act="toast" data-v="' + esc(t("share.saved")) + '"'), { sub: t("share.pageIntro") })}
      <div class="grid12"><section class="panel s7 stack4" aria-labelledby="h-f"><h2 class="panel-h" id="h-f">${esc(t("share.feedsTitle"))}</h2><p class="help">${esc(t("share.feedsIntro"))}</p>
        ${copyField("f1", t("share.feedLabel", { section: t("shell.tabHome") }), "https://stille-stunde.example/feed.xml")}${copyField("f2", t("share.feedLabel", { section: t("media.typePodcasts") }), "https://stille-stunde.example/podcast.xml", t("share.feedsPodcastHint"))}${copyField("f3", t("share.feedLabel", { section: "Ruhige Momente" }), "https://stille-stunde.example/c/ruhige-momente.xml")}</section>
        <section class="panel s5 stack4" aria-labelledby="h-e"><h2 class="panel-h" id="h-e">${esc(t("share.embedTitle"))}</h2><p class="help">${esc(t("share.embedIntro"))}</p>
        <div class="choices" style="grid-template-columns:1fr" role="group" aria-labelledby="h-e">${[["policyAny", "world", 1], ["policyList", "list", 0], ["policyOff", "circle-x", 0]].map(([k, i, on]) => `<button type="button" class="choice" data-act="choice" aria-pressed="${!!on}">${ic(i)}<b>${esc(t("share." + k))}</b><small>${esc(t("share." + k + "Help").split(".")[0] + ".")}</small></button>`).join("")}</div></section>
        <section class="panel s12 stack4" aria-labelledby="h-s" style="grid-column:span 12"><h2 class="panel-h" id="h-s">${esc(t("share.showTitle"))}</h2><p class="help">${esc(t("share.showIntro"))}</p>
          <div class="cols2"><div class="stack4"><div class="field"><label for="st">${esc(t("share.fieldTitle", { max: 120 }).replace(/\{.*\}/, ""))}</label><input class="input" id="st" value="${esc(PODCAST.title)}" /></div><div class="field"><label for="sd">${esc(t("share.fieldDescription"))}</label><textarea class="input" id="sd">${esc(PODCAST.desc)}</textarea></div><div class="field"><label for="sa">${esc(t("share.fieldAuthor"))}</label><input class="input" id="sa" value="Mara Lindner" /></div></div>
          <div class="stack4"><div><span class="lbl-t">${esc(t("share.coverTitle"))}</span><div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;margin-top:var(--space-2)"><img src="${MEDIA}${PODCAST.cover}" alt="${esc(t("share.coverCurrent"))}" width="96" height="96" style="width:6rem;height:6rem;object-fit:cover" /><div class="stack2">${btn("btn-secondary", "photo-up", t("share.coverChange"))}${btn("btn-ghost", "trash", t("share.coverRemove"))}</div></div><p class="help" style="margin-top:var(--space-2)">${esc(t("share.coverHelp"))}</p></div>${sw("sx", t("share.fieldExplicit"), "", false)}</div></div></section></div></div>`;
  }

  /* ---------- Statistik ---------- */
  let range = 30;
  const SF = { type: "all" };
  const VM = { image: 0.9, reel: 0.7, video: 0.4, podcast: 0.3, note: 0.5 }; // Demo: Anteil der Aufrufe je Art
  const PM = { reel: 0.6, video: 0.35, podcast: 0.3 }; // nur Medien mit Wiedergabe
  const SEED = { image: 1, reel: 2, video: 3, podcast: 4, note: 6 };
  const series = (n, k) => Array.from({ length: n }, (_, i) => Math.max(2, Math.round(22 + 14 * Math.sin((i + k) / 3) + (i % 7 === 5 ? 16 : 0) + (i / n) * 12)));
  const enabled = () => ["image", "reel", "video", "podcast", "note"].filter((k) => S.types[k]);
  const sum = (arrs) => arrs.reduce((a, b) => a.map((v, i) => v + b[i]), Array(range).fill(0));
  const vSeries = (ty) => series(range, SEED[ty]).map((v) => Math.round(v * VM[ty]));
  const pSeries = (ty) => (PM[ty] ? series(range, SEED[ty] + 5).map((v) => Math.round(v * PM[ty])) : null);
  const tot = (a) => a.reduce((x, y) => x + y, 0);
  const tname = (ty) => t({ image: "mosaic.chipImages", reel: "mosaic.chipReels", video: "mosaic.chipVideos", podcast: "mosaic.chipPodcasts", note: "mosaic.chipNotes" }[ty]);
  function chart(id, title, data) {
    const mx = Math.max(...data, 1);
    return `<section class="panel s6" aria-labelledby="${id}"><div class="panel-head"><h2 id="${id}">${esc(title)}</h2><span class="muted xs num">${esc(t("stats.total"))} ${tot(data)}</span></div>
      <div class="bars" role="img" aria-label="${esc(title)}: ${esc(t("stats.total"))} ${tot(data)}">${data.map((v, i) => `<i style="--h:${(v / mx) * 100}" title="${i + 1}: ${v}"></i>`).join("")}</div>
      <div class="axis"><span>${esc(t("stats.axisStart", { n: data.length }))}</span><span>${esc(t("stats.axisEnd"))}</span></div></section>`;
  }
  const hash = (str) => [...str].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);
  function stats() {
    const en = enabled();
    if (SF.type !== "all" && !en.includes(SF.type)) SF.type = "all";
    const sel = SF.type === "all" ? en : [SF.type];
    const views = sum(sel.map(vSeries));
    const pl = sel.map(pSeries).filter(Boolean);
    const plays = pl.length ? sum(pl) : null;
    const rows = en.map((ty) => ({ ty, v: tot(vSeries(ty)), p: pSeries(ty) ? tot(pSeries(ty)) : null }));
    const mxv = Math.max(...rows.map((r) => r.v), 1);
    const top = ITEMS.filter((i) => i.vis === "public" && sel.includes(i.type))
      .map((i) => ({ n: i.title || i.text.slice(0, 40), v: Math.round((14 + (hash(i.id) % 80)) * (range / 30) * VM[i.type]) }))
      .sort((x, y) => y.v - x.v).slice(0, 5);
    const tm = Math.max(...top.map((x) => x.v), 1);
    const filt = window.M5.FILTERS.filter((f) => f[0] === "all" || S.types[f[0]]);
    const playsTxt = SF.type === "image" || SF.type === "note" ? `<section class="panel s6" aria-labelledby="c2"><div class="panel-head"><h2 id="c2">${esc(t("stats.playsUnique"))}</h2></div><div class="empty" style="padding:var(--space-4) 0">${ic("player-play")}<p>${esc(t("stats.noPlays", { type: tname(SF.type) }))}</p></div></section>` : chart("c2", t("stats.playsUnique"), plays || Array(range).fill(0));
    return `<div class="apage">${phead(t("adminNav.stats"), "chart-bar", `<div class="seg" role="group" aria-label="${esc(t("stats.range"))}">${[7, 30, 90].map((n) => `<button type="button" data-act="range" data-v="${n}" aria-pressed="${range === n}">${esc(t("stats.rangeDays", { n }))}</button>`).join("")}</div>`, { sub: t("stats.intro").split(":")[0] + "." })}
      <div class="toolbar"><div class="seg filter scroll" role="group" aria-label="${esc(t("stats.typeFilter"))}">${filt.map(([k, i, key]) => `<button type="button" data-act="sty" data-v="${k}" aria-pressed="${SF.type === k}" aria-label="${esc(t(key))}" ${SF.type === k ? "" : `data-tip="${esc(t(key))}"`}>${ic(i)}<span class="lbl">${esc(t(key))}</span></button>`).join("")}</div></div>
      <div class="grid12">${chart("c1", t("stats.viewsUnique"), views)}${playsTxt}
        <section class="panel s7" aria-labelledby="h-t"><div class="panel-head"><h2 id="h-t">${esc(t("stats.topRange", { n: range }))}</h2></div>${top.map((x) => `<div class="toprow"><span>${esc(x.n)}</span><b class="num">${x.v}</b><div class="meter" style="--v:${x.v / tm}" aria-hidden="true"><i></i></div></div>`).join("")}</section>
        <section class="panel s5" aria-labelledby="h-bt"><div class="panel-head"><h2 id="h-bt">${esc(t("stats.byTypeTitle"))}</h2></div><ul>${rows.map((r) => `<li><button type="button" class="tyrow" data-act="sty" data-v="${r.ty}" aria-pressed="${SF.type === r.ty}" aria-label="${esc(t("stats.rowLabel", { type: tname(r.ty), views: r.v, plays: r.p ?? t("stats.none") }))}"><span class="tyn">${ic(TYPEICON[r.ty])}<b>${esc(tname(r.ty))}</b></span><span class="num tyv">${r.v}</span><span class="num tyv muted">${r.p ?? "-"}</span><span class="meter" style="--v:${r.v / mxv}" aria-hidden="true"><i></i></span></button></li>`).join("")}</ul>
          <p class="help" style="margin-top:var(--space-2)">${esc(t("stats.colViews"))} / ${esc(t("stats.colPlays"))}</p></section>
        <section class="panel s12" aria-labelledby="h-n" style="grid-column:span 12"><h2 class="panel-h" id="h-n" style="margin-bottom:var(--space-2)">${esc(t("stats.noteTitle"))}</h2><p class="help">${esc(t("stats.uniqueNote"))}</p><p class="help" style="margin-top:var(--space-2)">${esc(t("stats.notCounted"))}</p><p class="help" style="margin-top:var(--space-2)">${esc(t("stats.retention"))}</p></section></div></div>`;
  }

  /* ---------- Daten ---------- */
  let exporting = false;
  /* Speicherort der Sicherungen: loc server|s3, test idle|testing|ok|error, dirty, secretSaved */
  const BK = { loc: "server", dirty: false, test: "idle", secretSaved: false, f: { endpoint: "", region: "", bucket: "", prefix: "hysocial/", key: "", secret: "" } };
  function bkInit(q) {
    const m = q.get("bk");
    if (!m || BK.init === m) return;
    BK.init = m;
    BK.loc = "s3";
    BK.f = { endpoint: "https://s3.eu-central.example.com", region: "eu-central", bucket: "stille-stunde-backups", prefix: "hysocial/", key: m === "error" ? "" : "AKIA7QX2ELDRM4TN", secret: "" };
    BK.secretSaved = m === "ok" || m === "saved";
    BK.test = m === "ok" ? "ok" : m === "error" ? "error" : "idle";
    BK.dirty = m !== "saved";
  }
  const BACKUPS = [["25.11.2026, 03:00", "14,2 MB", "server", 1], ["24.11.2026, 03:00", "14,0 MB", "server"], ["23.11.2026, 03:00", "13,9 MB", "server"], ["15.11.2026, 03:00", "13,1 MB", "s3"]];
  const place = (l) => pill("", l === "s3" ? "cloud" : "server", t(l === "s3" ? "backupLoc.placeS3" : "backupLoc.placeServer"));
  const bkField = (id, label, key, type = "text", help = "", ac = "off") => `<div class="field"><label for="${id}">${esc(label)}</label><input class="input" id="${id}" data-bk="${key}" type="${type}" value="${esc(BK.f[key])}" autocomplete="${ac}" autocapitalize="off" spellcheck="false" />${help ? `<p class="help">${esc(help)}</p>` : ""}</div>`;
  function bkBox() {
    const s3 = BK.loc === "s3";
    const seg = `<div class="seg" role="group" aria-label="${esc(t("backupLoc.title"))}">${[["server", "server", "backupLoc.server"], ["s3", "cloud", "backupLoc.s3"]].map(([v, i, k]) => `<button type="button" data-act="bkloc" data-v="${v}" aria-pressed="${BK.loc === v}">${ic(i)}${esc(t(k))}</button>`).join("")}</div>`;
    const status = BK.test === "ok" ? `<div class="notice ok" role="status">${ic("circle-check")}<span>${esc(t("backupLoc.testOk"))}</span></div>` : BK.test === "error" ? `<div class="notice bad" role="alert">${ic("alert-triangle")}<span>${esc(t("backupLoc.testFail"))}</span></div>` : BK.test === "testing" ? `<div class="notice" role="status">${ic("hourglass-low")}<span>${esc(t("backupLoc.testing"))}</span></div>` : "";
    const secret = BK.secretSaved
      ? `<div class="field"><span class="lbl-t" id="bks">${esc(t("backupLoc.secret"))}</span><div class="copyfield"><div class="input" role="textbox" aria-readonly="true" aria-labelledby="bks" style="display:flex;align-items:center;gap:var(--space-2);color:var(--text-muted)">&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull; ${pill("ok", "circle-check", t("backupLoc.secretSaved"))}</div>${btn("btn-secondary", "", t("backupLoc.secretChange"), 'data-act="bksecret"')}</div></div>`
      : bkField("bks", t("backupLoc.secret"), "secret", "password", "", "new-password");
    const canSave = BK.dirty && (!s3 || BK.test === "ok");
    return `<form class="bkbox" data-form="bk" novalidate aria-labelledby="h-loc"><div class="bkhead"><h3 id="h-loc">${esc(t("backupLoc.title"))}</h3>${BK.dirty ? pill("warn", "alert-triangle", t("backupLoc.unsaved")) : ""}</div>${seg}
      <p class="help">${esc(t(s3 ? "backupLoc.s3Help" : "backupLoc.serverHelp"))}</p>
      ${s3 ? `<div class="cols2">${bkField("bke", t("backupLoc.endpoint"), "endpoint", "url", t("backupLoc.endpointHelp"))}${bkField("bkr", t("backupLoc.region"), "region")}${bkField("bkb", t("backupLoc.bucket"), "bucket")}${bkField("bkp", t("backupLoc.prefix"), "prefix", "text", t("backupLoc.prefixHelp"))}${bkField("bkk", t("backupLoc.accessKey"), "key")}${secret}</div>
      <div class="bktest">${btn("btn-secondary", "refresh", t(BK.test === "testing" ? "backupLoc.testing" : "backupLoc.test"), `data-act="bktest" ${BK.test === "testing" ? 'aria-busy="true"' : ""}`)}</div>${status}
      <ul class="bknotes">${["backupLoc.secretHint", "backupLoc.encryptedHint", "backupLoc.dataHint"].map((k) => `<li>${ic("info-circle", "ic-sm")}<span>${esc(t(k))}</span></li>`).join("")}</ul>` : `<div class="notice warn">${ic("alert-triangle")}<span>${esc(t("backup.sameDiskNote"))}</span></div>`}
      <div class="notice">${ic("info-circle")}<span>${esc(t("backupLoc.moveHint"))} <button class="linkrow" type="button" data-act="bkgo" style="display:inline-flex;min-height:var(--tap);border:0;background:none">${esc(t("backupLoc.moveLink"))}${ic("arrow-narrow-right")}</button></span></div>
      ${s3 && !canSave && BK.dirty ? `<p class="help">${esc(t("backupLoc.needTest"))}</p>` : ""}
      <div class="sticky-save" style="margin-top:0">${btn("btn-primary", "device-floppy", t("backupLoc.save"), `data-act="bksave" ${canSave ? "" : "disabled"}`)}</div></form>`;
  }
  function data(q) {
    bkInit(q);
    return `<div class="apage">${phead(t("data.title"), "database", "", { sub: t("data.intro") })}
      <div class="grid12"><section class="panel s6 stack4" aria-labelledby="h-ex"><h2 class="panel-h" id="h-ex" style="display:flex;gap:var(--space-2);align-items:center">${ic("file-export")}${esc(t("export.title"))}</h2><p class="help">${esc(t("export.intro"))}</p><div class="notice">${ic("info-circle")}<span>${esc(t("export.sizeHint", { size: "2,4 GB" }))}</span></div>
          ${exporting ? `<div class="meter" style="--v:.4" role="progressbar" aria-valuenow="40" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(t("export.preparing"))}"><i></i></div><p class="help" role="status">${esc(t("export.preparing"))}</p>${btn("btn-secondary", "x", t("export.cancel"), 'data-act="export-stop"')}` : btn("btn-primary", "download", t("export.start"), 'data-act="export"')}</section>
        <section class="panel s6 stack4" aria-labelledby="h-im"><h2 class="panel-h" id="h-im" style="display:flex;gap:var(--space-2);align-items:center">${ic("file-import")}${esc(t("import.title"))}</h2><p class="help">${esc(t("import.intro"))}</p><div class="dropzone" style="padding:var(--space-5)">${ic("upload")}<b>${esc(t("import.choose"))}</b><span class="muted xs">${esc(t("import.chooseHelp"))}</span></div></section>
        <section class="panel s12 flush" id="bk" aria-labelledby="h-bk" style="grid-column:span 12"><div class="panel-head"><h2 id="h-bk">${esc(t("backup.title"))}</h2>${btn("btn-secondary", "history", t("backup.runNow"), 'data-act="backup"')}</div>
          ${bkBox()}
          <div id="bk-list"><div class="tbl-wrap only-tbl"><table class="tbl"><caption class="sr-only">${esc(t("backup.listLabel"))}</caption><thead><tr><th scope="col">${esc(t("backup.colDate"))}</th><th scope="col">${esc(t("backup.colSize"))}</th><th scope="col">${esc(t("backupLoc.colPlace"))}</th><th scope="col">${esc(t("media.colStatus"))}</th><th scope="col" class="r">${esc(t("media.colActions"))}</th></tr></thead><tbody>${BACKUPS.map(([d, sz, l, n]) => `<tr><td class="num">${d}</td><td class="num">${sz}</td><td>${place(l)}</td><td>${n ? pill("ok", "circle-check", t("dash.current")) : pill("", "history", t("dash.older"))}</td><td class="r a"><div class="rowacts" style="justify-content:flex-end">${ibtn("download", t("backupLoc.download"), 'data-act="toast" data-v="' + esc(t("export.started")) + '"')}${ibtn("trash", t("backupLoc.delete"), 'data-act="delbk"', "danger")}</div></td></tr>`).join("")}</tbody></table></div>
          <ul class="rows cards only-list" style="padding:0 var(--space-4) var(--space-2)">${BACKUPS.map(([d, sz, l, n]) => `<li><span class="th">${ic("database")}</span><div><b class="num">${d}</b><span class="m">${sz}</span><div style="margin-top:var(--space-1);display:flex;gap:var(--space-1);flex-wrap:wrap">${place(l)}${n ? pill("ok", "circle-check", t("dash.current")) : pill("", "history", t("dash.older"))}</div></div><div class="rowacts">${ibtn("download", t("backupLoc.download"), 'data-act="toast" data-v="' + esc(t("export.started")) + '"')}${ibtn("trash", t("backupLoc.delete"), 'data-act="delbk"', "danger")}</div></li>`).join("")}</ul></div></section></div></div>`;
  }

  /* ---------- Einstellungen ---------- */
  let tab = "instance";
  /* ---------- KI-Zugang (MCP) ---------- */
  const DT = (d, h, m) => new Date(2026, 10, d, h, m);
  const AI = { on: false, rate: false, keys: [
    { id: 1, name: "Claude Desktop", perm: "rd", created: DT(12, 10, 5), used: DT(25, 9, 14), exp: DT(10, 0, 0, 0), last: "a3f9", st: "active" },
    { id: 2, name: "Auswertung", perm: "r", created: DT(2, 18, 20), used: DT(24, 18, 40), exp: null, last: "71bc", st: "active" },
    { id: 3, name: "Test-Skript", perm: "r", created: new Date(2026, 7, 1, 12, 0), used: new Date(2026, 8, 5, 8, 30), exp: new Date(2026, 8, 30, 12, 0), last: "0d2e", st: "expired" },
    { id: 4, name: "Altes Notebook", perm: "rp", created: new Date(2026, 5, 15, 9, 0), used: new Date(2026, 9, 20, 21, 5), exp: null, last: "9c4a", st: "revoked" },
  ], seen: {}, open: "" };
  AI.keys[0].exp = new Date(2027, 1, 10, 10, 5);
  const AI_TOOLS = [["posts.list", 1], ["posts.get", 1], ["notes.list", 1], ["stats.get", 1], ["notes.create", 1], ["posts.update_meta", 1], ["collections.update", 1], ["profile.get", 1], ["posts.trash", 1], ["collections.list", 1]];
  const AI_DENIED = ["backup.run", "export.start", "settings.update_security", "account.delete", "sessions.list"];
  function aiLog() {
    const rows = [];
    if (!AI.keys.length) return rows;
    const keys = AI.keys.filter((k) => k.st === "active");
    const plan = [
      ["posts.list", 1, ""], ["media.upload_draft", 1, "up:Bild:2,4 MB"], ["notes.create_draft", 1, ""], ["media.upload_draft", 0, "big:Video:48 MB"], ["stats.get", 1, ""],
      ["media.upload_draft", 1, "up:Reel:18,2 MB"], ["posts.get", 1, ""], ["collections.list", 1, ""], ["backup.run", 0, ""], ["media.upload_draft", 1, "up:Podcast-Folge:21,6 MB"],
      ["posts.update_meta", 1, ""], ["notes.list", 1, ""], ["media.upload_draft", 0, "limit:Bild:1,1 MB"], ["profile.get", 1, ""], ["export.start", 0, ""],
      ["media.upload_draft", 1, "up:Video:36,9 MB"], ["posts.list", 1, ""], ["collections.update", 1, ""], ["settings.update_security", 0, ""], ["posts.get", 1, ""],
    ];
    plan.forEach(([tool, ok, d], n) => {
      let detail = "-";
      if (d) { const [kind, type, size] = d.split(":"); detail = t("ai.detailUpload", { type, size }) + (kind === "big" ? ", " + t("ai.denyBig") : kind === "limit" ? ", " + t("ai.denyLimit") : ""); }
      rows.push({ time: new Date(2026, 10, 25, 9 - Math.floor(n / 4), 58 - ((n * 11) % 60)), key: (keys[n % keys.length] || AI.keys[0]).name, tool, ok: !!ok, detail });
    });
    return rows;
  }
  function aiInit(q) {
    const m = q.get("ai");
    if (!m || AI.seen[m]) return;
    AI.seen[m] = 1;
    AI.on = m !== "off";
    AI.rate = m === "rate";
    if (m === "empty") AI.keys = [];
    if (m === "revoked") AI.keys.forEach((k, i) => i < 2 && (k.st = i === 0 ? "revoked" : k.st));
    if (m === "created") AI.open = "created";
    if (m === "newkey") AI.open = "newkey";
  }
  const permPill = (p) => (p === "rp" ? pill("bad", "world-upload", t("ai.permPublish")) : p === "rd" ? pill("acc", "pencil", t("ai.permDraft")) : pill("", "eye", t("ai.permRead")));
  const stPill = (k) => (k.st === "active" ? pill("ok", "circle-check", t("ai.stActive")) : k.st === "expired" ? pill("warn", "hourglass-low", t("ai.stExpired")) : pill("bad", "ban", t("ai.stRevoked")));
  const fdt = (d) => (d ? window.M5.fmtDT(d) : t("ai.never"));
  function aiTab(q) {
    aiInit(q);
    const url = "https://stille-stunde.example/mcp";
    const snippet = `{\n  "mcpServers": {\n    "stille-stunde": {\n      "url": "${url}",\n      "headers": { "Authorization": "Bearer DEIN_SCHLUESSEL" }\n    }\n  }\n}`;
    const main = `<section class="panel stack4" aria-labelledby="h-ai"><h2 class="panel-h" id="h-ai" style="display:flex;gap:var(--space-2);align-items:center">${ic("robot")}${esc(t("ai.title"))}</h2>
      <div class="setbox">${swt("ai-sw", "plug-connected", t("ai.switchLabel"), t("ai.switchHelp"), AI.on, "aison")}</div>
      <h3 class="grp-t">${esc(t("ai.whatTitle"))}</h3><ul class="bknotes" style="font-size:var(--text-sm);color:var(--text)">${["ai.what1", "ai.what2", "ai.what3"].map((k) => `<li>${ic("circle-check", "ic-sm")}<span>${esc(t(k))}</span></li>`).join("")}</ul>
      ${AI.on ? "" : `<div class="notice">${ic("lock")}<span>${esc(t("ai.offNote"))}</span></div>`}</section>`;
    if (!AI.on) return `<div class="stack4">${main}${aiAllowed()}</div>`;
    const keys = AI.keys;
    const rowActs = (k) => `<div class="rowacts" style="justify-content:flex-end">${k.st === "active" ? ibtn("ban", t("ai.revoke"), `data-act="airev" data-id="${k.id}" aria-label="${esc(t("ai.revokeAria", { name: k.name }))}"`, "danger") : '<span class="iconbtn" aria-hidden="true"></span>'}</div>`;
    const keyBlock = !keys.length
      ? `<div class="empty">${ic("key")}<h2>${esc(t("ai.keysEmptyTitle"))}</h2><p>${esc(t("ai.keysEmptyBody"))}</p></div>`
      : `<div class="only-tbl"><div class="tbl-wrap"><table class="tbl"><caption class="sr-only">${esc(t("ai.keysTitle"))}</caption><thead><tr><th scope="col">${esc(t("ai.colName"))}</th><th scope="col">${esc(t("ai.colPerm"))}</th><th scope="col">${esc(t("ai.colCreated"))}</th><th scope="col">${esc(t("ai.colUsed"))}</th><th scope="col">${esc(t("ai.colExpires"))}</th><th scope="col">${esc(t("ai.colState"))}</th><th scope="col" class="r">${esc(t("media.colActions"))}</th></tr></thead><tbody>${keys.map((k) => `<tr><td class="t"><b>${esc(k.name)}</b><span class="xs muted num">…${k.last}</span></td><td>${permPill(k.perm)}</td><td class="num">${window.M5.fmtDate(k.created)}</td><td class="num">${k.used ? fdt(k.used) : esc(t("ai.neverUsed"))}</td><td class="num">${fdt(k.exp)}</td><td>${stPill(k)}</td><td class="a r">${rowActs(k)}</td></tr>`).join("")}</tbody></table></div></div>
        <ul class="rows cards only-list" aria-label="${esc(t("ai.keysTitle"))}">${keys.map((k) => `<li><span class="th">${ic("key")}</span><div><b>${esc(k.name)}</b><span class="m"><span class="num">${esc(t("ai.keyEnd", { last: k.last }))}</span></span><span class="m">${esc(t("ai.colUsed"))}: ${k.used ? fdt(k.used) : esc(t("ai.neverUsed"))}</span><span class="m">${esc(t("ai.colExpires"))}: ${fdt(k.exp)}</span><div style="margin-top:var(--space-1);display:flex;gap:var(--space-1);flex-wrap:wrap">${permPill(k.perm)}${stPill(k)}</div></div>${rowActs(k)}</li>`).join("")}</ul>`;
    const log = aiLog();
    return `<div class="stack4">${AI.rate ? `<div class="notice warn" role="status">${ic("alert-triangle")}<span><b>${esc(t("ai.rateTitle"))}.</b> ${esc(t("ai.rateBody"))}</span></div>` : ""}${main}
      <section class="panel stack4" aria-labelledby="h-as"><h2 class="panel-h" id="h-as">${esc(t("ai.serverTitle"))}</h2>${copyField("ai-url", t("ai.serverLabel"), url)}
        <h3 class="grp-t">${esc(t("ai.howTitle"))}</h3><p class="help">${esc(t("ai.howIntro"))}</p><pre class="code" tabindex="0">${esc(snippet)}</pre>${btn("btn-secondary", "copy", t("ai.copyCode"), `data-act="copy" data-v="${esc(snippet.replace(/\n/g, " "))}"`)}</section>
      <section class="panel stack4" aria-labelledby="h-au"><h2 class="panel-h" id="h-au" style="display:flex;gap:var(--space-2);align-items:center">${ic("cloud")}${esc(t("ai.uploadTitle"))}</h2><ul class="bknotes" style="font-size:var(--text-sm);color:var(--text)">${["ai.uploadSmall", "ai.uploadLarge", "ai.uploadCheck", "ai.uploadLimit", "ai.uploadSpace"].map((k) => `<li>${ic("info-circle", "ic-sm")}<span>${esc(t(k))}</span></li>`).join("")}</ul></section>
      <section class="panel flush" aria-labelledby="h-ak"><div class="panel-head"><h2 id="h-ak">${esc(t("ai.keysTitle"))}</h2>${btn("btn-primary", "plus", t("ai.newKey"), 'data-act="ainew"')}</div>
        ${keys.some((k) => k.st === "expired") ? `<div class="notice warn" style="margin:0 var(--space-4) var(--space-2)">${ic("hourglass-low")}<span>${esc(t("ai.expiredNote"))}</span></div>` : ""}<div style="padding:0 var(--space-4) var(--space-3)">${keyBlock}</div></section>
      ${aiAllowed()}
      <section class="panel flush" aria-labelledby="h-al"><div class="panel-head"><h2 id="h-al">${esc(t("ai.logTitle"))}</h2></div><p class="help" style="padding:0 var(--space-4)">${esc(t("ai.logIntro"))}</p>
        <div style="padding:var(--space-2) var(--space-4) var(--space-3)">${log.length ? `<div class="tbl-wrap"><table class="tbl"><caption class="sr-only">${esc(t("ai.logTitle"))}</caption><thead><tr><th scope="col">${esc(t("ai.colTime"))}</th><th scope="col">${esc(t("ai.colName"))}</th><th scope="col">${esc(t("ai.colTool"))}</th><th scope="col">${esc(t("ai.colDetail"))}</th><th scope="col">${esc(t("ai.colResult"))}</th></tr></thead><tbody>${log.map((r) => `<tr><td class="num" style="white-space:nowrap">${window.M5.fmtDT(r.time)}</td><td>${esc(r.key)}</td><td><code class="tool">${r.tool}</code></td><td class="xs">${esc(r.detail)}</td><td>${r.ok ? pill("ok", "circle-check", t("ai.resOk")) : pill("bad", "ban", t("ai.resDenied"))}</td></tr>`).join("")}</tbody></table></div>` : `<p class="help">${esc(t("ai.logEmpty"))}</p>`}</div></section></div>`;
  }
  function aiAllowed() {
    const g = (title, icon, list, bad) => `<div><h3 class="grp-t" style="margin-bottom:var(--space-2)">${esc(t(title))}</h3><ul class="bknotes" style="font-size:var(--text-sm);color:var(--text)">${list.map((k) => `<li>${ic(icon, "ic-sm")}<span>${esc(t(k))}</span></li>`).join("")}</ul></div>`;
    return `<section class="panel stack4" aria-labelledby="h-aa"><h2 class="panel-h" id="h-aa">${esc(t("ai.allowedTitle"))}</h2><p class="help">${esc(t("ai.allowedIntro"))}</p>
      <div class="cols2">${g("ai.readGroup", "eye", ["ai.readPosts", "ai.readNotes", "ai.readCols", "ai.readStats", "ai.readProfile"])}${g("ai.draftGroup", "pencil", ["ai.dUpload", "ai.dBadge", "ai.dOwn"])}</div>
      ${g("ai.writeGroup", "world-upload", ["ai.wNote", "ai.wMeta", "ai.wCols", "ai.wTrash"])}
      ${g("ai.deniedGroup", "ban", ["ai.d1", "ai.d2", "ai.d3", "ai.d4"])}</section>`;
  }
  function aiNew() {
    let perm = "rd", exp = 90;
    const seg = (name, opts, cur) => `<div class="seg" role="group" aria-label="${esc(t(name))}">${opts.map(([v, k]) => `<button type="button" data-ai="${name}" data-v="${v}" aria-pressed="${cur === v}">${esc(t(k))}</button>`).join("")}</div>`;
    const lv = [["r", "ai.permRead", "ai.permReadHelp", "eye"], ["rd", "ai.permDraft", "ai.permDraftHelp", "pencil"], ["rp", "ai.permPublish", "ai.permPublishHelp", "world-upload"]];
    const d = sheet(`${head(t("ai.newTitle"))}<form class="stack4" novalidate data-form="ainew"><div class="field"><label for="ain">${esc(t("ai.fName"))}</label><input class="input" id="ain" autocomplete="off" maxlength="60" /><p class="help">${esc(t("ai.fNameHelp"))}</p></div>
      <div class="field"><span class="lbl-t" id="aipl">${esc(t("ai.fPerm"))}</span><div class="choices" style="grid-template-columns:1fr" role="group" aria-labelledby="aipl">${lv.map(([v, k, h, i]) => `<button type="button" class="choice" data-ai="ai.fPerm" data-v="${v}" aria-pressed="${perm === v}">${ic(i)}<b>${esc(t(k))}${v === "rd" ? ` ${pill("acc", "circle-check", t("ai.recommended"))}` : ""}</b><small>${esc(t(h))}</small></button>`).join("")}</div><div id="aiwarn" role="status"></div></div>
      <div class="field"><span class="lbl-t">${esc(t("ai.fExpiry"))}</span>${seg("ai.fExpiry", [[30, "ai.exp30"], [90, "ai.exp90"], [365, "ai.exp365"], [0, "ai.expNever"]], exp)}</div>
      <div class="field"><label for="aip">${esc(t("ai.fPassword"))}</label><div class="input-wrap"><input class="input" id="aip" type="password" autocomplete="current-password" style="padding-left:var(--space-3);padding-right:var(--tap)" /><button class="iconbtn" type="button" data-act="pweye" data-for="aip" aria-pressed="false" data-tip="${esc(t("pw.show"))}" aria-label="${esc(t("pw.show"))}">${ic("eye")}</button></div><p class="help">${esc(t("ai.fPasswordHelp"))}</p></div>
      <button class="btn btn-primary btn-block" type="submit" disabled id="aigo">${esc(t("ai.create"))}</button></form>`);
    const form = d.querySelector("form"), go = $("#aigo", d);
    const chk = () => (go.disabled = !($("#ain", d).value.trim() && $("#aip", d).value));
    form.addEventListener("input", chk);
    d.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ai]");
      if (!b) return;
      b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      if (b.dataset.ai === "ai.fPerm") {
        perm = b.dataset.v;
        $("#aiwarn", d).innerHTML = perm === "rp" ? `<div class="notice bad" role="alert">${ic("alert-triangle")}<span>${esc(t("ai.permPublishWarn"))}</span></div>` : "";
      } else exp = Number(b.dataset.v);
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      go.setAttribute("aria-busy", "true");
      go.textContent = t("ai.creating");
      setTimeout(() => aiOnce(d, $("#ain", d).value.trim(), perm, exp), 700);
    });
    $("#ain", d).focus();
  }
  function aiOnce(d, name, perm, exp) {
    const tok = "hys_mcp_" + Array.from({ length: 28 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]).join("");
    const k = { id: Date.now(), name: name || "Neuer Schlüssel", perm, created: new Date(2026, 10, 26, 10, 12), used: null, exp: exp ? new Date(2026, 10, 26 + exp) : null, last: tok.slice(-4), st: "active" };
    const body = `${head(t("ai.onceTitle"))}<div class="stack4"><div class="notice warn" role="alert">${ic("alert-triangle")}<span>${esc(t("ai.onceWarn"))}</span></div>
      <div class="field"><label for="aik">${esc(t("ai.keyLabel"))}</label><div class="copyfield"><input class="input" id="aik" readonly value="${tok}" /></div></div>
      <button class="btn btn-primary btn-block" type="button" data-act="copy" data-v="${tok}">${ic("copy")}${esc(t("ai.onceCopy"))}</button>
      <button class="btn btn-secondary btn-block" type="button" id="aidone">${ic("check")}${esc(t("ai.onceDone"))}</button></div>`;
    $(".sheet-in", d).innerHTML = body;
    $("#aidone", d).addEventListener("click", () => (AI.keys.unshift(k), d.close(), render()));
    d.addEventListener("close", () => !AI.keys.includes(k) && (AI.keys.unshift(k), render()), { once: true });
    $("#aik", d).select();
  }
  function aiHook() {
    if (!AI.open) return;
    const o = AI.open;
    AI.open = "";
    setTimeout(() => (o === "created" ? (aiNew(), setTimeout(() => ((document.querySelector("#ain").value = "Claude Desktop"), aiOnce(document.querySelector("#dlg"), "Claude Desktop", "rd", 90)), 50)) : aiNew()), 80);
  }
  function settings(q) {
    if (q.get("tab")) tab = q.get("tab");
    const tabs = [["instance", "world", "settings.tabInstance"], ["look", "palette", "settings.tabLook"], ["security", "shield-lock", "settings.tabSecurity"], ["ai", "robot", "settings.tabAi"]];
    let body = "";
    if (tab === "instance")
      body = `<section class="panel stack4" aria-labelledby="h-i"><h2 class="panel-h" id="h-i">${esc(t("account.instanceTitle"))}</h2><p class="help">${esc(t("account.instanceIntro"))}</p>
        <div class="cols2"><div class="field"><label for="in">${esc(t("account.fieldName"))}</label><input class="input" id="in" value="Stille Stunde" /><p class="help">${esc(t("account.fieldNameHelp"))}</p></div><div class="field"><label for="il">${esc(t("account.fieldLanguage"))}</label><select class="input" id="il"><option>Deutsch</option><option>English</option></select><p class="help">${esc(t("account.fieldLanguageHelp"))}</p></div></div>
        <h3 class="grp-t">${esc(t("types.groupTitle"))}</h3><p class="help" style="margin-top:calc(-1 * var(--space-2))">${esc(t("types.groupHelp"))}</p>
        <div class="setbox" role="group" aria-label="${esc(t("types.groupTitle"))}">${[["image", "photo", "mosaic.chipImages", "types.imageHelp"], ["reel", "movie", "mosaic.chipReels", "types.reelHelp"], ["video", "video", "mosaic.chipVideos", "types.videoHelp"], ["podcast", "microphone", "mosaic.chipPodcasts", "types.podcastHelp"], ["note", "message-circle", "mosaic.chipNotes", "types.noteHelp"]]
          .map(([k, i2, tk, hk]) => swt("ty-" + k, i2, t(tk), t(hk), S.types[k], "type", k, S.types[k] && Object.values(S.types).filter(Boolean).length === 1, t("types.lastHint")))
          .join("")}</div><p class="help">${esc(t("types.offHint"))}</p>
        <h3 class="grp-t">${esc(t("types.groupPlayback"))}</h3><div class="setbox">${swt("s2", "player-play", t("prefs.autoplayLabel"), t("prefs.autoplayHelp"), true, "sw")}</div>
        <h3 class="grp-t">${esc(t("types.groupStats"))}</h3><div class="setbox">${swt("s3", "chart-bar", t("account.statsLabel"), t("account.statsHelp"), true, "sw")}</div></section>`;
    else if (tab === "ai") ((body = aiTab(q)), aiHook());
    else if (tab === "look")
      body = `<div class="stack4"><section class="panel stack4" aria-labelledby="h-l"><h2 class="panel-h" id="h-l">${esc(t("theme.skinLegend"))}</h2><p class="help">${esc(t("theme.skinHelp"))}</p>
        <div class="skins" role="group" aria-labelledby="h-l">${["standard", "warm", "kontrast"].map((k) => `<button type="button" class="skin" data-act="skin" data-v="${k}" aria-pressed="${S.skin === k}"><span class="sw" data-skin="${k}"><i style="background:var(--bg)"></i><i style="background:var(--surface)"></i><i style="background:var(--accent)"></i><i style="background:var(--text)"></i></span><b>${S.skin === k ? ic("circle-check", "ic-sm") : ""}${esc(t("theme." + k))}</b><span class="help">${esc(t("theme." + k + "Help"))}</span></button>`).join("")}</div>
        </section>
        <section class="panel stack4" aria-labelledby="h-br"><h2 class="panel-h" id="h-br">${esc(t("settings.browserTitle"))}</h2><p class="help">${esc(t("settings.browserHelp"))}</p>
          <div class="setbox"><div class="setrow"><span>${esc(t("app.language"))}</span>${window.M5.segLang()}</div><div class="setrow"><span>${esc(t("theme.modeLegend"))}</span>${window.M5.segTheme()}</div></div></section></div>`;
    else
      body = `<div class="grid12"><section class="panel s7 stack4" aria-labelledby="h-m"><h2 class="panel-h" id="h-m">${esc(t("account.methodsTitle"))}</h2><p class="help">${esc(t("account.methodsIntro"))}</p>
        <ul class="rows">${[["key", t("account.kindPassword"), t("account.addedOn", { date: "02.09.2026" })], ["fingerprint", "MacBook (Passkey)", t("account.lastUsedOn", { date: "25.11.2026" })]].map(([i, n, m]) => `<li><span class="th">${ic(i)}</span><div><b>${esc(n)}</b><span class="m">${esc(m)}</span></div>${ibtn("trash", t("account.removeAria", { name: n }), 'data-act="toast" data-v="' + esc(t("account.removeLast")) + '"', "danger")}</li>`).join("")}</ul>${btn("btn-secondary", "plus", t("account.passkeyAdd"))}</section>
        <section class="panel s5 stack4" aria-labelledby="h-c2"><h2 class="panel-h" id="h-c2">${esc(t("account.codesTitle"))}</h2><p class="help">${esc(t("account.codesIntro"))}</p><div class="notice warn">${ic("alert-triangle")}<span>${esc(t("account.codesWarn"))}</span></div>${btn("btn-secondary", "refresh", t("account.codesRegenerate"))}</section>
        <section class="panel s12 stack4" aria-labelledby="h-pw" style="grid-column:span 12"><h2 class="panel-h" id="h-pw">${esc(t("account.passwordTitle"))}</h2><p class="help">${esc(t("account.passwordIntro"))}</p><div class="field" style="max-width:25rem"><label for="p1">${esc(t("account.passwordCurrent"))}</label><div class="input-wrap"><input class="input" id="p1" type="password" autocomplete="current-password" style="padding-left:var(--space-3);padding-right:var(--tap)" /><button class="iconbtn" type="button" data-act="pweye" data-for="p1" aria-pressed="false" data-tip="${esc(t("pw.show"))}" aria-label="${esc(t("pw.show"))}">${ic("eye")}</button></div></div>${window.M5.pwBlock("s", "account.passwordNew", "account.passwordRepeat")}${btn("btn-primary", "", t("account.passwordSave"), 'data-pw-submit disabled data-act="toast" data-v="' + esc(t("account.passwordChanged")) + '"')}</section></div>`;
    return `<div class="apage">${phead(t("adminNav.settings"), "settings", tab === "security" || tab === "ai" ? "" : btn("btn-primary", "device-floppy", t("account.instanceSave"), 'data-act="toast" data-v="' + esc(t("account.instanceSaved")) + '"'))}
      <div class="tabs" role="tablist" aria-label="${esc(t("adminNav.settings"))}">${tabs.map(([k, i, key]) => `<button type="button" role="tab" data-act="tab" data-v="${k}" aria-selected="${tab === k}">${ic(i, "ic-sm")}${esc(t(key))}</button>`).join("")}</div>${body}</div>`;
  }

  /* ---------- Mehr (mobil) ---------- */
  function more() {
    const l = [["folders", "adminNav.collections", "#/admin/collections"], ["rss", "adminNav.share", "#/admin/share"], ["chart-bar", "adminNav.stats", "#/admin/stats"], ["database", "adminNav.data", "#/admin/data"], ["settings", "adminNav.settings", "#/admin/settings"]];
    return `<div class="apage">${phead(t("adminBar.more"), "menu-2")}<div class="moreadmin">${l.map(([i, k, h]) => `<a class="navcard" href="${h}">${ic(i)}${esc(t(k))}${ic("chevron-right")}</a>`).join("")}</div>
      <div class="moreadmin" style="margin-top:var(--space-2)"><a class="navcard" href="#/admin/settings?tab=look">${ic("adjustments")}${esc(t("accountMenu.appearance"))}${ic("chevron-right")}</a></div>
      <div class="moreadmin" style="margin-top:var(--space-5)"><a class="navcard" href="#/">${ic("world")}${esc(t("adminBar.toSite"))}${ic("chevron-right")}</a><button class="navcard" type="button" data-act="logout" style="color:var(--danger);width:100%;text-align:left">${ic("logout")}${esc(t("accountMenu.logout"))}</button></div></div>`;
  }

  /* ---------- Einstieg und Aktionen ---------- */
  function renderAdmin(sub, id, R) {
    if (!S.owner) return `<div class="apage"><div class="empty">${ic("lock")}<h1 class="h1">${esc(t("login.title"))}</h1><p>${esc(t("admin.loadError"))}</p><a class="btn btn-primary" href="#/login">${esc(t("login.submit"))}</a></div></div>`;
    return { "": dashboard, media: () => (id ? editMedia(id, R.q) : mediaList(R.q)), upload: () => upload(R.q), notes: notesAdmin, collections: collectionsAdmin, share: shareAdmin, stats, data: () => data(R.q), settings: () => settings(R.q), more }[sub]?.() ?? dashboard();
  }
  function confirm(title, body, label, onOk) {
    const d = sheet(`${head(title)}<p style="margin-bottom:var(--space-4)">${esc(body)}</p><div style="display:flex;gap:var(--space-2);justify-content:flex-end">${btn("btn-secondary", "", t("media.deleteCancel"), 'data-act="close"')}${btn("btn-danger", "trash", label, 'data-act="confirm-ok"')}</div>`);
    d.querySelector('[data-act="confirm-ok"]').addEventListener("click", () => (d.close(), onOk()));
  }
  function act(a, el, v) {
    const m = {
      mtype: () => ((ML.type = v), render()),
      mreset: () => ((ML.type = "all"), (ML.vis = "all"), (ML.q = ""), render()),
      retry: () => toast(t("media.retrying")),
      del: () => {
        const it = POSTS().find((i) => i.id === el.dataset.id);
        confirm(t("media.deleteTitle"), t("media.deleteBody", { title: it ? it.title : t("collection.deleteTitle") }), t("media.deleteConfirm"), () => (toast(t("media.deleted")), location.hash.includes("media/") && go("#/admin/media")));
      },
      delnote: () => confirm(t("notes.deleteTitle"), t("notes.deleteBody"), t("notes.deleteConfirm"), () => toast(t("notes.deleted"))),
      save: () => ((dirty = false), $("#dirty") && ($("#dirty").hidden = true), toast(t("media.saved"))),
      choice: () => {
        $$(".choice", el.parentElement).forEach((b) => b.setAttribute("aria-pressed", String(b === el)));
        dirtyOn();
      },
      rmtag: () => (el.closest(".pill").remove(), dirtyOn()),
      type: () => {
        if (S.types[v] && Object.values(S.types).filter(Boolean).length === 1) return;
        S.types[v] = !S.types[v];
        render();
        $(`#ty-${v}`)?.closest(".switch")?.querySelector("button")?.focus();
        toast(t("types.changed"));
      },
      sw: () => el.setAttribute("aria-checked", String(el.getAttribute("aria-checked") !== "true")),
      tab: () => ((tab = v), render()),
      skin: () => ((S.skin = v), render()),
      ptup: () => $("#pf")?.click(),
      ptpick: () => pPick(POSTS().find((x) => x.id === el.dataset.id)),
      ptreset: () => {
        window.M5.setPoster(el.dataset.id, null);
        PS[el.dataset.id] = { st: "idle", err: "", warn: "" };
        render();
        toast(t("poster.resetDone"));
      },
      mai: () => ((ML.ai = !ML.ai), render()),
      aipub: () => {
        const it = EXTRA.find((x) => x.id === el.dataset.id);
        confirm(t("ai.publishTitle"), t("ai.publishBody", { title: it.title }), t("ai.publishConfirm"), () => (Object.assign(it, { ai: false, vis: "public" }), render(), toast(t("ai.published"))));
      },
      aidisc: () => {
        const it = EXTRA.find((x) => x.id === el.dataset.id);
        confirm(t("ai.discardTitle"), t("ai.discardBody", { title: it.title }), t("ai.discardConfirm"), () => (EXTRA.splice(EXTRA.indexOf(it), 1), location.hash.includes("media/") ? go("#/admin/media") : render(), toast(t("ai.discarded"))));
      },
      aipuball: () => confirm(t("ai.publishTitle"), t("ai.bulkPublishBody", { n: EXTRA.filter((x) => x.ai).length }), t("ai.publishConfirm"), () => (EXTRA.filter((x) => x.ai).forEach((x) => Object.assign(x, { ai: false, vis: "public" })), render(), toast(t("ai.published")))),
      aidiscall: () => confirm(t("ai.discardTitle"), t("ai.bulkDiscardBody", { n: EXTRA.filter((x) => x.ai).length }), t("ai.discardConfirm"), () => (EXTRA.filter((x) => x.ai).forEach((x) => EXTRA.splice(EXTRA.indexOf(x), 1)), render(), toast(t("ai.discarded")))),
      aison: () => ((AI.on = !AI.on), render(), toast(t(AI.on ? "ai.enabled" : "ai.disabled"))),
      ainew: () => aiNew(),
      airev: () => {
        const k = AI.keys.find((x) => x.id === Number(el.dataset.id));
        confirm(t("ai.revokeTitle"), t("ai.revokeBody", { name: k.name }), t("ai.revokeConfirm"), () => ((k.st = "revoked"), render(), toast(t("ai.revoked"))));
      },
      sty: () => ((SF.type = v), render()),
      range: () => ((range = Number(v)), render()),
      backup: () => toast(t("backup.runDone")),
      export: () => ((exporting = true), render(), setTimeout(() => ((exporting = false), toast(t("export.started")), render()), 2400)),
      bkloc: () => ((BK.loc = v), (BK.dirty = true), (BK.test = "idle"), render()),
      bktest: () => {
        BK.test = "testing";
        render();
        setTimeout(() => ((BK.test = BK.f.key && BK.f.endpoint && BK.f.bucket ? "ok" : "error"), render(), $("#bk .notice[role]")?.scrollIntoView({ block: "nearest" })), 1200);
      },
      bksecret: () => ((BK.secretSaved = false), (BK.dirty = true), (BK.test = "idle"), render(), $("#bks")?.focus()),
      bksave: () => ((BK.dirty = false), (BK.secretSaved = BK.loc === "s3" || BK.secretSaved), render(), toast(t("backupLoc.saved"))),
      bkgo: () => $("#bk-list")?.scrollIntoView({ block: "start" }),
      delbk: () => confirm(t("backupLoc.delete"), t("notes.deleteBody"), t("media.deleteConfirm"), () => toast(t("media.deleted"))),
      "export-stop": () => ((exporting = false), toast(t("export.cancelled")), render()),
    }[a];
    m?.();
  }
  function dirtyOn() {
    dirty = true;
    const d = $("#dirty");
    if (d) d.hidden = false;
  }
  document.addEventListener("input", (e) => {
    if (e.target.dataset.bk) {
      BK.f[e.target.dataset.bk] = e.target.value;
      BK.dirty = true;
      if (BK.test !== "idle") ((BK.test = "idle"), $("#bk .notice[role]")?.remove());
      const sv = $('[data-act="bksave"]');
      if (sv) sv.disabled = BK.loc === "s3";
    }
    if (e.target.closest('[data-form="edit"]')) dirtyOn();
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "pf" && e.target.files[0]) {
      const it = POSTS().find((x) => x.id === e.target.dataset.id);
      PS[it.id] = { st: "loading", err: "", warn: "" };
      render();
      pCheck(e.target.files[0], it, (r) => {
        setTimeout(() => {
          if (r.err) PS[it.id] = { st: "error", err: r.err, warn: "" };
          else {
            window.M5.setPoster(it.id, r.url);
            PS[it.id] = { st: "idle", err: "", warn: r.warn };
            toast(t("poster.saved"));
          }
          render();
        }, 700);
      });
    }
    if (e.target.dataset.change === "mvis") ((ML.vis = e.target.value), render());
  });
  function submit(f) {
    if (f.dataset.form === "mlist") {
      ML.q = new FormData(f).get("q").toString();
      render();
      $('[data-form="mlist"] input')?.focus();
    }
  }
  window.M5.admin = { render: renderAdmin, act, submit };
})();
