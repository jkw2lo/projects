/* Projects · Jen
   A portfolio built from each project's own overview (<repo>/overview/overview.json),
   so nothing here is copied: edit an overview and this site follows. What's shown, in
   what order and what's featured is site.json.

   Pages (one HTML file, routed by the hash):
     ./                 home: intro, featured projects, every project with filters
     ./#recipe-book     a project, laid out from its overview
     ./#photobook-studio/japanese-teas-poster   something a project made, from its links in site.json
     ./#resume          the resume, from resume.json, with resume.pdf to download (in edit
                        mode, a form for adding to it)
     ./#stats           views, for the signed-in owner only

   The home page can also have a timeline of the month each project started, from timeline.json
   (made from commit history by tools/timeline.mjs, which a workflow runs daily). It's turned
   on and off with site.json's "timeline", which edit mode has a switch for.

   Edit mode signs in to GitHub and makes the text editable in place; Save commits the
   changes to site.json or that project's overview.json; the resume is a form instead. In a browser that
   has opened the stats page, the nav shows Views and Edit; visitors never see them.

   Views are counted quietly, once per visit, in Firestore's showcase_visits (the code
   and the time, nothing else): "pf" for the home page, "pf-<tag>" when the link had
   ?ref=<tag> (or the older ?for=<tag>), "pp-<slug>" for a project page ("pt-<4-character code for the slug>-<tag>" when the
   link was tagged, to fit Firestore's 24 characters), and "rv" / "rd" for viewing and downloading the
   resume (each with "-<tag>" when the link was tagged). Software-driven browsers get "a-" in front. Nothing is counted off the live site,
   or in a browser that has opened the stats page. */
