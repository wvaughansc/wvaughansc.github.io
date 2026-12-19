/* What to Watch — a small streaming finder powered by the TMDB API.
   No build step. config.js holds the settings; this file does the rest. */
(function () {
  "use strict";

  /* ---------- settings ---------- */

  const CFG = window.TMDB_CONFIG || {};
  const API = CFG.apiBase || "https://api.themoviedb.org/3";
  const IMG = CFG.imageBase || "https://image.tmdb.org/t/p";
  const REGION = CFG.region || "US";
  const LANG = CFG.language || "en-US";
  const LIST_SIZE = CFG.listSize || 12;
  const TTL = (CFG.cacheMinutes || 360) * 60 * 1000;
  const STORE_PREFIX = "watch.v1:";
  const THUMB = CFG.thumbSize || "w185";
  const POSTER = CFG.posterSize || "w342";
  const BACKDROP = CFG.backdropSize || "w780";
  const LOGO = CFG.logoSize || "w92";

  /* Where-to-watch groups, in display order. */
  const GROUPS = [
    { key: "stream", label: "Included with subscription", short: "Subscription" },
    { key: "free", label: "Free or with ads", short: "Free / ads" },
    { key: "rent", label: "Rent", short: "Rent" },
    { key: "buy", label: "Buy", short: "Buy" }
  ];

  /* Browse tabs. Each one loads a TMDB list, then adds US watch providers. */
  const TABS = [
    {
      id: "documentaries",
      label: "Documentaries",
      heading: "Popular documentaries",
      note: "Most popular now",
      path: "/discover/movie",
      mediaType: "movie",
      params: { with_genres: 99, sort_by: "popularity.desc", include_adult: false, "vote_count.gte": 5, page: 1 }
    },
    {
      id: "trending",
      label: "Trending",
      heading: "Trending this week",
      note: "Hot right now",
      path: "/trending/all/week",
      mediaType: "all",
      params: { page: 1 }
    },
    {
      id: "movies",
      label: "Popular movies",
      heading: "Popular movies",
      note: "Most watched now",
      path: "/movie/popular",
      mediaType: "movie",
      params: { region: REGION, page: 1 }
    },
    {
      id: "tv",
      label: "Popular TV",
      heading: "Popular TV shows",
      note: "Most watched now",
      path: "/tv/popular",
      mediaType: "tv",
      params: { page: 1 }
    },
    {
      id: "new",
      label: "New releases",
      heading: "New releases",
      note: "Now playing in theaters",
      path: "/movie/now_playing",
      mediaType: "movie",
      params: { region: REGION, page: 1 }
    }
  ];

  /* ---------- elements ---------- */

  const $ = function (id) { return document.getElementById(id); };
  const topbar = $("topbar");
  const searchForm = $("search-form");
  const searchInput = $("search-input");
  const searchClear = $("search-clear");
  const searchStatus = $("search-status");
  const tabsEl = $("tabs");
  const resultsSection = $("results-section");
  const resultsHeading = $("results-heading");
  const clearResults = $("clear-results");
  const resultsList = $("results-list");
  const browseSection = $("browse-section");
  const browseHeading = $("browse-heading");
  const browseNote = $("browse-note");
  const browseList = $("browse-list");
  const sheet = $("detail-sheet");
  const detailPanel = $("detail-panel");
  const detailClose = $("detail-close");
  const detailBody = $("detail-body");
  const siteFooter = document.querySelector(".site-footer");
  const skipLink = document.querySelector(".skip");

  /* ---------- cache (memory + sessionStorage) ---------- */

  const mem = new Map();

  function cacheGet(key) {
    const now = Date.now();
    const hit = mem.get(key);
    if (hit) {
      if (now - hit.t < TTL) return hit.v;
      mem.delete(key);
    }
    try {
      const raw = sessionStorage.getItem(STORE_PREFIX + key);
      if (raw) {
        const entry = JSON.parse(raw);
        if (entry && now - entry.t < TTL) {
          mem.set(key, entry);
          return entry.v;
        }
        sessionStorage.removeItem(STORE_PREFIX + key);
      }
    } catch (e) { /* sessionStorage can be off or full */ }
    return null;
  }

  function cacheSet(key, value) {
    const entry = { t: Date.now(), v: value };
    mem.set(key, entry);
    try {
      sessionStorage.setItem(STORE_PREFIX + key, JSON.stringify(entry));
    } catch (e) { /* quota: memory cache still works */ }
  }

  /* ---------- TMDB calls ---------- */

  async function api(path, params, signal) {
    if (!CFG.apiKey) throw new Error("No TMDB API key is set in config.js.");
    const url = new URL(API + path);
    url.searchParams.set("api_key", CFG.apiKey);
    url.searchParams.set("language", LANG);
    if (params) {
      Object.keys(params).forEach(function (k) {
        if (params[k] !== undefined && params[k] !== null) url.searchParams.set(k, params[k]);
      });
    }
    const res = await fetch(url.toString(), {
      signal: signal,
      headers: { Accept: "application/json" }
    });
    if (!res.ok) {
      let message = "TMDB answered with status " + res.status + ".";
      try {
        const body = await res.json();
        if (body && body.status_message) message = body.status_message;
      } catch (e) { /* not JSON */ }
      throw new Error(message);
    }
    return res.json();
  }

  /* ---------- normalising TMDB data ---------- */

  function pickProviders(list) {
    const out = [];
    const seen = new Set();
    (Array.isArray(list) ? list : [])
      .slice()
      .sort(function (a, b) { return (a.display_priority || 999) - (b.display_priority || 999); })
      .forEach(function (p) {
        const name = String(p.provider_name || "").replace(/\s+/g, " ").trim();
        if (!name || seen.has(p.provider_id)) return;
        seen.add(p.provider_id);
        out.push({ id: p.provider_id, name: name, logo: p.logo_path || null });
      });
    return out;
  }

  function normalizeTitle(d, mediaType) {
    const isTv = mediaType === "tv";
    const title = (isTv ? d.name : d.title) || d.original_title || d.original_name || "Untitled";
    const date = (isTv ? d.first_air_date : d.release_date) || "";
    const wp = d["watch/providers"] && d["watch/providers"].results ? d["watch/providers"].results[REGION] : null;
    const us = wp || {};
    return {
      id: d.id,
      mediaType: mediaType,
      title: title,
      date: date,
      year: date ? String(date).slice(0, 4) : "",
      poster: d.poster_path || null,
      backdrop: d.backdrop_path || null,
      overview: (d.overview || "").trim(),
      rating: typeof d.vote_average === "number" ? Math.round(d.vote_average * 10) / 10 : 0,
      votes: d.vote_count || 0,
      runtime: isTv ? null : (d.runtime || null),
      seasons: isTv ? (d.number_of_seasons || null) : null,
      episodes: isTv ? (d.number_of_episodes || null) : null,
      genres: (d.genres || []).map(function (g) { return g.name; }).filter(Boolean),
      watch: {
        stream: pickProviders(us.flatrate),
        free: pickProviders([].concat(us.free || [], us.ads || [])),
        rent: pickProviders(us.rent),
        buy: pickProviders(us.buy)
      }
    };
  }

  function imgUrl(path, size) {
    return IMG + "/" + size + path;
  }

  function initial(title) {
    const ch = String(title || "").trim().charAt(0);
    return ch ? ch.toUpperCase() : "?";
  }

  function formatRuntime(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h && m) return h + "h " + m + "m";
    if (h) return h + "h";
    return m + "m";
  }

  /* ---------- small DOM helper ---------- */

  function h(tag, attrs) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        const val = attrs[key];
        if (val === null || val === undefined || val === false) return;
        if (key === "text") node.textContent = val;
        else if (key === "class") node.className = val;
        else if (key.indexOf("on") === 0 && typeof val === "function") node.addEventListener(key.slice(2), val);
        else node.setAttribute(key, val === true ? "" : val);
      });
    }
    for (let i = 2; i < arguments.length; i++) add(node, arguments[i]);
    return node;
  }

  function add(node, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { add(node, k); }); return; }
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }

  /* ---------- title fetching (deduped + cached) ---------- */

  const inflight = new Map();
  const modelStore = new Map();

  function keyOf(m) { return m.mediaType + ":" + m.id; }
  function remember(m) { modelStore.set(keyOf(m), m); }
  function titleKey(mediaType, id) { return "title:" + REGION + ":" + mediaType + ":" + id; }

  function getTitle(mediaType, id) {
    const key = titleKey(mediaType, id);
    const hit = cacheGet(key);
    if (hit) { remember(hit); return Promise.resolve(hit); }
    if (inflight.has(key)) return inflight.get(key);
    const p = api("/" + mediaType + "/" + id, { append_to_response: "watch/providers" })
      .then(function (data) {
        const model = normalizeTitle(data, mediaType);
        cacheSet(key, model);
        remember(model);
        return model;
      })
      .finally(function () { inflight.delete(key); });
    inflight.set(key, p);
    return p;
  }

  /* ---------- rendering: poster, pills, watch block ---------- */

  function posterEl(m, extraClass, size) {
    const wrap = h("span", { class: "poster" + (extraClass ? " " + extraClass : "") });
    if (m.poster) {
      const im = h("img", {
        src: imgUrl(m.poster, size || THUMB),
        alt: "",
        loading: "lazy",
        decoding: "async",
        draggable: "false"
      });
      im.addEventListener("load", function () { im.classList.add("is-loaded"); }, { once: true });
      im.addEventListener("error", function () {
        im.remove();
        wrap.classList.add("poster--empty");
        wrap.textContent = initial(m.title);
      }, { once: true });
      wrap.append(im);
      if (im.complete && im.naturalWidth) im.classList.add("is-loaded");
    } else {
      wrap.classList.add("poster--empty");
      wrap.textContent = initial(m.title);
    }
    return wrap;
  }

  function logoImg(p) {
    const im = h("img", {
      class: "pill__logo",
      src: imgUrl(p.logo, LOGO),
      alt: "",
      loading: "lazy",
      decoding: "async",
      width: "20",
      height: "20"
    });
    im.addEventListener("error", function () { im.remove(); }, { once: true });
    return im;
  }

  function watchBlock(watch, large) {
    if (!watch) return null;
    const tag = large ? "div" : "span";
    const wrap = h(tag, { class: "watch" + (large ? " watch--large" : "") });
    let any = false;
    GROUPS.forEach(function (g) {
      const list = watch[g.key] || [];
      if (!list.length) return;
      any = true;
      const pills = h(tag, { class: "pills" });
      list.forEach(function (p) {
        const pill = h("span", { class: "pill" + (p.logo ? "" : " pill--plain") });
        if (p.logo) pill.append(logoImg(p));
        pill.append(h("span", { class: "pill__name", text: p.name }));
        pills.append(pill);
      });
      wrap.append(h(tag, { class: "watch__group" },
        h(tag, { class: "watch__label watch__label--" + g.key, text: large ? g.label : g.short }),
        pills
      ));
    });
    return any ? wrap : null;
  }

  /* ---------- rendering: cards and lists ---------- */

  function cardEl(m) {
    const meta = h("span", { class: "card__meta" });
    if (m.year) meta.append(h("span", { text: m.year }));
    meta.append(h("span", { class: "badge", text: m.mediaType === "tv" ? "TV" : "Movie" }));
    if (m.rating > 0) meta.append(h("span", { class: "rating", text: "★ " + m.rating.toFixed(1) }));

    const body = h("span", { class: "card__body" },
      h("span", { class: "card__title", text: m.title }),
      meta
    );
    const w = watchBlock(m.watch, false);
    if (w) body.append(w);
    else body.append(h("span", { class: "watch__none", text: "Not on a US service right now" }));

    const btn = h("button", {
      type: "button",
      class: "card",
      "aria-label": m.title + (m.year ? " (" + m.year + ")" : "") + ", " + (m.mediaType === "tv" ? "TV show" : "movie") + ". Open details."
    }, posterEl(m, "", THUMB), body);
    btn.addEventListener("click", function () { openDetail(m, btn); });
    return btn;
  }

  function renderCards(container, list) {
    container.textContent = "";
    const frag = document.createDocumentFragment();
    list.forEach(function (m) { frag.append(cardEl(m)); });
    container.append(frag);
  }

  function renderSkeletons(container, count) {
    container.textContent = "";
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      frag.append(h("div", { class: "card card--skeleton", "aria-hidden": "true" },
        h("span", { class: "sk sk--poster" }),
        h("span", { class: "sk-lines" },
          h("span", { class: "sk sk--title" }),
          h("span", { class: "sk sk--meta" }),
          h("span", { class: "sk sk--line" }),
          h("span", { class: "sk sk--line sk--short" })
        )
      ));
    }
    container.append(frag);
  }

  function renderEmpty(container, title, text) {
    container.textContent = "";
    container.append(h("div", { class: "state" },
      h("p", { class: "state__title", text: title }),
      h("p", { class: "state__text", text: text })
    ));
  }

  function renderError(container, err, retry) {
    container.textContent = "";
    const message = err && err.message ? err.message : "Something went wrong.";
    container.append(h("div", { class: "state", role: "alert" },
      h("p", { class: "state__title", text: "Could not load this right now" }),
      h("p", { class: "state__text", text: message }),
      h("button", { type: "button", class: "btn", text: "Try again", onclick: retry })
    ));
  }

  /* ---------- browse tabs ---------- */

  let activeTab = TABS[0];
  let mode = "browse"; // "browse" | "search"
  let listController = null;
  let browseSeq = 0;
  const tabButtons = new Map();

  function listKey(tab) { return "list:" + REGION + ":" + tab.id; }
  function searchKey(query) { return "search:" + REGION + ":" + query.toLowerCase(); }

  function buildTabs() {
    TABS.forEach(function (tab, i) {
      const btn = h("button", {
        type: "button",
        class: "tab",
        role: "tab",
        id: "tab-" + tab.id,
        "aria-controls": "browse-list",
        "aria-selected": i === 0 ? "true" : "false",
        tabindex: i === 0 ? "0" : "-1",
        text: tab.label
      });
      btn.addEventListener("click", function () { showTab(tab); });
      btn.addEventListener("keydown", function (e) {
        let idx = -1;
        if (e.key === "ArrowRight") idx = (i + 1) % TABS.length;
        else if (e.key === "ArrowLeft") idx = (i - 1 + TABS.length) % TABS.length;
        else if (e.key === "Home") idx = 0;
        else if (e.key === "End") idx = TABS.length - 1;
        if (idx < 0) return;
        e.preventDefault();
        showTab(TABS[idx]);
        const next = tabButtons.get(TABS[idx].id);
        if (next) next.focus();
      });
      tabButtons.set(tab.id, btn);
      tabsEl.append(btn);
    });
  }

  function updateTabs() {
    tabButtons.forEach(function (btn, id) {
      const on = id === activeTab.id;
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
    });
    const active = tabButtons.get(activeTab.id);
    if (active) ensureTabVisible(active);
  }

  function ensureTabVisible(btn) {
    const left = btn.offsetLeft;
    const right = left + btn.offsetWidth;
    const viewLeft = tabsEl.scrollLeft;
    const viewRight = viewLeft + tabsEl.clientWidth;
    if (left < viewLeft + 8) tabsEl.scrollTo({ left: Math.max(0, left - 16), behavior: "smooth" });
    else if (right > viewRight - 8) tabsEl.scrollTo({ left: right - tabsEl.clientWidth + 16, behavior: "smooth" });
  }

  async function loadList(tab, force, key) {
    if (!force) {
      const hit = cacheGet(key);
      if (hit) return hit;
    }
    if (listController) listController.abort();
    listController = new AbortController();
    const signal = listController.signal;

    const data = await api(tab.path, tab.params, signal);
    const raw = (data.results || []).filter(function (r) {
      const t = r.media_type || tab.mediaType;
      return t === "movie" || t === "tv";
    }).slice(0, LIST_SIZE);
    if (!raw.length) throw new Error("No titles came back for this list. Try again in a moment.");

    // Add US watch providers for every title (one detail call per title, run in parallel).
    const models = await Promise.all(raw.map(function (r) {
      const mt = r.media_type || tab.mediaType;
      return getTitle(mt, r.id).catch(function () { return null; });
    }));
    const list = models.filter(Boolean);
    if (!list.length) throw new Error("Could not load the titles in this list.");
    if (list.length === models.length) cacheSet(key, list);
    return list;
  }

  async function showTab(tab, force) {
    mode = "browse";
    activeTab = tab;
    updateTabs();
    browseHeading.textContent = tab.heading;
    browseNote.textContent = tab.note;

    const seq = ++browseSeq;
    const key = listKey(tab);
    const hit = !force ? cacheGet(key) : null;
    if (hit) {
      if (listController) { listController.abort(); listController = null; }
      browseList.setAttribute("aria-busy", "false");
      renderCards(browseList, hit);
      return;
    }

    browseList.setAttribute("aria-busy", "true");
    renderSkeletons(browseList, 6);
    try {
      const list = await loadList(tab, force, key);
      if (seq !== browseSeq) return;
      browseList.setAttribute("aria-busy", "false");
      renderCards(browseList, list);
    } catch (err) {
      if (seq !== browseSeq || (err && err.name === "AbortError")) return;
      browseList.setAttribute("aria-busy", "false");
      renderError(browseList, err, function () { showTab(tab, true); });
    }
  }

  /* ---------- search ---------- */

  let searchController = null;
  let searchSeq = 0;
  let searchTimer = 0;

  async function loadSearch(query, signal) {
    const key = searchKey(query);
    const hit = cacheGet(key);
    if (hit) return hit;
    const data = await api("/search/multi", { query: query, include_adult: false, page: 1 }, signal);
    const raw = (data.results || []).filter(function (r) {
      return r.media_type === "movie" || r.media_type === "tv";
    }).slice(0, LIST_SIZE);
    if (!raw.length) return [];
    const models = await Promise.all(raw.map(function (r) {
      return getTitle(r.media_type, r.id).catch(function () { return null; });
    }));
    const list = models.filter(Boolean);
    if (list.length && list.length === models.length) cacheSet(key, list);
    return list;
  }

  function resultCount(n, query) {
    return n + (n === 1 ? " result" : " results") + " for “" + query + "”.";
  }

  function enterSearch(query) {
    mode = "search";
    window.clearTimeout(searchTimer);
    if (searchController) searchController.abort();
    searchController = new AbortController();
    const seq = ++searchSeq;
    if (listController) { listController.abort(); listController = null; }

    tabsEl.hidden = true;
    browseSection.hidden = true;
    resultsSection.hidden = false;
    resultsHeading.textContent = "Results for “" + query + "”";

    const key = searchKey(query);
    const hit = cacheGet(key);
    if (hit) {
      resultsList.setAttribute("aria-busy", "false");
      if (hit.length) renderCards(resultsList, hit);
      else renderEmpty(resultsList, "No matches", "No movies or TV shows matched “" + query + "”. Check the spelling or try a shorter title.");
      searchStatus.textContent = resultCount(hit.length, query);
      return;
    }

    resultsList.setAttribute("aria-busy", "true");
    renderSkeletons(resultsList, 4);
    searchStatus.textContent = "Searching for " + query + "…";

    loadSearch(query, searchController.signal).then(function (list) {
      if (seq !== searchSeq) return;
      resultsList.setAttribute("aria-busy", "false");
      if (!list.length) renderEmpty(resultsList, "No matches", "No movies or TV shows matched “" + query + "”. Check the spelling or try a shorter title.");
      else renderCards(resultsList, list);
      searchStatus.textContent = resultCount(list.length, query);
    }).catch(function (err) {
      if (seq !== searchSeq || (err && err.name === "AbortError")) return;
      resultsList.setAttribute("aria-busy", "false");
      renderError(resultsList, err, function () { enterSearch(query); });
      searchStatus.textContent = "The search failed.";
    });
  }

  function exitSearch() {
    window.clearTimeout(searchTimer);
    searchSeq++;
    if (searchController) { searchController.abort(); searchController = null; }
    mode = "browse";
    searchInput.value = "";
    searchClear.hidden = true;
    resultsSection.hidden = true;
    tabsEl.hidden = false;
    browseSection.hidden = false;
    searchStatus.textContent = "";
  }

  function wireSearch() {
    searchInput.addEventListener("input", function () {
      const q = searchInput.value.trim();
      searchClear.hidden = !q;
      window.clearTimeout(searchTimer);
      if (!q) {
        if (mode === "search") exitSearch();
        return;
      }
      searchTimer = window.setTimeout(function () { enterSearch(q); }, 350);
    });

    searchForm.addEventListener("submit", function (e) {
      e.preventDefault();
      const q = searchInput.value.trim();
      if (!q) return;
      searchInput.blur();
      window.clearTimeout(searchTimer);
      enterSearch(q);
    });

    searchClear.addEventListener("click", function () {
      exitSearch();
      searchInput.focus();
    });

    clearResults.addEventListener("click", function () {
      exitSearch();
      searchInput.focus();
    });
  }

  /* ---------- detail sheet ---------- */

  let lastFocus = null;
  let sheetFromPush = false;

  function hashFor(m) { return "#" + m.mediaType + "/" + m.id; }

  function parseHash() {
    const match = /^#(movie|tv)\/(\d+)$/.exec(location.hash || "");
    return match ? { mediaType: match[1], id: Number(match[2]) } : null;
  }

  function setPageInert(on) {
    [topbar, document.querySelector("main"), siteFooter, skipLink].forEach(function (node) {
      if (node) node.inert = on;
    });
  }

  function detailEl(m) {
    const frag = document.createDocumentFragment();

    const hero = h("div", { class: "detail__hero" + (m.backdrop ? "" : " detail__hero--empty") });
    if (m.backdrop) {
      const backdrop = h("img", {
        class: "detail__backdrop",
        src: imgUrl(m.backdrop, BACKDROP),
        alt: "",
        decoding: "async"
      });
      backdrop.addEventListener("error", function () {
        backdrop.remove();
        hero.classList.add("detail__hero--empty");
      }, { once: true });
      hero.append(backdrop);
    }
    hero.append(h("div", { class: "detail__shade" }));
    frag.append(hero);

    const intro = h("div", { class: "detail__intro" },
      h("p", { class: "detail__kicker", text: m.mediaType === "tv" ? "TV show" : "Movie" }),
      h("h2", { class: "detail__title", id: "detail-title", text: m.title })
    );

    const meta = h("p", { class: "detail__meta" });
    if (m.year) meta.append(h("span", { text: m.year }));
    if (m.mediaType === "movie") {
      if (m.runtime) meta.append(h("span", { text: formatRuntime(m.runtime) }));
    } else if (m.seasons) {
      meta.append(h("span", { text: m.seasons + (m.seasons === 1 ? " season" : " seasons") }));
    }
    if (m.rating > 0) meta.append(h("span", { class: "rating", text: "★ " + m.rating.toFixed(1) + "/10" }));
    intro.append(meta);

    if (m.genres.length) {
      intro.append(h("div", { class: "detail__genres" }, m.genres.slice(0, 4).map(function (g) {
        return h("span", { class: "genre", text: g });
      })));
    }

    const w = watchBlock(m.watch, true);
    const watchSection = h("section", { class: "detail__section" },
      h("h3", { text: "Where to watch in the US" }),
      w || h("p", { class: "watch__none watch__none--large", text: "Not on a US streaming service right now. It may still be in theaters or not yet released." })
    );

    const overviewSection = h("section", { class: "detail__section" },
      h("h3", { text: "Overview" }),
      h("p", { class: "detail__overview" + (m.overview ? "" : " detail__overview--empty"), text: m.overview || "No overview is available yet." })
    );

    frag.append(h("div", { class: "detail__content" },
      h("div", { class: "detail__top" }, posterEl(m, "poster--detail", POSTER), intro),
      watchSection,
      overviewSection
    ));
    return frag;
  }

  function showSheet(m, opener) {
    detailBody.textContent = "";
    detailBody.append(detailEl(m));
    if (sheet.hidden) {
      lastFocus = opener || document.activeElement;
      sheet.hidden = false;
      document.documentElement.classList.add("sheet-open");
      setPageInert(true);
    }
    detailPanel.scrollTop = 0;
    try { detailClose.focus({ preventScroll: true }); } catch (e) { detailClose.focus(); }
  }

  function hideSheet() {
    if (sheet.hidden) return;
    sheet.hidden = true;
    document.documentElement.classList.remove("sheet-open");
    setPageInert(false);
    const target = lastFocus;
    lastFocus = null;
    if (target && document.contains(target)) {
      try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function openDetail(m, opener) {
    remember(m);
    showSheet(m, opener);
    history.pushState({ detail: keyOf(m) }, "", hashFor(m));
    sheetFromPush = true;
  }

  function closeDetail() {
    if (sheet.hidden) return;
    if (sheetFromPush) {
      history.back(); // popstate hides the sheet
      return;
    }
    history.replaceState(null, "", location.pathname + location.search);
    hideSheet();
  }

  function openDeepLink(link) {
    lastFocus = null;
    detailBody.textContent = "";
    detailBody.append(h("p", { class: "detail__loading", text: "Loading…" }));
    sheet.hidden = false;
    document.documentElement.classList.add("sheet-open");
    setPageInert(true);
    getTitle(link.mediaType, link.id).then(function (m) {
      history.replaceState({ detail: keyOf(m) }, "", hashFor(m));
      showSheet(m);
    }).catch(function () {
      history.replaceState(null, "", location.pathname + location.search);
      hideSheet();
    });
  }

  function wireSheet() {
    detailClose.addEventListener("click", closeDetail);
    sheet.addEventListener("click", function (e) {
      if (e.target === sheet) closeDetail();
    });
    sheet.addEventListener("keydown", function (e) {
      if (e.key === "Tab") { e.preventDefault(); detailClose.focus(); }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !sheet.hidden) closeDetail();
    });
    window.addEventListener("popstate", function () {
      const state = history.state;
      if (state && state.detail && modelStore.has(state.detail)) {
        showSheet(modelStore.get(state.detail));
        sheetFromPush = true;
        return;
      }
      sheetFromPush = false;
      hideSheet();
    });
  }

  /* ---------- start ---------- */

  function init() {
    buildTabs();
    wireSearch();
    wireSheet();
    showTab(TABS[0]);
    const deep = parseHash();
    if (deep) openDeepLink(deep);
  }

  init();
})();