(function () {
  "use strict";

  var DOCS = "https://firestore.googleapis.com/v1/projects/github-projects-5d4e4/databases/(default)/documents/";
  var API_KEY = "AIzaSyBeIyBs3FtSx9T_wlJHsCqkfxZkhbX3Qhk";
  var FIREBASE = {
    apiKey: API_KEY,
    authDomain: "github-projects-5d4e4.firebaseapp.com",
    projectId: "github-projects-5d4e4",
    storageBucket: "github-projects-5d4e4.firebasestorage.app",
    messagingSenderId: "745706177240",
    appId: "1:745706177240:web:8e3f1f92ceafb1fa444dad"
  };
  var LIVE = location.hostname === "jkw2lo.github.io";
  var ME = "projects:me"; // set once you've opened #stats here: this browser isn't counted

  var OWNER = "jkw2lo", SITE = "projects"; // this site's own repo, where site.json lives
  var HOME = "https://jkw2lo.github.io/projects/"; // absolute, so links still work in resume.pdf

  var main = document.getElementById("main");
  var site = null, pages = {}, timeline = null, resume = null, all = [], bySlug = {}, byRepo = {}, groups = {}, filter = "all", moreOpen = false;

  // ---------- helpers ----------
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var str = function (v, max) { return typeof v === "string" ? v.trim().slice(0, max || 600) : ""; };
  var list = function (v, max) { return Array.isArray(v) ? v.slice(0, max) : []; };
  function safeUrl(u, base) {
    if (!u) return "";
    try { var url = new URL(u, base); return /^https?:$/.test(url.protocol) ? url.href : ""; } catch (e) { return ""; }
  }
  function inkOn(hex) {
    var n = parseInt(hex.slice(1), 16);
    var rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) {
      v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 0.4 ? "#141414" : "#ffffff";
  }
  var slugify = function (s) { return s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); };
  var svg = function (path) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + path + "</svg>"; };
  var ARROW = svg('<path d="M5 12h14M13 6l6 6-6 6"/>');
  var OUT = svg('<path d="M7 17L17 7M9 7h8v8"/>');
  var BACK = svg('<path d="M19 12H5M11 18l-6-6 6-6"/>');
  var vars = function (p) { return ' style="--accent:' + p.accent + ";--on-accent:" + p.ink + '"'; };
  function img(p, shot, cls) {
    var src = shot && safeUrl(str(shot.src, 300), p.base);
    if (!src) return "";
    return '<img src="' + esc(src) + '" alt="' + esc(str(shot.alt, 200)) + '"' + (cls === "eager" ? "" : ' loading="lazy"') + ">";
  }

  // ---------- quiet view counting ----------
  // A link to send carries its tag as ?ref=<tag> (older links: ?for=<tag>). The page takes it out of
  // the address bar once read, so visitors only see the plain address, and remembers it for the visit.
  var tag = "";
  try {
    var q = new URLSearchParams(location.search);
    if (q.has("ref") || q.has("for")) {
      tag = (q.get("ref") || q.get("for") || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 16);
      q.delete("ref"); q.delete("for");
      history.replaceState(history.state, "", location.pathname + (String(q) ? "?" + q : "") + location.hash);
      if (tag) sessionStorage.setItem("projects:tag", tag);
    } else tag = sessionStorage.getItem("projects:tag") || "";
  } catch (e) {}
  var isMe = function () { try { return !!localStorage.getItem(ME); } catch (e) { return false; } };
  var tagged = function (k) { return tag ? k + "-" + tag : k; };
  // a browser driven by software (headless Chrome, test tools, Claude's own browser, search
  // crawlers): its visits are still counted, but as "a-<code>", so Views keeps them apart
  var AUTO = (function () {
    try { return navigator.webdriver === true || /HeadlessChrome|Claude\/|Electron\/|Playwright|Puppeteer|Lighthouse|bot\b|crawl|spider|slurp|facebookexternalhit/i.test(navigator.userAgent || ""); }
    catch (e) { return false; }
  })();
  // a project's slug as 4 characters, so a tagged project visit fits in 24: "pt-" + this + "-" + tag
  function shortSlug(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return ("000" + (h % 1679616).toString(36)).slice(-4);
  }
  function count(k) {
    if (AUTO) k = "a-" + k;
    if (!LIVE || isMe()) return;
    try {
      if (sessionStorage.getItem("projects:seen:" + k)) return;
      sessionStorage.setItem("projects:seen:" + k, "1");
    } catch (e) {}
    try {
      fetch(DOCS + "showcase_visits?key=" + API_KEY, {
        method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { k: { stringValue: k.slice(0, 24) }, at: { timestampValue: new Date().toISOString() } } })
      }).catch(function () {});
    } catch (e) {}
  }

  // ---------- loading ----------
  main.innerHTML = '<p class="loading wrap">Loading projects…</p>';
  var resumeReady = fetch("resume.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { resume = d && d.name ? d : null; }, function () {});
  var timelineReady = fetch("timeline.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; })
    .then(function (t) { timeline = t && t.projects ? t : null; }, function () {});
  // what this site adds to each project's page, by repo (its overview has the rest)
  var pagesReady = fetch("pages.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : {}; })
    .then(function (d) { pages = d || {}; }, function () {});
  var page = function (p) { return pages[p.repo] || {}; };
  // a project that has a newer version keeps its page, reached from the newer one's ("earlier" in
  // pages.json: { repo, title, text, button, open }) and left out of the lists of projects
  var earlierOf = function (p) { var e = page(p).earlier; return e && e.repo !== p.repo && byRepo[e.repo] || null; };
  var newerOf = function (p) { return all.filter(function (q) { return earlierOf(q) === p; })[0] || null; };
  var current = function () { return all.filter(function (p) { return !newerOf(p); }); };
  fetch("site.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (s) {
    site = s;
    (s.groups || []).forEach(function (g) { groups[g.id] = g.label; });
    if (s.brand || s.name) document.getElementById("brand").textContent = s.brand || s.name;
    if (s.name) {
      document.getElementById("footName").textContent = "© " + new Date().getFullYear() + " " + s.name;
    }
    if (s.github) document.getElementById("navGithub").href = s.github;
    if (s.github) document.getElementById("footGithub").href = s.github;
    return Promise.all((s.projects || []).map(function (entry) {
      var repo = String(entry.repo || "");
      if (!/^[A-Za-z0-9._-]+$/.test(repo) || entry.hidden) return null; // "hidden": left out everywhere here
      // a project that only runs on a computer (no Pages site) keeps its overview here, in local/<repo>/;
      // so does one whose app lives somewhere else ("app": its address, for the Open button)
      var local = str(entry.local, 80), app = safeUrl(str(entry.app, 300), location.href);
      var here = !!(local || app);
      var base = new URL(here ? "local/" + repo + "/" : "../" + repo + "/overview/", location.href).href;
      return fetch(base + "overview.json", { cache: "no-cache" })
        .then(function (r) { return r.ok ? r.json() : null; }, function () { return null; })
        .then(function (d) {
          if (!d) return null;
          var accent = /^#[0-9a-f]{6}$/i.test(d.accent || "") ? d.accent : "#141414";
          var name = str(d.name, 60) || repo;
          return {
            repo: repo, d: d, base: base, open: str(entry.open, 24) || "Open the app", openNote: str(entry.openNote, 200), tryIt: str(entry.open, 24) || "Try it out", name: name, slug: slugify(name), group: entry.group || "", local: local, here: here,
            // extra buttons on the project page, e.g. a finished file the app made
            // (with an "image", it's shown on a page of its own here rather than opened)
            links: list(entry.links, 3).map(function (l) {
              l = l || {};
              var at = function (k) { return safeUrl(str(l[k], 300), location.href); };
              return { label: str(l.label, 40), url: at("url"), image: at("image"), note: str(l.note, 200), alt: str(l.alt, 300), button: str(l.button, 40), setup: setupOf(l.setup) };
            })
              .filter(function (l) { return l.label && l.url; }),
            examples: examples(entry.examples),
            accent: accent, ink: inkOn(accent), url: app || (local ? "" : "https://jkw2lo.github.io/" + repo + "/"),
            // its code on GitHub, for the nerdy details: every Pages project, and a local one whose repo is public ("source": true) or whose code is somewhere else ("source": its address)
            source: typeof entry.source === "string" ? safeUrl(entry.source, location.href) : !local || entry.source === true ? "https://github.com/jkw2lo/" + repo : ""
          };
        });
    }));
  }).then(function (items) {
    return Promise.all([timelineReady, resumeReady, pagesReady]).then(function () { return items; });
  }).then(function (items) {
    all = items.filter(Boolean);
    all.forEach(function (p) { bySlug[p.slug] = p; byRepo[p.repo] = p; });
    navLinks();
    contactPop();
    route();
    window.addEventListener("hashchange", route);
    startNudge();
  }).catch(function () {
    main.innerHTML = '<p class="loading wrap">Something went wrong loading the projects. Try again in a moment.</p>';
  });

  function route() {
    var h = decodeURIComponent(location.hash.slice(1));
    document.body.classList.remove("on-project");
    if (h === "stats") return renderStats();
    if (h === "resume" && editing) { startDraft(); if (resumeView === "preview") renderResume(tidy(draft)); else renderResumeForm(); }
    else if (h === "resume" && resume) renderResume();
    else if (h === "resume" && isMe()) renderNoResume();
    else if (bySlug[h]) renderProject(bySlug[h]);
    else if (outputAt(h)) renderOutput(outputAt(h));
    else renderHome(h);
    armEditor();
  }

  var brand = function () { return site.brand || (site.title || "Projects") + " · " + (site.name || ""); };

  // ---------- nav ----------
  // the site's own links go before GitHub; owner links go at the very end, set apart
  function navLink(id, label, href, last) {
    var a = document.createElement("a");
    a.id = id; a.href = href; a.textContent = label;
    document.querySelector(".nav nav").insertBefore(a, last ? null : document.getElementById("navGithub"));
    return a;
  }
  function navLinks() {
    resumeLink();
    if (isMe()) ownerLinks();
  }
  // dotted, like the owner links, until there's a resume visitors can see
  function resumeLink() {
    if (!resume && !isMe()) return;
    (document.getElementById("navResume") || navLink("navResume", "Resume", "./#resume")).className = resume ? "" : "owner";
  }
  function beginEdit() {
    if (!editing) firebase().then(editSignIn, function () { sheet("Couldn’t load the sign-in library. Check the connection and try again."); });
  }
  // only in a browser that has opened the stats page
  function ownerLinks() {
    if (document.getElementById("navEdit")) return;
    resumeLink();
    navLink("navViews", "Views", "./#stats", true).className = "owner first";
    navLink("navEdit", "Edit", "#", true).className = "owner";
    firebase().catch(function () {}); // loaded ahead, so the sign-in popups open straight from a click
    document.getElementById("navEdit").addEventListener("click", function (e) { e.preventDefault(); beginEdit(); });
  }

  // ---------- getting in touch ----------
  // the email address itself, to read or copy; nothing opens
  function emailChip(attrs) {
    return site.email ? '<span class="email"><span class="email-at"' + (attrs || "") + ">" + esc(site.email) + "</span>" +
      '<button type="button" data-copy aria-live="polite">Copy</button></span>' : "";
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-copy]");
    if (!b) return;
    var at = b.parentNode.querySelector(".email-at");
    var say = function (t) { b.textContent = t; setTimeout(function () { b.textContent = "Copy"; }, 2000); };
    // no clipboard? leave the address selected instead
    var select = function () { getSelection().selectAllChildren(at); say("Selected"); };
    if (navigator.clipboard) navigator.clipboard.writeText(at.textContent.trim()).then(function () { say("Copied"); }, select);
    else select();
  });
  // the nav's Get in touch button drops the address down
  function contactPop() {
    var btn = document.getElementById("navContact"), pop = null;
    if (!site.email) return;
    btn.hidden = false;
    var close = function () {
      if (!pop) return;
      pop.remove(); pop = null;
      btn.setAttribute("aria-expanded", "false");
    };
    btn.addEventListener("click", function () {
      if (pop) return close();
      pop = document.createElement("div");
      pop.className = "contact-pop";
      pop.innerHTML = "<p>Here’s my email:</p>" + emailChip();
      btn.insertAdjacentElement("afterend", pop);
      btn.setAttribute("aria-expanded", "true");
    });
    document.addEventListener("click", function (e) { if (pop && !pop.contains(e.target) && !btn.contains(e.target)) close(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && pop) { close(); btn.focus(); } });
    window.addEventListener("hashchange", close);
  }

  // ---------- home ----------
  var lastSlug = "";
  // words between *asterisks* in the headline are set in the site's colour
  // (a hyphenated word stays on one line)
  var accented = function (t) { return esc(t).replace(/[\w]+(-\w+)+/g, '<span class="nb">$&</span>').replace(/\*([^*]+)\*/g, "<em>$1</em>"); };
  function secHead(n, id, title, aside) {
    return '<div class="sec-head"><span class="num" aria-hidden="true">0' + n + '</span><h2 id="' + id + '">' + title + "</h2>" +
      (aside ? '<span class="count">' + aside + "</span>" : "") + "</div>";
  }
  function renderHome(anchor) {
    document.title = brand();
    var featured = featuredRepos().map(function (r) { return byRepo[r]; }).filter(Boolean);
    var used = {}, n = 0;
    var more = moreProjects();
    more.forEach(function (p) { used[p.group] = (used[p.group] || 0) + 1; });
    var gs = (site.groups || []).filter(function (g) { return used[g.id]; });
    // back from a featured project: show that one
    var was = featured.map(function (p) { return p.slug; }).indexOf(lastSlug);
    if (was >= 0) homeReel.at = was;
    main.innerHTML =
      '<section class="hero wrap">' +
        "<h1" + ed("@site", "headline") + ">" + (editing ? esc : accented)(site.headline || "") + "</h1>" +
        (site.intro || editing ? "<p" + ed("@site", "intro") + ">" + esc(site.intro || "") + "</p>" : "") +
      "</section>" +
      (featured.length || editing ? '<section class="wrap sec first" aria-labelledby="featuredTitle">' +
        secHead(++n, "featuredTitle", "Featured") + (editing ? picker("featured") : "") +
        (featured.length ? reel(featured) : "") + "</section>" : "") +
      '<section class="wrap sec" id="work" aria-labelledby="workTitle">' +
        secHead(++n, "workTitle", "More projects", more.length + " projects") + (editing ? picker("showFirst") : "") +
        (gs.length > 1 ? '<ul class="filters" aria-label="Filter by area">' +
          [["all", "All", more.length]].concat(gs.map(function (g) { return [g.id, g.label, used[g.id]]; })).map(function (f) {
            return '<li><button type="button" data-filter="' + f[0] + '" aria-pressed="' + (filter === f[0]) + '">' + esc(f[1]) + '<span class="n">' + f[2] + "</span></button></li>";
          }).join("") + "</ul>" : "") +
        '<ul class="grid" id="grid"></ul>' +
        '<p class="more" id="more" hidden><button type="button" class="btn">Show all ' + more.length + " projects</button></p>" +
      "</section>" + timelineSection(++n) + closing();
    reelStart();
    // back from a project further down the list: open it up again
    if (more.map(function (p) { return p.slug; }).indexOf(lastSlug) >= FIRST) moreOpen = true;
    renderGrid();
    document.getElementById("more").addEventListener("click", function () {
      moreOpen = true;
      renderGrid();
      var next = document.querySelectorAll("#grid .card")[FIRST];
      if (next) next.focus({ preventScroll: true });
    });
    main.querySelector(".filters") && main.querySelector(".filters").addEventListener("click", function (e) {
      var b = e.target.closest("[data-filter]");
      if (!b) return;
      filter = b.dataset.filter;
      main.querySelectorAll("[data-filter]").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      renderGrid();
    });
    // back from a project: land where you were
    var back = lastSlug && main.querySelector('[data-slug="' + lastSlug + '"]');
    if (back) { back.scrollIntoView({ block: "center" }); lastSlug = ""; }
    else if (anchor === "work") document.getElementById("work").scrollIntoView();
    else window.scrollTo(0, 0);
    count(tagged("pf"));
  }
  // the two lists picked by hand, with any unsaved change from edit mode: the featured projects, and the
  // ones that come first among all projects (in the grid, in each filter, and after the featured ones in Previous / Next)
  var PICKS = {
    featured: { max: 4, note: "Shown large, in this order, and on your resume. Up to 4.", off: "Stop featuring" },
    showFirst: { max: 99, note: "These come first below, in this order, and in each filter. Visitors see the first 9 until they press Show all; featured ones are left out, as they’re already above. Only you see this list.", off: "Don’t show first" }
  };
  function picked(key) { return list(pending["@site|" + key] || site[key], PICKS[key].max); }
  var featuredRepos = function () { return picked("featured"); };
  function ranked() {
    var first = picked("showFirst");
    return first.map(function (r) { return byRepo[r]; }).filter(function (p) { return p && !newerOf(p); }).concat(current().filter(function (p) { return first.indexOf(p.repo) < 0; }));
  }
  // the grid: everything but the featured ones, which are already above it; the first few until "Show all"
  var FIRST = 9;
  function moreProjects() {
    var top = featuredRepos();
    return ranked().filter(function (p) { return top.indexOf(p.repo) < 0; });
  }
  // Previous / Next: the featured ones first, then everything else in that order
  function tour() {
    return featuredRepos().map(function (r) { return byRepo[r]; }).filter(Boolean).concat(moreProjects());
  }
  // edit mode: pick and order one of those lists; it waits in `pending` like any other change
  function picker(key) {
    var on = picked(key), max = PICKS[key].max, rest = current().filter(function (p) { return on.indexOf(p.repo) < 0; });
    var btn = function (act, i, label, off) {
      return '<button type="button" class="icon-btn" data-fp="' + act + '" data-fk="' + key + '" data-i="' + i + '" aria-label="' + label + '" title="' + label + '"' + (off ? " disabled" : "") + ">" + ICON[act] + "</button>";
    };
    return '<div class="fp"><p class="fp-note">' + PICKS[key].note + '</p><ol class="fp-list">' + on.map(function (r, i) {
        var p = byRepo[r];
        return '<li' + (p ? vars(p) : "") + '><b>' + esc(p ? p.name : r) + '</b><span class="rf-moves">' +
          btn("up", i, "Move up", i === 0) + btn("down", i, "Move down", i === on.length - 1) + btn("remove", i, PICKS[key].off) + "</span></li>";
      }).join("") + "</ol>" +
      (on.length < max && rest.length ? '<label class="fp-add"><span>Add a project</span><select data-fp-add="' + key + '"><option value="">Choose…</option>' +
        rest.map(function (p) { return '<option value="' + esc(p.repo) + '">' + esc(p.name) + "</option>"; }).join("") + "</select></label>" : "") + "</div>";
  }
  function setPicked(key, next) { setSite(key, next, list(site[key], PICKS[key].max)); }
  // a choice about the site, made in edit mode
  function setSite(key, next, now) {
    if (JSON.stringify(next) === JSON.stringify(now)) delete pending["@site|" + key]; else pending["@site|" + key] = next;
    var y = window.scrollY;
    note = "";
    route();
    window.scrollTo({ top: y, behavior: "instant" });
  }
  main.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-fp]");
    if (!b) return;
    var key = b.dataset.fk, on = picked(key).slice(), i = +b.dataset.i, act = b.dataset.fp;
    if (act === "remove") on.splice(i, 1);
    else on.splice(act === "up" ? i - 1 : i + 1, 0, on.splice(i, 1)[0]);
    setPicked(key, on);
    var again = main.querySelector('[data-fk="' + key + '"][data-fp="' + act + '"][data-i="' + (act === "up" ? i - 1 : act === "down" ? i + 1 : i) + '"]:not(:disabled)');
    if (again) again.focus({ preventScroll: true });
  });
  main.addEventListener("change", function (e) {
    var key = e.target.matches && e.target.matches("[data-fp-add]") && e.target.dataset.fpAdd;
    if (key && e.target.value) setPicked(key, picked(key).concat(e.target.value));
    if (e.target.matches && e.target.matches("[data-timeline]")) {
      setSite("timeline", e.target.checked, site.timeline !== false);
      main.querySelector("[data-timeline]").focus({ preventScroll: true });
    }
  });
  // The featured projects, as a slide show: their names, then what the current one is beside its
  // picture (below it on small windows). It moves on by itself (pausing under the pointer or keyboard focus) until
  // someone picks a name or clicks the picture; then it stays put for the rest of the visit.
  var REEL_MS = 6000; // matches .reel's --ms
  // where the home page's show is, and whether it's been stopped, kept while you visit other pages
  var homeReel = { at: 0, held: false }, reelWatch = null;
  // the paragraph beside the picture: site.json's "blurbs", else the pitch and its first two features
  function blurb(p) {
    return str(site.blurbs && site.blurbs[p.repo], 400) ||
      [str(p.d.pitch, 200)].concat(list(p.d.features, 2).map(function (f) { return str(f && f.text, 120); })).filter(Boolean).join(" ");
  }
  // pages.json's pictures: a set of phone screens to show side by side, or a screenshot
  function picture(x) {
    var at = function (u) { return safeUrl(str(u, 300), location.href); };
    if (x && x.video && at(x.video)) return { video: at(x.video), poster: at(x.poster), alt: str(x.alt, 300) };
    var images = list(x && x.images, 4).map(at).filter(Boolean);
    if (images.length) return { alt: str(x.alt, 300), images: images };
    return x && at(x.src) ? { src: at(x.src), alt: str(x.alt, 300), frame: x.frame } : null;
  }
  function phones(p) { return picture(page(p).phones); }
  // a short looping clip of the app, from pages.json's "clip": { src, poster, alt }
  function clip(p) { var c = page(p).clip; return c && c.src ? picture({ video: c.src, poster: c.poster, alt: c.alt }) : null; }
  var calm = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches; };
  // a clip plays muted and loops; with reduced motion only its still frame shows
  function clipHtml(pic, on) {
    if (calm() || !pic.video) return pic.poster ? '<img src="' + esc(pic.poster) + '" alt="' + esc(pic.alt) + '"' + (on ? "" : ' loading="lazy"') + ">" : "";
    return '<video muted loop playsinline preload="' + (on ? "auto" : "none") + '"' + (pic.poster ? ' poster="' + esc(pic.poster) + '"' : "") +
      ' aria-label="' + esc(pic.alt) + '" src="' + esc(pic.video) + '"></video>';
  }
  // one picture on a stage: a set of phone screens side by side, or a screenshot
  function slide(p, pic, on, attrs) {
    var cls = '<div class="reel-slide' + (on ? " on" : "");
    if (pic && pic.video) return cls + ' clip"' + (attrs || "") + ">" + clipHtml(pic, on) + "</div>";
    if (pic && pic.images) return cls + ' phones" role="img" aria-label="' + esc(pic.alt) + '"' + (attrs || "") + ">" +
      pic.images.map(function (u) { return '<img src="' + esc(u) + '" alt=""' + (on ? "" : ' loading="lazy"') + ">"; }).join("") + "</div>";
    return cls + (pic && pic.frame === "phone" ? " phone" : "") + '"' + (attrs || "") + ">" + img(p, pic, on ? "eager" : "") + "</div>";
  }
  // pictures on a project page: a slide show when there's more than one
  function gallery(p, pics, first) {
    if (!pics.length) return "";
    if (pics.length === 1 && pics[0].video) return '<div class="frame clip">' + clipHtml(pics[0], true) + "</div>";
    if (pics.length === 1 && !pics[0].images) return '<div class="frame' + (pics[0].frame === "phone" ? " phone" : "") + '">' + img(p, pics[0], first ? "eager" : "") + "</div>";
    return '<div class="reel gallery"><div class="reel-stage">' + pics.map(function (pic, i) { return slide(p, pic, !i); }).join("") + "</div>" +
      (pics.length > 1 ? '<div class="reel-dots" role="group" aria-label="Pictures of ' + esc(p.name) + '">' + pics.map(function (pic, i) {
        return '<button type="button" data-reel="' + i + '" aria-pressed="' + !i + '" aria-label="Picture ' + (i + 1) + " of " + pics.length + '"><i></i></button>';
      }).join("") + "</div>" : "") + "</div>";
  }
  // the ones at the top: the phone screens, or the overview's own, then any extra from pages.json
  function topPictures(p) {
    var set = phones(p);
    var c = clip(p);
    return (c ? [c] : []).concat(set ? [set] : list(p.d.screens, 3)).concat(list(page(p).slides, 6).map(picture).filter(Boolean));
  }
  function reel(ps) {
    if (homeReel.at >= ps.length) homeReel.at = 0;
    var on = function (i) { return i === homeReel.at ? " on" : ""; };
    return '<div class="reel" id="reel" style="--n:' + ps.length + '">' +
      '<div class="reel-names" role="group" aria-label="Featured projects">' + ps.map(function (p, i) {
        return '<button type="button" data-reel="' + i + '" aria-pressed="' + (i === homeReel.at) + '">' + esc(p.name) + "<i></i></button>";
      }).join("") + "</div>" +
      '<div class="reel-stage">' + ps.map(function (p, i) {
        var attrs = ' data-slug="' + p.slug + '" title="' + esc(p.name) + ': more details"', c = clip(p), pics = c ? [] : topPictures(p);
        // no clip: the same pictures its page cycles through, one after another
        if (pics.length > 1) return '<div class="reel-slide cycle' + (i === homeReel.at ? " on" : "") + '"' + attrs + ">" +
          pics.map(function (pic, j) { return slide(p, pic, i === homeReel.at && !j).replace("reel-slide", "reel-slide part"); }).join("") + "</div>";
        return slide(p, c || phones(p) || list(p.d.screens, 1)[0], i === homeReel.at, attrs);
      }).join("") + "</div>" +
      // all in one place, one shown: the space is always the longest one's, so nothing below moves
      '<div class="reel-text">' + ps.map(function (p, i) {
        return '<div class="reel-panel' + on(i) + '"><div class="reel-top">' +
          "<h3" + ed(p.repo, "tagline") + ">" + esc(str(p.d.tagline, 60)) + "</h3>" +
          '<div class="reel-acts">' +
            (p.url ? '<a class="btn cta" href="' + esc(p.url) + '?from=portfolio" target="_blank" rel="noopener" aria-label="' + esc(p.tryIt + ": " + p.name) + '">' + esc(p.tryIt) + " " + OUT + "</a>" : "") +
            '<a class="btn" href="#' + p.slug + '" aria-label="More details: ' + esc(p.name) + '">More details</a></div></div>' +
          "<p" + ed("@site", "blurbs." + p.repo) + ">" + esc(blurb(p)) + "</p></div>";
      }).join("") + "</div></div>";
  }
  function reelShow(box, i) {
    box.reel.at = i;
    box.querySelectorAll("[data-reel]").forEach(function (b, k) { b.setAttribute("aria-pressed", String(k === i)); });
    [".reel-stage > .reel-slide", ".reel-panel"].forEach(function (sel) {
      box.querySelectorAll(sel).forEach(function (el, k) { el.classList.toggle("on", k === i); });
    });
    reelVideos(box, true);
    reelCycle(box);
  }
  // a featured slide made of several pictures shows them one after another
  var CYCLE_MS = 3000;
  function reelCycle(box) {
    clearInterval(box.cycle);
    var s = box.querySelectorAll(".reel-stage > .reel-slide")[box.reel.at];
    var parts = s ? s.querySelectorAll(":scope > .part") : [];
    var show = function (k) { parts.forEach(function (el, j) { el.classList.toggle("on", j === k); }); };
    show(0);
    if (parts.length < 2 || calm()) return;
    var k = 0;
    box.cycle = setInterval(function () {
      if (!box.isConnected) { clearInterval(box.cycle); return; }
      if (box.unseen) return;
      k = (k + 1) % parts.length;
      var im = parts[k].querySelectorAll("img[loading]");
      im.forEach(function (x) { x.removeAttribute("loading"); });
      show(k);
    }, CYCLE_MS);
  }
  // only the clip on show plays; it starts from the top each time it comes round
  function reelVideos(box, fresh) {
    box.querySelectorAll(".reel-slide video").forEach(function (v) {
      var on = v.parentNode.classList.contains("on") && !box.unseen;
      if (!on) { v.pause(); return; }
      if (fresh) { try { v.currentTime = 0; } catch (e) {} }
      if (v.preload === "none") v.preload = "auto";
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    });
  }
  function reelStop(box) {
    clearTimeout(box.timer);
    box.classList.remove("auto", "paused");
  }
  // start the countdown to the next one over
  function reelRun(box) {
    reelStop(box);
    var n = box.querySelectorAll("[data-reel]").length;
    if (!box.isConnected || box.unseen || box.reel.held || editing || n < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // a slide with a clip stays up for the whole clip
    var cur = box.querySelectorAll(".reel-stage > .reel-slide")[box.reel.at];
    var v = cur && cur.querySelector("video"), parts = cur ? cur.querySelectorAll(":scope > .part").length : 0;
    var ms = v ? Math.max(REEL_MS, Math.round((isFinite(v.duration) && v.duration ? v.duration : 13) * 1000))
      : parts > 1 ? Math.max(REEL_MS, parts * CYCLE_MS) : REEL_MS;
    box.style.setProperty("--ms", ms + "ms");
    void box.offsetWidth; // so the bar starts from empty again
    box.classList.add("auto");
    box.timer = setTimeout(function () { if (box.isConnected) { reelShow(box, (box.reel.at + 1) % n); reelRun(box); } }, ms);
  }
  function reelStart() {
    if (reelWatch) reelWatch.disconnect();
    reelWatch = window.IntersectionObserver ? new IntersectionObserver(function (es) {
      es.forEach(function (e) { e.target.unseen = !e.isIntersecting; reelVideos(e.target, false); reelRun(e.target); });
    }, { threshold: 0.3 }) : null;
    main.querySelectorAll(".reel").forEach(function (box) {
      box.reel = box.id === "reel" ? homeReel : { at: 0, held: false };
      var pause = function () { clearTimeout(box.timer); box.classList.add("paused"); };
      box.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") pause(); });
      box.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") reelRun(box); });
      box.addEventListener("focusin", pause);
      box.addEventListener("focusout", function (e) { if (!box.contains(e.relatedTarget) && !box.matches(":hover")) reelRun(box); });
      box.addEventListener("click", function (e) {
        // a featured project's picture opens its page
        var shot = e.target.closest(".reel-slide[data-slug]");
        if (shot) { location.hash = "#" + shot.getAttribute("data-slug"); return; }
        var b = e.target.closest("[data-reel]");
        if (!b && !e.target.closest(".reel-stage")) return;
        box.reel.held = true;
        if (b) reelShow(box, +b.dataset.reel);
        reelRun(box);
      });
      reelCycle(box);
      if (reelWatch) reelWatch.observe(box); else { reelVideos(box, false); reelRun(box); }
    });
  }
  // the sign-off at the end of every page: the email address to copy, and the resume
  // (on the resume itself, its PDF)
  function closing(onResume) {
    return '<section class="wrap talk no-print' + (onResume ? " narrow" : "") + '" aria-labelledby="talkTitle">' +
      '<h2 id="talkTitle"' + ed("@site", "closing") + ">" + esc(site.closing || "Got an idea, a role, or a question?") + "</h2>" +
      '<div class="p-actions">' + emailChip(ed("@site", "email")) +
      (onResume ? pdfLink("btn") : resume ? '<a class="btn" href="./#resume">See my resume</a>' : "") + "</div></section>";
  }
  function pdfLink(cls) {
    return '<a class="' + cls + '" data-pdf href="resume.pdf" download="' + esc(slugify(str(resume && resume.name, 60) || "resume")) + '-resume.pdf">' +
      svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>') + "Download PDF</a>";
  }
  main.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-pdf]")) count(tagged("rd")); });
  function renderGrid() {
    var shown = moreProjects().filter(function (p) { return filter === "all" || p.group === filter; });
    var cut = filter === "all" && !moreOpen && !editing && shown.length > FIRST;
    document.getElementById("more").hidden = !cut;
    if (cut) shown = shown.slice(0, FIRST);
    document.getElementById("grid").innerHTML = shown.map(function (p) {
      var shot = list(p.d.screens, 1)[0];
      return '<li><a class="card" href="#' + p.slug + '" data-slug="' + p.slug + '">' +
        '<div class="card-shot' + (shot && shot.frame === "phone" ? " phone" : "") + '">' + img(p, shot) + "</div>" +
        '<div class="card-body"><h3>' + esc(p.name) + "</h3><p" + ed(p.repo, "tagline") + ">" + esc(str(p.d.tagline, 60)) + "</p></div></a></li>";
    }).join("");
  }

  // ---------- a project ----------
  // things the app has made, for visitors to open: { title, note, items: [{ label, note, url }], more: { label, url } }
  function examples(e) {
    if (!e || typeof e !== "object") return null;
    var link = function (l) { return { label: str(l && l.label, 60), note: str(l && l.note, 140), url: safeUrl(str(l && l.url, 300), location.href) }; };
    var items = list(e.items, 9).map(link).filter(function (l) { return l.label && l.url; });
    if (!items.length) return null;
    var more = e.more && link(e.more);
    return { title: str(e.title, 60) || "Examples", note: str(e.note, 200), items: items, more: more && more.label && more.url ? more : null };
  }
  // a wall of what it can make, from pages.json's "showcase": { title, groups: [{ title, text, cols, items: [{ image, label }] }] }
  function showcaseSection(p) {
    var w = page(p).showcase, at = p.repo + ".showcase";
    if (!w || !list(w.groups, 6).length) return "";
    return '<section class="p-wall" aria-labelledby="wallTitle"><div class="section-title"><h2 id="wallTitle"' + ed("@pages", at + ".title") + ">" + esc(str(w.title, 60)) + "</h2></div>" +
      list(w.groups, 6).map(function (g, i) {
        var path = at + ".groups." + i;
        var arrow = function (way, word, path) { return '<button type="button" class="icon-btn" data-wall="' + way + '" aria-label="' + word + " " + esc(str(g.title, 60)) + '">' + svg(path) + "</button>"; };
        return '<div class="wall"><div class="wall-head"><div><h3' + ed("@pages", path + ".title") + ">" + esc(str(g.title, 60)) + "</h3><p" + ed("@pages", path + ".text") + ">" + esc(str(g.text, 200)) + "</p></div>" +
          '<div class="wall-nav">' + arrow(-1, "Back through", '<path d="M15 5l-7 7 7 7"/>') + arrow(1, "More", '<path d="M9 5l7 7-7 7"/>') + "</div></div>" +
          '<ul tabindex="0" aria-label="' + esc(str(g.title, 60)) + '" style="--cols:' + Math.min(6, Math.max(2, +g.cols || 3)) + '">' + list(g.items, 12).map(function (x) {
            return '<li><figure><img src="' + esc(safeUrl(str(x.image, 300), location.href)) + '" alt="" loading="lazy"><figcaption>' + esc(str(x.label, 40)) + "</figcaption></figure></li>";
          }).join("") + "</ul></div>";
      }).join("") + "</section>";
  }
  // one row that scrolls sideways: its arrows move a screenful, and rest at either end
  function wallStart() {
    main.querySelectorAll(".wall").forEach(function (w) {
      var ul = w.querySelector("ul"), b = w.querySelectorAll("[data-wall]");
      var rest = function () {
        var end = ul.scrollWidth - ul.clientWidth;
        w.querySelector(".wall-nav").hidden = end < 2;
        b[0].disabled = ul.scrollLeft < 2;
        b[1].disabled = ul.scrollLeft > end - 2;
      };
      b.forEach(function (x) {
        x.addEventListener("click", function () {
          ul.scrollBy({ left: +x.dataset.wall * ul.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        });
      });
      ul.addEventListener("scroll", rest, { passive: true });
      if (window.ResizeObserver) new ResizeObserver(rest).observe(ul);
      rest();
    });
  }
  // how it was designed, from pages.json's "notes" (and any "steps", for how it works):
  // { title, items: [{ title, text, details, image, alt, wide }] }. A picture is a phone screen
  // beside the text, or a "wide" one above it.
  function notesSection(p, key) {
    var n = page(p)[key], at = p.repo + "." + key;
    if (!n || !list(n.items, 6).length) return "";
    return '<section class="p-notes" aria-labelledby="' + key + 'Title"><div class="section-title"><h2 id="' + key + 'Title"' + ed("@pages", at + ".title") + ">" + esc(str(n.title, 60) || "How it’s designed") + "</h2></div>" +
      '<div class="note-grid">' + list(n.items, 6).map(function (x, i) {
        var path = at + ".items." + i, src = safeUrl(str(x.image, 300), location.href);
        return '<article class="note' + (src && x.wide ? " wide" : "") + '"><div><h3' + ed("@pages", path + ".title") + ">" + esc(str(x.title, 60)) + "</h3>" +
          "<p" + ed("@pages", path + ".text") + ">" + esc(str(x.text, 500)) + "</p>" +
          (list(x.details, 3).length ? '<ul class="feature-points">' + list(x.details, 3).map(function (t, j) {
            return "<li" + ed("@pages", path + ".details." + j) + ">" + esc(str(t, 120)) + "</li>";
          }).join("") + "</ul>" : "") + "</div>" +
          (src ? '<img src="' + esc(src) + '" alt="' + esc(str(x.alt, 300)) + '" loading="lazy">' : "") + "</article>";
      }).join("") + "</div></section>";
  }
  // how it's built, from pages.json's "nerdy": { text, details, specs: [[name, value]] }
  function nerdySection(p) {
    var n = page(p).nerdy, at = p.repo + ".nerdy.";
    if (!n || !str(n.text)) return "";
    return '<section class="p-features" aria-label="The nerdy details"><div class="p-feature"><div><h3>The nerdy details</h3>' +
      "<p" + ed("@pages", at + "text") + ">" + esc(str(n.text, 420)) + "</p>" +
      (list(n.details, 4).length ? '<ul class="feature-points">' + list(n.details, 4).map(function (t, i) {
        return "<li" + ed("@pages", at + "details." + i) + ">" + esc(str(t, 160)) + "</li>";
      }).join("") + "</ul>" : "") +
      (p.source ? '<div class="p-actions"><a class="btn" href="' + esc(p.source) + '" target="_blank" rel="noopener">Source code ' + OUT + "</a></div>" : "") + "</div>" +
      '<dl class="specs">' + list(n.specs, 8).map(function (x, i) {
        return "<div><dt>" + esc(str(x && x[0], 30)) + "</dt><dd" + ed("@pages", at + "specs." + i + ".1") + ">" + esc(str(x && x[1], 60)) + "</dd></div>";
      }).join("") + "</dl></div></section>";
  }
  // the version before this one, from pages.json's "earlier": its page here, and its app
  function earlierSection(p) {
    var e = page(p).earlier, old = earlierOf(p), at = p.repo + ".earlier.";
    if (!old) return "";
    return '<section class="p-earlier" aria-labelledby="earlierTitle"><div><h2 id="earlierTitle"' + ed("@pages", at + "title") + ">" + esc(str(e.title, 60)) + "</h2>" +
      "<p" + ed("@pages", at + "text") + ">" + esc(str(e.text, 420)) + "</p></div>" +
      '<div class="p-actions"><a class="btn solid" href="#' + old.slug + '">' + esc(str(e.button, 40) || "See the earlier version") + " " + ARROW + "</a>" +
      (old.url ? '<a class="btn" href="' + esc(old.url) + '?from=portfolio" target="_blank" rel="noopener">' + esc(str(e.open, 40) || old.open) + " " + OUT + "</a>" : "") + "</div></section>";
  }
  function examplesSection(p) {
    var e = p.examples;
    if (!e) return "";
    return '<section class="p-examples" aria-labelledby="examplesTitle"><div class="section-title"><h2 id="examplesTitle">' + esc(e.title) + "</h2>" +
        (e.more ? '<a class="btn" href="' + esc(e.more.url) + '" target="_blank" rel="noopener">' + esc(e.more.label) + " " + OUT + "</a>" : "") + "</div>" +
      (e.note ? '<p class="section-sub">' + esc(e.note) + "</p>" : "") +
      '<ul class="ex-grid">' + e.items.map(function (l) {
        return '<li><a href="' + esc(l.url) + '" target="_blank" rel="noopener"><b>' + esc(l.label) + " " + OUT + "</b>" +
          (l.note ? "<span>" + esc(l.note) + "</span>" : "") + "</a></li>";
      }).join("") + "</ul></section>";
  }
  // a download that needs setting up: the button starts it and opens these steps
  function setupOf(s) {
    var steps = list(s && s.steps, 7).map(function (x) { return { title: str(x && x.title, 60), text: str(x && x.text, 240), copy: str(x && x.copy, 80) }; })
      .filter(function (x) { return x.title; });
    return steps.length ? { title: str(s.title, 60), needs: str(s.needs, 160), steps: steps } : null;
  }
  function setupDialog(p, l) {
    // the download is no use on a phone, so there it waits to be asked for
    var phone = matchMedia("(hover: none) and (pointer: coarse)").matches, s = l.setup;
    var el = document.createElement("dialog");
    el.className = "setup";
    el.setAttribute("aria-labelledby", "setupTitle");
    el.innerHTML = '<h2 id="setupTitle" tabindex="-1" autofocus>' + esc(s.title || l.label) + "</h2>" +
      '<p class="setup-lead">' + (phone ? esc(s.needs) + " Open this page there, or " : "Your download is starting. If it doesn’t, ") +
        '<a href="' + esc(l.url) + '" download>' + (phone ? "download it anyway" : "download it again") + "</a>.</p>" +
      "<ol>" + s.steps.map(function (x) {
        return "<li><b>" + esc(x.title) + "</b>" + (x.text ? "<span>" + esc(x.text) + "</span>" : "") +
          (x.copy ? '<span class="email"><span class="email-at">' + esc(x.copy) + '</span><button type="button" data-copy aria-live="polite">Copy</button></span>' : "") + "</li>";
      }).join("") + '</ol><div class="p-actions"><button type="button" class="btn accent">Done</button></div>';
    ["--accent", "--on-accent"].forEach(function (k, i) { el.style.setProperty(k, i ? p.ink : p.accent); });
    var leave = function () { el.close(); };
    el.querySelector(".btn").addEventListener("click", leave);
    el.addEventListener("click", function (e) { if (e.target === el) leave(); }); // outside it
    window.addEventListener("hashchange", leave);
    el.addEventListener("close", function () { window.removeEventListener("hashchange", leave); el.remove(); });
    document.body.appendChild(el);
    el.showModal();
    return phone;
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-setup]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var p = byRepo[a.dataset.setup], l = p && p.links[+a.dataset.link];
    if (l && l.setup && setupDialog(p, l)) e.preventDefault(); // otherwise the link downloads the file as usual
  });
  var DOWN = svg('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>');
  function extraLinks(p) {
    return p.links.map(function (l, i) {
      if (l.setup) return '<a class="btn' + (p.url ? "" : " accent") + '" href="' + esc(l.url) + '" download data-setup="' + esc(p.repo) + '" data-link="' + i + '">' + DOWN + esc(l.label) + "</a>";
      return l.image ? '<a class="btn" href="#' + outputSlug(p, l) + '">' + esc(l.label) + " " + OUT + "</a>"
        : '<a class="btn" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + " " + OUT + "</a>";
    }).join("");
  }
  // how much it's really been used, from pages.json's "use": [{ value, label }]
  function useLine(p) {
    var items = list(page(p).use, 4).map(function (u) { return { value: str(u && u.value, 24), label: str(u && u.label, 40) }; })
      .filter(function (u) { return u.value; });
    return items.length ? '<dl class="p-use"><dt>In real use</dt>' + items.map(function (u) {
      return "<dd><b>" + esc(u.value) + "</b> " + esc(u.label) + "</dd>";
    }).join("") + "</dl>" : "";
  }
  // something a project made, shown on a page of its own: #<project>/<label>
  function outputSlug(p, l) { return p.slug + "/" + slugify(l.label); }
  function outputAt(h) {
    var p = bySlug[h.split("/")[0]];
    var l = p && p.links.filter(function (l) { return l.image && outputSlug(p, l) === h; })[0];
    return l ? { p: p, l: l } : null;
  }
  function renderOutput(o) {
    var p = o.p, l = o.l;
    lastSlug = p.slug;
    document.title = l.label + " · " + brand();
    main.innerHTML = '<div class="wrap output"><a class="back" href="#' + p.slug + '">' + BACK + esc(p.name) + "</a>" +
      '<header class="o-head"><div><h1>' + esc(l.label) + "</h1>" + (l.note ? "<p>" + esc(l.note) + "</p>" : "") + "</div>" +
        '<a class="btn" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.button || "Open the " + (/\.pdf$/i.test(l.url) ? "PDF" : "file")) + " " + OUT + "</a></header>" +
      '<img class="o-img" src="' + esc(l.image) + '" alt="' + esc(l.alt || l.label) + '"></div>' + closing();
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  function renderProject(p) {
    lastSlug = p.slug;
    var d = p.d, order = tour(), newer = newerOf(p), i = order.indexOf(newer || p); // an earlier version sits where its newer one does
    var prev = order[(i - 1 + order.length) % order.length], next = order[(i + 1) % order.length];
    document.title = p.name + " · " + brand();
    var problem = str(d.problem, 100) || (d.problem && str(d.problem.headline, 100)) || "";
    var problemPath = typeof d.problem === "string" ? "problem" : "problem.headline";
    var stats = list(d.stats, 3).map(function (s, i) { return { s: s, i: i }; }).filter(function (x) { return x.s && str(x.s.value); });
    // its own features, or the longer ones pages.json has for it (with any number of pictures each)
    var mine = list(page(p).features, 6), long = mine.length > 0, from = long ? "@pages" : p.repo;
    var features = (long ? mine : list(d.features, 4)).map(function (x, i) {
      var pics = !x ? [] : long ? list(x.media, 4).map(picture).filter(Boolean) : x.screen && x.screen.src ? [x.screen] : [];
      return { x: x, at: (long ? p.repo + "." : "") + "features." + i, pics: pics };
    }).filter(function (o) { return o.x && str(o.x.title); });
    var details = function (o) {
      var items = list(o.x.details, 3).map(function (t, j) { return [str(t, long ? 160 : 90), j]; }).filter(function (t) { return t[0]; });
      return items.length ? '<ul class="feature-points">' + items.map(function (t) {
        return "<li" + ed(from, o.at + ".details." + t[1]) + ">" + esc(t[0]) + "</li>";
      }).join("") + "</ul>" : "";
    };
    var heading = function (o) {
      return "<h3" + ed(from, o.at + ".title") + ">" + esc(str(o.x.title, long ? 60 : 40)) + "</h3>" +
        (str(o.x.text) ? "<p" + ed(from, o.at + ".text") + ">" + esc(str(o.x.text, long ? 420 : 100)) + "</p>" : "");
    };
    var html = '<div class="wrap"' + vars(p) + ">" +
      (newer ? '<a class="back" href="#' + newer.slug + '">' + BACK + esc(newer.name) + "</a>" : '<a class="back" href="./#work">' + BACK + "Projects</a>") +
      '<section class="p-hero"><div>' +
        "<h1>" + esc(p.name) + "</h1>" +
        (str(d.tagline) ? '<p class="tagline"' + ed(p.repo, "tagline") + ">" + esc(str(d.tagline, 60)) + "</p>" : "") +
        (str(d.pitch) ? '<p class="pitch"' + ed(p.repo, "pitch") + ">" + esc(str(d.pitch, 200)) + "</p>" : "") +
        useLine(p) +
        (p.url ? '<div class="p-actions"><a class="btn accent" href="' + esc(p.url) + '?from=portfolio" target="_blank" rel="noopener">' + esc(p.open) + " " + OUT + "</a>" +
          extraLinks(p) + "</div>" + (p.openNote ? '<p class="p-note">' + esc(p.openNote) + "</p>" : "")
          : (p.links.some(function (l) { return l.setup; }) ? "" : '<p class="p-local">' + esc(p.local) + "</p>") + (p.links.length ? '<div class="p-actions">' + extraLinks(p) + "</div>" : "")) +
      "</div>" +
      gallery(p, topPictures(p), true) +
      "</section>";
    if (problem || stats.length) {
      html += '<section class="band">' +
        (problem ? '<div><span class="eyebrow">Why it exists</span><h2' + ed(p.repo, problemPath) + ">" + esc(problem) + "</h2></div>" : "<div></div>") +
        (stats.length ? '<div class="band-stats">' + stats.map(function (o) {
          return "<div><b" + ed(p.repo, "stats." + o.i + ".value") + ">" + esc(str(o.s.value, 12)) + "</b>" +
            "<span" + ed(p.repo, "stats." + o.i + ".label") + ">" + esc(str(o.s.label, 50)) + "</span></div>";
        }).join("") + "</div>" : "") + "</section>";
    }
    if (features.length) {
      html += '<section class="p-features" aria-label="Key features">';
      var cards = [];
      var flush = function () {
        if (!cards.length) return;
        // one on its own is a row like the others, its points where the picture would be
        html += cards.length === 1 ? '<div class="p-feature"><div>' + heading(cards[0]) + "</div><div>" + details(cards[0]) + "</div></div>"
          : '<div class="p-cards">' + cards.map(function (o) { return "<div>" + heading(o) + details(o) + "</div>"; }).join("") + "</div>";
        cards = [];
      };
      features.forEach(function (o) {
        if (!o.pics.length) { cards.push(o); return; }
        flush();
        html += '<div class="p-feature"><div>' + heading(o) + details(o) + '</div><div class="shot">' + gallery(p, o.pics) + "</div></div>";
      });
      flush();
      html += "</section>";
    }
    html += showcaseSection(p) + notesSection(p, "notes") + notesSection(p, "steps") + nerdySection(p) + earlierSection(p) + examplesSection(p);
    if (all.length > 1) {
      // at the edges of the window, wherever you've scrolled to
      var side = function (q, cls, word, path) {
        return '<a class="' + cls + '" href="#' + q.slug + '" aria-label="' + word + " project: " + esc(q.name) + '" title="' + esc(q.name) + '">' + svg(path) + "<span>" + esc(q.name) + "</span></a>";
      };
      html += '<nav class="pn" aria-label="More projects">' + side(prev, "prev", "Previous", '<path d="M15 5l-7 7 7 7"/>') + side(next, "next", "Next", '<path d="M9 5l7 7-7 7"/>') + "</nav>";
    }
    main.innerHTML = html + "</div>" + closing();
    document.body.classList.add("on-project");
    reelStart();
    wallStart();
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
    count(tag && !AUTO ? "pt-" + shortSlug(p.slug) + "-" + tag : "pp-" + p.slug);
  }

  // ---------- timeline ----------
  // One row per month, listing the projects started that month. Only the first day of work
  // counts: later commits are often screenshots or small fixes, so they'd overstate the work.
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var monthOf = function (s) { return MON[+s.slice(5, 7) - 1]; };
  function timelineOn() { return pending["@site|timeline"] != null ? pending["@site|timeline"] : site.timeline !== false; }
  function timelineSection(n) {
    var on = timelineOn();
    if (!on && !editing) return "";
    var flip = editing ? '<label class="fp fp-check"><input type="checkbox" data-timeline' + (on ? " checked" : "") + "> Show the timeline on the home page</label>" : "";
    if (!on) return '<section class="wrap sec timeline" aria-labelledby="timelineTitle">' + secHead(n, "timelineTitle", "Timeline") + flip + "</section>";
    var rows = all.map(function (p) { return { p: p, t: timeline && timeline.projects[p.repo] }; })
      .filter(function (r) { return r.t && r.t.first; })
      .sort(function (a, b) { return a.t.first < b.t.first ? -1 : a.t.first > b.t.first ? 1 : 0; });
    if (!rows.length) return "";
    var months = [];
    rows.forEach(function (r) {
      var m = r.t.first.slice(0, 7), last = months[months.length - 1];
      if (!last || last.m !== m) months.push(last = { m: m, rows: [] });
      last.rows.push(r);
    });
    return '<section class="wrap sec timeline" id="timeline" aria-labelledby="timelineTitle">' +
      secHead(n, "timelineTitle", "Timeline") + flip +
      '<p class="section-sub">The month each project started.</p>' +
      '<ol class="tl-months">' + months.map(function (g) {
        return '<li class="tl-month"><h3>' + MONTH[+g.m.slice(5, 7) - 1] + " <span>" + g.m.slice(0, 4) + "</span></h3>" +
          '<p class="tl-count">' + g.rows.length + (g.rows.length === 1 ? " project" : " projects") + "</p>" +
          '<ul class="tl-list">' + g.rows.map(function (r) {
            return '<li><a href="#' + r.p.slug + '"' + vars(r.p) + "><i></i>" + esc(r.p.name) + "</a></li>";
          }).join("") + "</ul></li>";
      }).join("") + "</ol></section>";
  }

  // ---------- editing the text in place ----------
  // Every editable element carries data-edit="<repo>|<path in its JSON>". Changes wait in
  // `pending` (surviving moves between pages) until Save commits them, one commit per repo.
  // The GitHub token lives only in memory: a reload ends edit mode.
  var editing = false, ghToken = "", pending = {}, note = "", bar = null;
  // ?edit-preview on a local copy shows edit mode without signing in (Save won't work)
  if (!LIVE && /[?&]edit-preview/.test(location.search)) editing = true;
  var LIMITS = { headline: 90, intro: 600, closing: 60, email: 60, tagline: 40, pitch: 120, problem: 100, "problem.headline": 100,
    value: 8, label: 45, title: 25, text: 80, details: 70 };
  function ed(repo, path) {
    if (!editing) return "";
    var leaf = path.split(".").filter(function (s) { return !/^\d+$/.test(s); }).pop();
    var note = repo === "@pages" && (/\.specs\./.test(path) ? 45 : { title: 45, text: 420, details: 140 }[leaf]);
    var max = note || (/^blurbs\./.test(path) ? 320 : LIMITS[path] || LIMITS[leaf] || 200);
    return ' data-edit="' + esc(repo + "|" + path) + '" data-max="' + max + '"';
  }
  var source = function (key) { return key === "@site" ? site : key === "@pages" ? pages : byRepo[key] && byRepo[key].d; };
  var getPath = function (o, path) { return path.split(".").reduce(function (v, k) { return v == null ? v : v[k]; }, o); };
  function setPath(o, path, value) {
    var keys = path.split(".");
    keys.slice(0, -1).forEach(function (k, i) {
      if (o[k] == null || typeof o[k] !== "object") o[k] = /^\d+$/.test(keys[i + 1]) ? [] : {};
      o = o[k];
    });
    o[keys[keys.length - 1]] = value;
  }
  var splitKey = function (k) { var i = k.indexOf("|"); return [k.slice(0, i), k.slice(i + 1)]; };
  var clean = function (el) { return el.textContent.replace(/\s+/g, " ").trim(); };

  function armEditor() {
    if (!editing) return;
    main.querySelectorAll("[data-edit]").forEach(function (el) {
      el.setAttribute("contenteditable", "plaintext-only");
      if (!el.isContentEditable) el.setAttribute("contenteditable", "true");
      var k = splitKey(el.dataset.edit), v = getPath(source(k[0]), k[1]);
      // the full text, not the trimmed copy the page shows
      el.textContent = pending[el.dataset.edit] != null ? pending[el.dataset.edit] : typeof v === "string" ? v : el.textContent;
      mark(el);
    });
    showBar();
  }
  function mark(el) {
    el.classList.toggle("edited", pending[el.dataset.edit] != null);
    el.classList.toggle("over", clean(el).length > +el.dataset.max);
  }
  main.addEventListener("input", function (e) {
    var el = e.target.closest && e.target.closest("[data-edit]");
    if (!el) return;
    var k = splitKey(el.dataset.edit), orig = getPath(source(k[0]), k[1]), v = clean(el);
    if (v === String(orig == null ? "" : orig).trim()) delete pending[el.dataset.edit];
    else pending[el.dataset.edit] = v;
    // the same text may be on the page twice (a featured project is also in the grid)
    main.querySelectorAll('[data-edit="' + CSS.escape(el.dataset.edit) + '"]').forEach(function (x) {
      if (x !== el) x.textContent = v;
      mark(x);
    });
    note = "";
    showBar();
  });
  main.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.closest && e.target.closest("[data-edit]")) { e.preventDefault(); e.target.blur(); }
  });
  main.addEventListener("paste", function (e) {
    if (!(e.target.closest && e.target.closest("[data-edit]"))) return;
    e.preventDefault();
    document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain").replace(/\s+/g, " "));
  });
  // editable text inside a link (cards, featured rows): clicking it edits instead of opening
  document.addEventListener("click", function (e) {
    if (editing && e.target.closest && e.target.closest("[data-edit]")) e.preventDefault();
  }, true);
  window.addEventListener("beforeunload", function (e) {
    if (editing && (Object.keys(pending).length || draftChanged())) { e.preventDefault(); e.returnValue = ""; }
  });

  function showBar() {
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "editbar";
      bar.setAttribute("role", "region");
      bar.setAttribute("aria-label", "Editing");
      bar.innerHTML = '<span class="eb-msg" aria-live="polite"></span><div class="eb-actions">' +
        '<button type="button" class="btn" data-eb="discard">Discard</button>' +
        '<button type="button" class="btn solid" data-eb="save">Save</button>' +
        '<button type="button" class="btn" data-eb="done">Done</button></div>';
      bar.addEventListener("click", function (e) {
        var b = e.target.closest("[data-eb]");
        if (!b) return;
        if (b.dataset.eb === "save") save();
        if (b.dataset.eb === "discard") { pending = {}; draft = null; note = ""; route(); }
        if (b.dataset.eb === "done") {
          var n = changes();
          if (n && !confirm("Throw away " + n + (n === 1 ? " unsaved change?" : " unsaved changes?"))) return;
          editing = false; ghToken = ""; pending = {}; draft = null; resumeView = "form"; note = "";
          bar.remove(); bar = null; document.body.classList.remove("editing");
          route();
        }
      });
      document.body.appendChild(bar);
      document.body.classList.add("editing");
    }
    var n = changes(), overs = main.querySelectorAll("[data-edit].over"), over = overs.length;
    var unnamed = draftChanged() && !str(draft.name);
    bar.querySelector(".eb-msg").textContent = note ||
      (over ? "Too long for the layout: " + clean(overs[0]).length + " characters where " + overs[0].dataset.max + " fit" +
        (over > 1 ? " (and " + (over - 1) + " more in red)" : "") :
        unnamed ? "Add your name before saving the resume" :
        n === 1 && draftChanged() ? "Unsaved changes to the resume" :
        n ? n + (n === 1 ? " unsaved change" : " unsaved changes") :
        location.hash === "#resume" ? "Fill in the form, then Save puts it live" : "Click any outlined text to change it");
    bar.querySelector('[data-eb="save"]').disabled = !n || over > 0 || unnamed || note === "Saving…";
    bar.querySelector('[data-eb="discard"]').disabled = !n;
  }

  function gh(path, opts) {
    return fetch("https://api.github.com/" + path, Object.assign({
      headers: { Authorization: "Bearer " + ghToken, Accept: "application/vnd.github+json" }
    }, opts)).then(function (r) {
      if (r.ok) return r.json();
      return r.json().catch(function () { return {}; }).then(function (b) {
        var e = new Error(b.message || "GitHub said " + r.status); e.status = r.status; throw e;
      });
    });
  }
  function decode(b64) {
    var bin = atob(b64.replace(/\s/g, "")), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function encode(text) {
    var bytes = new TextEncoder().encode(text), bin = "";
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  // Commits one repo's changes. Each value is swapped in where it sits in the file, so the
  // file keeps its hand formatting; if a value can't be found exactly once, it's rewritten.
  function commit(key, changes) {
    var local = byRepo[key] && byRepo[key].here;
    var repo = key.charAt(0) === "@" || local ? SITE : key;
    var files = key === "@site" ? ["site.json"] : key === "@pages" ? ["pages.json"] : local ? ["local/" + key + "/overview.json"] : ["overview/overview.json", "public/overview/overview.json"];
    var get = function (i) {
      return gh("repos/" + OWNER + "/" + repo + "/contents/" + files[i]).then(function (f) { return { path: files[i], f: f }; }, function (e) {
        if (e.status === 404 && i + 1 < files.length) return get(i + 1);
        throw e;
      });
    };
    return get(0).then(function (got) {
      var text = decode(got.f.content), obj = JSON.parse(text), out = text;
      Object.keys(changes).forEach(function (path) {
        var old = getPath(obj, path), lit = JSON.stringify(old);
        setPath(obj, path, changes[path]);
        var listAt = Array.isArray(old) && path.indexOf(".") < 0 && new RegExp('("' + path + '"\\s*:\\s*)\\[[^\\[\\]]*\\]', "g");
        if (out !== null && typeof old === "string" && out.split(lit).length === 2) {
          out = out.replace(lit, function () { return JSON.stringify(changes[path]); });
        } else if (out !== null && listAt && (out.match(listAt) || []).length === 1) {
          out = out.replace(listAt, function (m, key) { return key + JSON.stringify(changes[path]).replace(/","/g, '", "'); });
        } else if (out !== null && typeof old === "boolean" && out.split('"' + path + '": ' + old).length === 2) {
          out = out.replace('"' + path + '": ' + old, '"' + path + '": ' + changes[path]);
        } else out = null;
      });
      if (out === null || JSON.stringify(JSON.parse(out)) !== JSON.stringify(obj)) out = JSON.stringify(obj, null, 2) + "\n";
      var n = Object.keys(changes).length;
      return gh("repos/" + OWNER + "/" + repo + "/contents/" + got.path, {
        method: "PUT",
        body: JSON.stringify({ message: (n === 1 && changes.featured ? "Change the featured projects" : n === 1 && changes.showFirst ? "Change which projects come first" : n === 1 && changes.timeline != null ? (changes.timeline ? "Show" : "Hide") + " the timeline" : "Edit " + (n === 1 ? "the " + Object.keys(changes)[0] : n + " bits of text")) + " from the portfolio", content: encode(out), sha: got.f.sha })
      });
    });
  }
  var changes = function () { return Object.keys(pending).length + (draftChanged() ? 1 : 0); };
  function save() {
    var byRepoChanges = {};
    Object.keys(pending).forEach(function (k) { var s = splitKey(k); (byRepoChanges[s[0]] = byRepoChanges[s[0]] || {})[s[1]] = pending[k]; });
    note = "Saving…"; showBar();
    Object.keys(byRepoChanges).reduce(function (chain, repo) {
      return chain.then(function () {
        return commit(repo, byRepoChanges[repo]).then(function () {
          Object.keys(byRepoChanges[repo]).forEach(function (path) {
            setPath(source(repo), path, byRepoChanges[repo][path]);
            delete pending[repo + "|" + path];
          });
        });
      });
    }, Promise.resolve()).then(function () {
      if (draftChanged()) return saveResume().then(function () { note = "Saved. The live site catches up in a minute or two, the PDF a few minutes after."; });
      note = "Saved. The live site catches up in a minute or two.";
    }).then(function () {
      route();
    }, function (e) {
      note = "Couldn’t save: " + e.message; route();
    });
  }
  // Signing in for edit mode is two steps, each its own click so no popup gets blocked:
  // 1. Google, the account the stats rule trusts (skipped when already signed in with it);
  // 2. GitHub, linked to that account, for a token that can commit. If GitHub is already
  //    tied to another sign-in, the link fails but GitHub's token still comes back.
  var hasGoogle = function (u) { return !!u && u.providerData.some(function (x) { return x.providerId === "google.com"; }); };
  var sheetEl = null;
  function sheet(text, button, onClick) {
    if (!sheetEl) {
      sheetEl = document.createElement("div");
      sheetEl.className = "sheet";
      sheetEl.setAttribute("role", "dialog");
      sheetEl.setAttribute("aria-label", "Sign in to edit");
      document.body.appendChild(sheetEl);
    }
    sheetEl.innerHTML = "<p>" + esc(text) + '</p><div class="p-actions">' +
      (button ? '<button type="button" class="btn solid" data-sheet="go">' + esc(button) + "</button>" : "") +
      '<button type="button" class="btn" data-sheet="close">' + (button ? "Cancel" : "Close") + "</button></div>";
    sheetEl.querySelector('[data-sheet="close"]').onclick = closeSheet;
    if (button) sheetEl.querySelector('[data-sheet="go"]').onclick = onClick;
  }
  function closeSheet() { if (sheetEl) { sheetEl.remove(); sheetEl = null; } }
  function editSignIn(fb) {
    var fail = function (e) { sheet("Couldn’t sign in: " + (e.message || e.code)); };
    var github = function () {
      sheet("Connecting GitHub…");
      startEditing(fb).then(closeSheet, fail);
    };
    if (hasGoogle(fb.auth().currentUser)) return github();
    sheet("First, sign in with Google: the account your launchpad and stats use.", "Continue with Google", function () {
      fb.auth().signInWithPopup(new fb.auth.GoogleAuthProvider()).then(function () {
        sheet("Now connect GitHub, so Save can commit your changes.", "Connect GitHub", github);
      }, fail);
    });
  }
  function startEditing(fb) {
    var pr = new fb.auth.GithubAuthProvider();
    pr.addScope("public_repo");
    var u = fb.auth().currentUser;
    var linked = u.providerData.some(function (x) { return x.providerId === "github.com"; });
    return (linked ? u.reauthenticateWithPopup(pr) : u.linkWithPopup(pr))
      .then(function (r) { return r.credential; }, function (e) { if (e.credential) return e.credential; throw e; })
      .then(function (c) {
        if (!c || !c.accessToken) throw new Error("GitHub didn’t give access.");
        ghToken = c.accessToken;
        return gh("user");
      }).then(function (me) {
        if (String(me.login).toLowerCase() !== OWNER) { ghToken = ""; throw new Error("that GitHub account isn’t " + OWNER + "."); }
        editing = true;
        route();
      });
  }

  // ---------- resume ----------
  // resume.json: name, title, location, summary, links[{label,url}],
  // experience[{role, org, where, start, end, points[]}], education[{school, degree, start, end, note}],
  // skills[{group, items[]}]. resume.pdf (made from this page by tools/resume-pdf.mjs) is the download.
  function renderResume(r) {
    r = r || resume;
    document.title = "Resume · " + brand();
    var when = function (x) { return esc([str(x.start, 20), str(x.end, 20)].filter(Boolean).join(" – ")); };
    var links = list(r.links, 6).map(function (l) { return { label: str(l && l.label, 40), url: safeUrl(str(l && l.url, 300), location.href) }; })
      .filter(function (l) { return l.label && l.url; });
    var html = '<article class="wrap resume">' +
      (editing ? '<div class="rf-bar no-print"><span>Preview: what visitors see once you save.</span>' + viewToggle() + "</div>" : "") +
      '<header class="r-head"><div>' +
        "<h1>" + esc(str(r.name, 60)) + "</h1>" +
        (str(r.title) ? '<p class="r-title">' + esc(str(r.title, 80)) + "</p>" : "") +
        '<p class="r-contact">' + [str(r.location, 60) ? "<span>" + esc(str(r.location, 60)) + "</span>" : ""]
          .concat(links.map(function (l) { return '<a href="' + esc(l.url) + '">' + esc(l.label) + "</a>"; })).filter(Boolean).join('<span class="dot">·</span>') + "</p>" +
      "</div>" +
      '<div class="r-actions no-print">' + pdfLink("btn solid") + "</div></header>" +
      (str(r.summary) ? '<p class="r-summary">' + esc(str(r.summary, 700)) + "</p>" : "") +
      '<div class="r-cols"><div class="r-main">';
    var jobs = list(r.experience, 12);
    if (jobs.length) {
      html += '<section class="r-sec"><h2>Experience</h2>' + jobs.map(function (j) {
        return '<div class="r-item"><div class="r-item-head"><h3><span>' + esc(str(j.role, 80)) + "</span>" +
            (str(j.org) ? ' <span class="r-org">' + esc(str(j.org, 80)) + "</span>" : "") + "</h3>" +
            '<span class="r-when">' + when(j) + (str(j.where) ? " · " + esc(str(j.where, 60)) : "") + "</span></div>" +
          (list(j.points, 10).length ? "<ul>" + list(j.points, 10).map(function (pt) { return "<li>" + esc(str(pt, 260)) + "</li>"; }).join("") + "</ul>" : "") + "</div>";
      }).join("") + "</section>";
    }
    html += '<section class="r-sec no-print"><h2>Selected projects</h2><p class="r-note">Everything here was designed and built by me. ' +
      '<a href="' + HOME + '">See all ' + current().length + " projects</a>.</p><ul class=\"r-projects\">" +
      featuredRepos().map(function (repo) { return byRepo[repo]; }).filter(Boolean).map(function (p) {
        return '<li><a href="' + HOME + "#" + p.slug + '"' + vars(p) + "><b>" + esc(p.name) + "</b><span>" + esc(str(p.d.tagline, 60)) + "</span></a></li>";
      }).join("") + "</ul></section>";
    html += '</div><aside class="r-side">';
    var skills = list(r.skills, 8);
    if (skills.length) {
      html += '<section class="r-sec"><h2>Skills</h2>' + skills.map(function (g) {
        return '<div class="r-skill"><h3>' + esc(str(g.group, 40)) + "</h3><p>" +
          list(g.items, 20).map(function (it) { return esc(str(it, 40)); }).join(", ") + "</p></div>";
      }).join("") + "</section>";
    }
    var schools = list(r.education, 6);
    if (schools.length) {
      html += '<section class="r-sec"><h2>Education</h2>' + schools.map(function (e) {
        return '<div class="r-item"><h3>' + esc(str(e.school, 80)) + "</h3>" +
          (str(e.degree) ? "<p>" + esc(str(e.degree, 100)) + "</p>" : "") +
          '<span class="r-when">' + when(e) + "</span>" +
          (str(e.note) ? '<p class="r-note">' + esc(str(e.note, 200)) + "</p>" : "") + "</div>";
      }).join("") + "</section>";
    }
    main.innerHTML = html + "</aside></div></article>" + closing(true);
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
    if (!editing) count(tagged("rv"));
  }
  // what you see at #resume before there's a resume (visitors don't get the link)
  function renderNoResume() {
    document.title = "Resume · " + brand();
    main.innerHTML = '<section class="wrap stats"><a class="back" href="./">' + BACK + "Projects</a><h1>Resume</h1>" +
      '<p class="lead">There’s no resume yet, so visitors don’t see the Resume link. Fill one in with a form; it goes live when you save.</p>' +
      '<div class="p-actions" style="margin-top:20px"><button type="button" class="btn solid" id="startResume">Start the resume</button></div></section>';
    document.getElementById("startResume").addEventListener("click", beginEdit);
    window.scrollTo(0, 0);
  }

  // ---------- the resume form (edit mode) ----------
  // On #resume, edit mode shows a form instead of outlined text, so jobs, points, skills and
  // schools can be added, removed and moved. It edits `draft`, a copy of resume.json, and
  // Save writes the whole file (which also remakes resume.pdf).
  var NEW = {
    links: function () { return { label: "", url: "" }; },
    experience: function () { return { role: "", org: "", where: "", start: "", end: "", points: [] }; },
    skills: function () { return { group: "", items: [] }; },
    education: function () { return { school: "", degree: "", start: "", end: "", note: "" }; }
  };
  var MAX = { links: 6, experience: 12, skills: 8, education: 6 };
  var NOUN = { links: "link", experience: "job", skills: "skill group", education: "school" };
  var draft = null, draftFrom = "", resumeView = "form";
  var copy = function (o) { return JSON.parse(JSON.stringify(o)); };
  function startDraft() {
    if (draft) return;
    draft = Object.assign({ name: "", title: "", location: "", links: [], summary: "", experience: [], skills: [], education: [] }, copy(resume || {}));
    draftFrom = JSON.stringify(tidy(draft));
  }
  var draftChanged = function () { return !!draft && JSON.stringify(tidy(draft)) !== draftFrom; };
  // what gets saved: trimmed, without blank points, skills or entries
  function tidy(r) {
    var t = copy(r), s = function (v) { return typeof v === "string" ? v.trim() : ""; };
    var lines = function (a) { return (Array.isArray(a) ? a : []).map(s).filter(Boolean); };
    var keep = function (o, keys) { keys.forEach(function (k) { o[k] = s(o[k]); }); return keys.some(function (k) { return o[k]; }); };
    ["name", "title", "location", "summary"].forEach(function (k) { t[k] = s(t[k]); });
    t.links = (t.links || []).filter(function (l) { return keep(l, ["label", "url"]); });
    t.experience = (t.experience || []).filter(function (j) { j.points = lines(j.points); return keep(j, ["role", "org", "where", "start", "end"]) || j.points.length; });
    t.skills = (t.skills || []).filter(function (g) { g.items = lines(g.items); return keep(g, ["group"]) || g.items.length; });
    t.education = (t.education || []).filter(function (e) { return keep(e, ["school", "degree", "start", "end", "note"]); });
    return t;
  }
  var viewToggle = function () {
    return '<div class="seg" role="group" aria-label="Show">' + [["form", "Form"], ["preview", "Preview"]].map(function (v) {
      return '<button type="button" data-view="' + v[0] + '" aria-pressed="' + (resumeView === v[0]) + '">' + v[1] + "</button>";
    }).join("") + "</div>";
  };
  // a labelled input bound to a path in the draft; "lines" and "comma" fields hold a list
  function field(path, label, o) {
    o = o || {};
    var v = getPath(draft, path), id = "rf-" + path.replace(/\./g, "-");
    var val = o.as === "lines" ? list(v).join("\n") : o.as === "comma" ? list(v).join(", ") : v == null ? "" : v;
    var attrs = ' id="' + id + '" data-f="' + esc(path) + '"' + (o.as ? ' data-as="' + o.as + '"' : "") +
      (o.max ? ' maxlength="' + o.max + '"' : "") + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "");
    return '<label class="rf-field' + (o.size ? " " + o.size : "") + '" for="' + id + '"><span>' + esc(label) + (o.hint ? " <i>" + esc(o.hint) + "</i>" : "") + "</span>" +
      (o.rows ? '<textarea rows="' + o.rows + '"' + attrs + ">" + esc(val) + "</textarea>" : '<input type="' + (o.type || "text") + '"' + attrs + ' value="' + esc(val) + '">') + "</label>";
  }
  function entryTitle(key, x) {
    var t = key === "experience" ? [str(x.role), str(x.org)].filter(Boolean).join(" · ") : key === "links" ? str(x.label) : key === "skills" ? str(x.group) : str(x.school);
    return t ? esc(t) : '<span class="blank">New ' + NOUN[key] + "</span>";
  }
  var ICON = {
    up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'), down: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
    remove: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'), add: svg('<path d="M12 5v14M5 12h14"/>')
  };
  function entries(key, title, fields, note) {
    var items = list(draft[key]);
    var btn = function (act, i, label, off) {
      return '<button type="button" class="icon-btn" data-act="' + act + '" data-list="' + key + '" data-i="' + i + '" aria-label="' + label + '" title="' + label + '"' + (off ? " disabled" : "") + ">" + ICON[act] + "</button>";
    };
    return '<section class="rf-sec"><div class="rf-sec-head"><div><h2>' + title + "</h2>" + (note ? '<p class="rf-note">' + note + "</p>" : "") + "</div>" +
      (items.length < MAX[key] ? '<button type="button" class="btn small" data-act="add" data-list="' + key + '">' + ICON.add + "Add a " + NOUN[key] + "</button>" : "") + "</div>" +
      (items.length ? items.map(function (x, i) {
        return '<div class="rf-entry" data-entry="' + key + "." + i + '"><div class="rf-entry-head"><b>' + entryTitle(key, x) + '</b><span class="rf-moves">' +
          btn("up", i, "Move up", i === 0) + btn("down", i, "Move down", i === items.length - 1) + btn("remove", i, "Remove this " + NOUN[key]) +
          '</span></div><div class="rf-grid">' + fields(key + "." + i) + "</div></div>";
      }).join("") : '<p class="rf-empty">None yet.</p>') + "</section>";
  }
  function renderResumeForm(keep) {
    document.title = "Resume · " + brand();
    var y = window.scrollY;
    main.innerHTML = '<article class="wrap resume rf">' +
      '<div class="rf-top"><div><h1>Your resume</h1><p>Changes stay here until you press Save. Empty boxes are left off the page.</p></div>' + viewToggle() + "</div>" +
      '<section class="rf-sec"><div class="rf-sec-head"><h2>About you</h2></div><div class="rf-grid">' +
        field("name", "Name", { max: 60 }) + field("title", "Title", { max: 80, ph: "Product designer" }) +
        field("location", "Location", { max: 60, ph: "New York, NY", size: "wide" }) +
        field("summary", "Summary", { max: 700, rows: 4, size: "wide", hint: "a few sentences at the top" }) + "</div></section>" +
      entries("experience", "Experience", function (at) {
        return field(at + ".role", "Role", { max: 80 }) + field(at + ".org", "Company", { max: 80 }) +
          field(at + ".start", "Start", { max: 20, ph: "Mar 2022", size: "third" }) + field(at + ".end", "End", { max: 20, ph: "Present", size: "third" }) +
          field(at + ".where", "Where", { max: 60, ph: "Remote", size: "third" }) +
          field(at + ".points", "What you did", { rows: 4, as: "lines", size: "wide", hint: "one per line, up to 10" });
      }, "Newest first. New jobs go at the top.") +
      entries("skills", "Skills", function (at) {
        return field(at + ".group", "Group", { max: 40, ph: "Design" }) + field(at + ".items", "Skills", { as: "comma", hint: "separated by commas", ph: "Figma, Prototyping" });
      }) +
      entries("education", "Education", function (at) {
        return field(at + ".school", "School", { max: 80 }) + field(at + ".degree", "Degree", { max: 100 }) +
          field(at + ".start", "Start", { max: 20, size: "third" }) + field(at + ".end", "End", { max: 20, size: "third" }) +
          field(at + ".note", "Note", { max: 200, size: "third", ph: "Honors, focus…" });
      }) +
      entries("links", "Links", function (at) {
        return field(at + ".label", "Label", { max: 40, ph: "LinkedIn" }) + field(at + ".url", "Address", { max: 300, type: "url", ph: "https://" });
      }, "Shown beside your location, like LinkedIn or a portfolio.") +
      '<p class="rf-note rf-end">The Selected projects list on the page is your featured projects: change them from the home page in edit mode.</p></article>';
    if (keep) window.scrollTo(0, y);
    else { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }
  main.addEventListener("input", function (e) {
    var el = e.target.closest && e.target.closest("[data-f]");
    if (!el || !draft) return;
    var v = el.value;
    setPath(draft, el.dataset.f, el.dataset.as === "lines" ? v.split("\n") : el.dataset.as === "comma" ? v.split(",") : v);
    var entry = el.closest("[data-entry]");
    if (entry) entry.querySelector(".rf-entry-head b").innerHTML = entryTitle(entry.dataset.entry.split(".")[0], getPath(draft, entry.dataset.entry));
    note = "";
    showBar();
  });
  main.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-act],[data-view]");
    if (!b || !draft) return;
    if (b.dataset.view) { resumeView = b.dataset.view; return route(); }
    var key = b.dataset.list, a = draft[key] = list(draft[key]), i = +b.dataset.i, to = i, act = b.dataset.act;
    if (act === "add") { to = key === "experience" || key === "education" ? 0 : a.length; a.splice(to, 0, NEW[key]()); }
    if (act === "remove") {
      var one = {}; one[key] = [a[i]];
      if (tidy(one)[key].length && !confirm("Remove this " + NOUN[key] + "?")) return;
      a.splice(i, 1);
    }
    if (act === "up" || act === "down") { to = act === "up" ? i - 1 : i + 1; a.splice(to, 0, a.splice(i, 1)[0]); }
    renderResumeForm(true);
    showBar();
    var moved = main.querySelector('[data-entry="' + key + "." + to + '"]');
    if (!moved) return;
    if (act === "add") { moved.scrollIntoView({ block: "center" }); moved.querySelector("input,textarea").focus({ preventScroll: true }); }
    else if (act !== "remove") {
      var same = moved.querySelector('[data-act="' + act + '"]:not(:disabled)') || moved.querySelector("[data-act]:not(:disabled)");
      moved.scrollIntoView({ block: "nearest" }); same.focus({ preventScroll: true });
    }
  });
  // writes the whole file; the first save creates it
  function saveResume() {
    var r = tidy(draft), path = "repos/" + OWNER + "/" + SITE + "/contents/resume.json";
    return gh(path).then(function (f) { return f.sha; }, function (e) { if (e.status === 404) return null; throw e; }).then(function (sha) {
      return gh(path, { method: "PUT", body: JSON.stringify(Object.assign({
        message: (sha ? "Update" : "Add") + " the resume from the portfolio", content: encode(JSON.stringify(r, null, 2) + "\n")
      }, sha ? { sha: sha } : {})) });
    }).then(function () {
      resume = r; draftFrom = JSON.stringify(tidy(draft));
      resumeLink();
    });
  }

  // ---------- views, for you only ----------
  var fbReady = null;
  function firebase() {
    if (!fbReady) {
      var load = function (src) {
        return new Promise(function (ok, no) {
          var el = document.createElement("script");
          el.src = "https://cdn.jsdelivr.net/npm/firebase@10.14.1/" + src; el.async = false;
          el.onload = ok; el.onerror = no; document.head.appendChild(el);
        });
      };
      fbReady = ["firebase-app-compat.js", "firebase-auth-compat.js", "firebase-firestore-compat.js"]
        .reduce(function (p, s) { return p.then(function () { return load(s); }); }, Promise.resolve())
        .then(function () { if (!window.firebase.apps.length) window.firebase.initializeApp(FIREBASE); return window.firebase; });
    }
    return fbReady;
  }
  function when(t) {
    if (!t) return "";
    var dt = new Date(t), day = new Date(), time = dt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    if (dt.toDateString() === day.toDateString()) return "today " + time;
    day.setDate(day.getDate() - 1);
    return dt.toDateString() === day.toDateString() ? "yesterday " + time
      : dt.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + ", " + time;
  }
  // one row per tagged link (and one for untagged visits): home page visits, resume views, downloads
  // the projects one link opened, in the order first opened, each once ("× 2" when opened in more than one visit)
  function projList(names) {
    if (!names || !names.length) return '<span class="zero">–</span>';
    var n = {}, order = [];
    names.forEach(function (name) { if (!n[name]) order.push(name); n[name] = (n[name] || 0) + 1; });
    return order.map(function (name) { return esc(name) + (n[name] > 1 ? ' <span class="zero">× ' + n[name] + "</span>" : ""); }).join(", ");
  }
  function sources(by) {
    var keys = Object.keys(by).sort(function (a, b) { return !a ? 1 : !b ? -1 : by[b].last - by[a].last; });
    if (!keys.length) return '<p class="lead" style="margin-top:12px">None yet.</p>';
    var num = function (n) { return '<td class="n">' + (n || '<span class="zero">–</span>') + "</td>"; };
    return '<div class="table-scroll"><table><thead><tr><th>Link</th><th class="n">Visits</th>' + (resume ? '<th class="n">Resume</th><th class="n">Downloaded</th>' : "") +
      '<th>Projects opened</th><th class="n" title="Opened by software, such as an email link scanner">Automated</th><th>Last</th></tr></thead><tbody>' + keys.map(function (t) {
        var r = by[t];
        return "<tr><td>" + (t ? "<b>" + esc(t) + "</b>" : "Direct, no tag") + "</td>" + num(r.pf) + (resume ? num(r.rv) + num(r.rd) : "") + '<td class="projs">' + projList(r.projects) + "</td>" + num(r.auto) + "<td>" + when(r.last) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  // every visit, newest first, with its date and time; a line marks a gap of over half an hour,
  // so one person's visit (home page, then projects, then the resume) reads as a group
  function recent(log) {
    if (!log.length) return '<p class="lead" style="margin-top:12px">None yet.</p>';
    var full = function (t) {
      return new Date(t).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    };
    return '<div class="table-scroll"><table class="visit-log"><thead><tr><th>When</th><th>Link</th><th>What</th></tr></thead><tbody>' +
      log.map(function (e, i) {
        var split = i > 0 && log[i - 1].at - e.at > 30 * 6e4;
        return '<tr class="' + (split ? "split" : "") + (e.auto ? " auto" : "") + '"><td>' + esc(full(e.at)) + "</td><td>" +
          (e.tag ? "<b>" + esc(e.tag) + "</b>" : '<span class="zero">no tag</span>') + "</td><td>" + esc(e.what) +
          (e.auto ? ' <span class="zero">· automated</span>' : "") + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      (log.length >= 150 ? '<p class="r-note" style="margin-top:8px">The latest 150.</p>' : "");
  }
  // makes ?ref=<tag> links to send; nothing is stored, the tag shows up above once the link is opened
  // up to 16 characters, cut at a whole word
  function linkTag(s) {
    var t = slugify(String(s || ""));
    if (t.length <= 16) return t;
    t = t.slice(0, 17);
    return t.lastIndexOf("-") > 0 ? t.slice(0, t.lastIndexOf("-")) : t.slice(0, 16);
  }
  function linkMaker() {
    return '<section class="linkmaker"><h2>Make a link to send</h2><p class="lead">Each company gets its own link, so you can see who opened it and whether they looked at your resume.</p>' +
      '<label class="rf-field" for="lmName"><span>Company or person</span><input id="lmName" placeholder="Acme" maxlength="40" autocomplete="off"></label>' +
      '<div id="lmOut"></div></section>';
  }
  function armLinkMaker() {
    var input = document.getElementById("lmName"), out = document.getElementById("lmOut");
    var draw = function () {
      var t = linkTag(input.value);
      if (!t) { out.innerHTML = ""; return; }
      var links = [["Home page", HOME + "?ref=" + t]].concat(resume ? [["Resume", HOME + "?ref=" + t + "#resume"]] : []);
      out.innerHTML = '<p class="lm-tag">Tag <b>' + esc(t) + "</b></p>" + links.map(function (l) {
        return '<div class="lm-row"><span class="lm-label">' + l[0] + '</span><code>' + esc(l[1]) + '</code><button type="button" class="btn small" data-copy="' + esc(l[1]) + '">Copy</button></div>';
      }).join("");
    };
    input.addEventListener("input", draw);
    out.addEventListener("click", function (e) {
      var b = e.target.closest("[data-copy]");
      if (!b) return;
      var done = function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(done, function () { prompt("Copy this link:", b.dataset.copy); });
      else prompt("Copy this link:", b.dataset.copy);
    });
  }
  function renderStats() {
    document.title = "Views · " + brand();
    try { localStorage.setItem(ME, "1"); } catch (e) {}
    if (isMe()) ownerLinks();
    main.innerHTML = '<section class="wrap stats"><a class="back" href="./">' + BACK + "Projects</a>" +
      "<h1>Views</h1><p class=\"lead\">Only you can see these. This browser's own visits aren't counted.</p>" +
      linkMaker() +
      '<div id="statsBody"><p class="loading">Checking you’re signed in…</p></div></section>';
    var body = function (h) { var el = document.getElementById("statsBody"); if (el) el.innerHTML = h; };
    armLinkMaker();
    firebase().then(function (fb) {
      var google = function () {
        fb.auth().signInWithPopup(new fb.auth.GoogleAuthProvider()).catch(function (e) { body('<p class="lead">' + esc(e.message) + "</p>"); });
      };
      fb.auth().onAuthStateChanged(function (user) {
        if (!user) {
          body('<p class="lead" style="margin-top:20px">Sign in with the Google account your launchpad uses.</p>' +
            '<div class="p-actions"><button class="btn solid" data-in="google">Sign in with Google</button></div>');
          main.querySelector("[data-in]").addEventListener("click", google);
          return;
        }
        fb.firestore().collection("showcase_visits").orderBy("at", "desc").limit(5000).get().then(function (snap) {
          var home = {}, proj = {}, by = {}, log = [], total = 0, month = 0, auto = 0, cutoff = Date.now() - 30 * 864e5;
          var tally = function (t, col, at) {
            var r = by[t] || (by[t] = { pf: 0, rv: 0, rd: 0, pp: 0, auto: 0, last: 0, projects: [] }); r[col]++; if (at > r.last) r.last = at;
            return r;
          };
          var fromShort = {};
          Object.keys(bySlug).forEach(function (slug) { fromShort[shortSlug(slug)] = slug; });
          var projName = function (slug) { return bySlug[slug] ? bySlug[slug].name : slug || "a project"; };
          // what one code means, for the log
          var read = function (k) {
            var m;
            if ((m = /^pf(?:-(.*))?$/.exec(k))) return { tag: m[1] || "", what: "Home page" };
            if ((m = /^pt-([a-z0-9]{4})-(.*)$/.exec(k))) return { tag: m[2], what: projName(fromShort[m[1]]) };
            if ((m = /^pp-(.*)$/.exec(k))) return { tag: "", what: projName(m[1]) };
            if ((m = /^r([vd])(?:-(.*))?$/.exec(k))) return { tag: m[2] || "", what: m[1] === "v" ? "Viewed the resume" : "Downloaded the resume" };
            return null;
          };
          var add = function (m, key, at) { var r = m[key] || (m[key] = { n: 0, last: 0 }); r.n++; if (at > r.last) r.last = at; };
          snap.docs.forEach(function (doc) {
            var v = doc.data(), k = String(v.k || ""), at = v.at && v.at.toMillis ? v.at.toMillis() : 0;
            var e = read(k.replace(/^a-/, ""));
            if (e && log.length < 150) { e.at = at; e.auto = k.indexOf("a-") === 0; log.push(e); }
            // automated browsers (link scanners, crawlers, tests): their own column, never in the visit counts
            if (k.indexOf("a-") === 0) { if (/^a-pf(-|$)/.test(k)) { auto++; tally(k.slice(5), "auto", at); } return; }
            if (k === "pf" || k.indexOf("pf-") === 0) { add(home, k.slice(3), at); tally(k.slice(3), "pf", at); total++; if (at > cutoff) month++; }
            else if (k.indexOf("pp-") === 0) add(proj, k.slice(3), at);
            else if (k.indexOf("pt-") === 0) {
              var slug = fromShort[k.slice(3, 7)], r = tally(k.slice(8), "pp", at);
              if (slug) { add(proj, slug, at); r.projects.unshift(projName(slug)); } // newest come first, so this ends oldest first
            }
            else if (/^r[vd](-|$)/.test(k)) tally(k.slice(3), k.slice(0, 2), at);
          });
          var rows = function (m, label) {
            var keys = Object.keys(m).sort(function (a, b) { return m[b].n - m[a].n; });
            return keys.length ? "<table><thead><tr><th>" + label + '</th><th style="text-align:right">Views</th><th>Last</th></tr></thead><tbody>' +
              keys.map(function (key) {
                var name = bySlug[key] ? bySlug[key].name : key;
                return "<tr><td>" + esc(name) + '</td><td class="n">' + m[key].n + "</td><td>" + when(m[key].last) + "</td></tr>";
              }).join("") + "</tbody></table>" : '<p class="lead" style="margin-top:12px">None yet.</p>';
          };
          body('<div class="stat-row"><div><b>' + total + "</b><span>visits to the home page</span></div>" +
            "<div><b>" + month + "</b><span>in the last 30 days</span></div>" +
            "<div><b>" + Object.keys(by).filter(Boolean).length + "</b><span>tagged links opened</span></div>" +
            "<div><b>" + auto + "</b><span>opened by automated browsers (scanners, crawlers), not in these counts</span></div></div>" +
            "<h2>Who it came from</h2>" + sources(by) +
            "<h2>Recent visits</h2>" + recent(log) +
            "<h2>Project pages</h2>" + rows(proj, "Project"));
        }, function (e) {
          var who = user.email || user.displayName || "another account";
          var via = (user.providerData[0] || {}).providerId === "github.com" ? " (through GitHub)" : "";
          body('<p class="lead" style="margin-top:20px">You’re signed in as ' + esc(who) + via + ", which can’t see the views" +
            (e.code === "permission-denied" ? "" : " (" + esc(e.code || e.message) + ")") +
            ". Switch to the Google account your launchpad uses.</p>" +
            '<div class="p-actions"><button class="btn solid" data-in="google">Switch to Google</button></div>');
          main.querySelector("[data-in]").addEventListener("click", google);
        });
      });
    }, function () { body('<p class="lead">Couldn’t load the sign-in library. Check the connection and try again.</p>'); });
  }

  // ---------- a nudge after a while ----------
  // After a minute of looking (only while the tab is in view), a small card suggests the
  // resume and getting in touch. Once per visit; never in edit mode or on the stats page.
  // On a local copy, ?nudge-now shows it after 3 seconds.
  var NUDGE_AFTER = !LIVE && /[?&]nudge-now/.test(location.search) ? 3e3 : 60e3, NUDGE_KEY = "projects:nudged";
  function startNudge() {
    try { if (sessionStorage.getItem(NUDGE_KEY)) return; } catch (e) {}
    var seen = 0, last = Date.now();
    var timer = setInterval(function () {
      var now = Date.now();
      if (document.visibilityState === "visible") seen += now - last;
      last = now;
      var h = location.hash;
      if (seen < NUDGE_AFTER || editing || h === "#stats" || h === "#resume") return;
      clearInterval(timer);
      showNudge();
    }, 1000);
  }
  function showNudge() {
    try { sessionStorage.setItem(NUDGE_KEY, "1"); } catch (e) {}
    var el = document.createElement("aside");
    el.className = "nudge";
    el.setAttribute("aria-label", "Before you go");
    el.innerHTML = '<button type="button" class="nudge-x" aria-label="Close">' + svg('<path d="M6 6l12 12M18 6L6 18"/>') + "</button>" +
      "<p><b>Thanks for stopping by!</b> I’d love to hear what you think, and I’m happy to get in touch via email.</p>" +
      '<div class="p-actions">' + emailChip() +
        (resume ? '<a class="btn solid" href="./#resume">See my resume</a>' : "") + "</div>";
    var close = function () {
      el.classList.remove("in");
      setTimeout(function () { el.remove(); }, 250);
      document.removeEventListener("keydown", onKey);
    };
    var onKey = function (e) { if (e.key === "Escape") close(); };
    el.addEventListener("click", function (e) { if (e.target.closest(".nudge-x, a")) close(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(el);
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add("in"); }); });
  }
})();
