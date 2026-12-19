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
  const POOL_SIZE = CFG.poolSize || 40;
  const SEARCH_SIZE = CFG.searchSize || 40;
  const SEARCH_PAGES = CFG.searchPages || 2;
  const TTL = (CFG.cacheMinutes || 360) * 60 * 1000;
  const STORE_PREFIX = "watch.v2:";
  const FILTER_KEY = "watch.v2:filters";
  const SEARCH_PREF_KEY = "watch.v2:search";
  const RECENT_KEY = "watch.v2:recent";
  const RECENT_MAX = 6;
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
      pages: 2,
      params: { with_genres: 99, sort_by: "popularity.desc", include_adult: false, "vote_count.gte": 5 }
    },
    {
      id: "trending",
      label: "Trending",
      heading: "Trending this week",
      note: "Hot right now",
      path: "/trending/all/week",
      mediaType: "all",
      pages: 2,
      params: {}
    },
    {
      id: "movies",
      label: "Popular movies",
      heading: "Popular movies",
      note: "Most watched now",
      path: "/movie/popular",
      mediaType: "movie",
      pages: 2,
      params: { region: REGION }
    },
    {
      id: "tv",
      label: "Popular TV",
      heading: "Popular TV shows",
      note: "Most watched now",
      path: "/tv/popular",
      mediaType: "tv",
      pages: 2,
      params: {}
    },
    {
      id: "new",
      label: "New releases",
      heading: "New releases",
      note: "Now playing in theaters",
      path: "/movie/now_playing",
      mediaType: "movie",
      pages: 2,
      params: { region: REGION }
    }
  ];

  /* Filter choices. */
  const GENRES = [
    "Action", "Action & Adventure", "Adventure", "Animation", "Comedy", "Crime",
    "Documentary", "Drama", "Family", "Fantasy", "History", "Horror", "Kids",
    "Music", "Mystery", "News", "Reality", "Romance", "Science Fiction",
    "Sci-Fi & Fantasy", "Soap", "Talk", "TV Movie", "Thriller", "War",
    "War & Politics", "Western"
  ];

  const DECADES = [
    { value: "2020", label: "2020s" },
    { value: "2010", label: "2010s" },
    { value: "2000", label: "2000s" },
    { value: "1990", label: "1990s" },
    { value: "1980", label: "1980s" },
    { value: "1970", label: "1970s" },
    { value: "1960", label: "1960s" },
    { value: "pre1960", label: "Before 1960" }
  ];

  const RATINGS = [
    { value: 0, label: "Any rating" },
    { value: 5, label: "5.0 or higher" },
    { value: 6, label: "6.0 or higher" },
    { value: 7, label: "7.0 or higher" },
    { value: 8, label: "8.0 or higher" },
    { value: 9, label: "9.0 or higher" }
  ];

  const RUNTIMES = [
    { value: 0, label: "Any length" },
    { value: 45, label: "Up to 45 minutes" },
    { value: 60, label: "Up to 1 hour" },
    { value: 90, label: "Up to 1.5 hours" },
    { value: 120, label: "Up to 2 hours" },
    { value: 150, label: "Up to 2.5 hours" },
    { value: 180, label: "Up to 3 hours" }
  ];

  const SORTS = [
    { value: "popularity", label: "Popularity" },
    { value: "rating", label: "Highest rated" },
    { value: "newest", label: "Newest release" },
    { value: "az", label: "A–Z title" }
  ];

  function defaultFilters() {
    return { services: [], includedOnly: false, genre: "", type: "any", decade: "", minRating: 0, maxRuntime: 0, sort: "popularity" };
  }

  function defaultSearchPrefs() {
    return { type: "all", sort: "popularity" };
  }

  /* ---------- elements ---------- */

  const $ = function (id) { return document.getElementById(id); };
  const topbar = $("topbar");
  const searchForm = $("search-form");
  const searchInput = $("search-input");
  const searchClear = $("search-clear");
  const searchStatus = $("search-status");
  const tabsEl = $("tabs");
  const recentSection = $("recent-section");
  const recentChips = $("recent-chips");
  const recentClear = $("recent-clear");
  const resultsSection = $("results-section");
  const resultsHeading = $("results-heading");
  const clearResults = $("clear-results");
  const resultsList = $("results-list");
  const searchTypeBtns = Array.prototype.slice.call(document.querySelectorAll("[data-search-type]"));
  const searchSort = $("search-sort");
  const searchSummary = $("search-summary");
  const browseSection = $("browse-section");
  const browseHeading = $("browse-heading");
  const browseNote = $("browse-note");
  const browseList = $("browse-list");
  const openFiltersBtn = $("open-filters");
  const filterBadge = $("filter-badge");
  const browseCount = $("browse-count");
  const browseClear = $("browse-clear");
  const filterSheet = $("filter-sheet");
  const filterPanel = $("filter-panel");
  const filterBody = $("filter-body");
  const filtersClose = $("filters-close");
  const filtersClear = $("filters-clear");
  const filtersDone = $("filters-done");
  const fIncluded = $("f-included");
  const filterTypeBtns = Array.prototype.slice.call(document.querySelectorAll("[data-filter-type]"));
  const fGenre = $("f-genre");
  const fDecade = $("f-decade");
  const fSort = $("f-sort");
  const fRating = $("f-rating");
  const fRuntime = $("f-runtime");
  const fServiceSearch = $("f-service-search");
  const fServices = $("f-services");
  const fServiceCount = $("f-service-count");
  const fServicesClear = $("f-services-clear");
  const sheet = $("detail-sheet");
  const detailPanel = $("detail-panel");
  const detailClose = $("detail-close");
  const detailBody = $("detail-body");
  const siteFooter = document.querySelector(".site-footer");
  const skipLink = document.querySelector(".skip");

  /* ---------- local storage (filters, search choices, recent searches) ---------- */

  function readStore(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode or full */ }
  }

  function sanitizeFilters(raw) {
    const f = defaultFilters();
    if (!raw || typeof raw !== "object") return f;
    if (Array.isArray(raw.services)) {
      const seen = new Set();
      raw.services.forEach(function (id) {
        const n = Number(id);
        if (Number.isInteger(n) && n > 0 && !seen.has(n)) { seen.add(n); f.services.push(n); }
      });
    }
    f.includedOnly = raw.includedOnly === true;
    if (GENRES.indexOf(raw.genre) >= 0) f.genre = raw.genre;
    if (raw.type === "movie" || raw.type === "tv" || raw.type === "any") f.type = raw.type;
    if (DECADES.some(function (d) { return d.value === raw.decade; })) f.decade = raw.decade;
    const rating = Number(raw.minRating);
    if (RATINGS.some(function (r) { return r.value === rating; })) f.minRating = rating;
    const runtime = Number(raw.maxRuntime);
    if (RUNTIMES.some(function (r) { return r.value === runtime; })) f.maxRuntime = runtime;
    if (SORTS.some(function (s) { return s.value === raw.sort; })) f.sort = raw.sort;
    return f;
  }

  function loadFilters() { return sanitizeFilters(readStore(FILTER_KEY, null)); }
  function saveFilters() { writeStore(FILTER_KEY, filters); }

  function sanitizeSearchPrefs(raw) {
    const p = defaultSearchPrefs();
    if (!raw || typeof raw !== "object") return p;
    if (raw.type === "all" || raw.type === "movie" || raw.type === "tv") p.type = raw.type;
    if (SORTS.some(function (s) { return s.value === raw.sort; })) p.sort = raw.sort;
    return p;
  }

  function loadSearchPrefs() { return sanitizeSearchPrefs(readStore(SEARCH_PREF_KEY, null)); }
  function saveSearchPrefs() { writeStore(SEARCH_PREF_KEY, searchPrefs); }

  function sanitizeRecent(raw) {
    const out = [];
    const seen = new Set();
    (Array.isArray(raw) ? raw : []).forEach(function (item) {
      if (typeof item !== "string") return;
      const q = item.replace(/\s+/g, " ").trim().slice(0, 80);
      const k = q.toLowerCase();
      if (!q || seen.has(k)) return;
      seen.add(k);
      out.push(q);
    });
    return out.slice(0, RECENT_MAX);
  }

  function loadRecent() { return sanitizeRecent(readStore(RECENT_KEY, [])); }
  function saveRecent() { writeStore(RECENT_KEY, recents); }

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

    let runtime = null;
    if (isTv) {
      const eps = Array.isArray(d.episode_run_time) ? d.episode_run_time : [];
      const ep = eps.find(function (n) { return typeof n === "number" && n > 0; });
      if (ep) runtime = ep;
      else if (d.last_episode_to_air && d.last_episode_to_air.runtime > 0) runtime = d.last_episode_to_air.runtime;
    } else if (d.runtime > 0) {
      runtime = d.runtime;
    }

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
      popularity: Number(d.popularity) || 0,
      runtime: runtime,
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

  /* ---------- US service list (for the service filter) ---------- */

  const providerState = { list: null, loading: false, error: null };
  let providerPromise = null;

  function getProviders() {
    const key = "providers:" + REGION;
    const hit = cacheGet(key);
    if (hit) return Promise.resolve(hit);
    if (providerPromise) return providerPromise;
    providerPromise = Promise.all([
      api("/watch/providers/movie", { watch_region: REGION }),
      api("/watch/providers/tv", { watch_region: REGION })
    ]).then(function (parts) {
      const map = new Map();
      parts.forEach(function (data) {
        (data.results || []).forEach(function (item) {
          const id = Number(item.provider_id);
          const name = String(item.provider_name || "").replace(/\s+/g, " ").trim();
          if (!id || !name) return;
          const priorities = item.display_priorities || {};
          const priority = typeof priorities[REGION] === "number"
            ? priorities[REGION]
            : (typeof item.display_priority === "number" ? item.display_priority : 999);
          const logo = item.logo_path || null;
          const existing = map.get(id);
          if (!existing) {
            map.set(id, { id: id, name: name, logo: logo, priority: priority });
          } else {
            if (priority < existing.priority) existing.priority = priority;
            if (!existing.logo && logo) existing.logo = logo;
          }
        });
      });
      const list = Array.from(map.values()).sort(function (a, b) {
        return a.priority - b.priority || a.name.localeCompare(b.name, "en", { sensitivity: "base" });
      });
      cacheSet(key, list);
      return list;
    }).finally(function () { providerPromise = null; });
    return providerPromise;
  }

  function ensureProviders() {
    if (providerState.list) { renderServiceList(); return; }
    if (providerState.loading) return;
    providerState.loading = true;
    providerState.error = null;
    renderServiceList();
    getProviders().then(function (list) {
      providerState.list = list;
      providerState.loading = false;
      providerState.error = null;
      renderServiceList();
    }).catch(function (err) {
      providerState.loading = false;
      providerState.error = err || new Error("Could not load services.");
      renderServiceList();
    });
  }

  function serviceLogoEl(p) {
    if (p.logo) {
      const im = h("img", {
        class: "svc__logo",
        src: imgUrl(p.logo, LOGO),
        alt: "",
        loading: "lazy",
        decoding: "async",
        width: "28",
        height: "28"
      });
      im.addEventListener("error", function () {
        im.replaceWith(h("span", { class: "svc__logo svc__logo--empty", "aria-hidden": "true", text: initial(p.name) }));
      }, { once: true });
      return im;
    }
    return h("span", { class: "svc__logo svc__logo--empty", "aria-hidden": "true", text: initial(p.name) });
  }

  function renderServiceList() {
    fServices.textContent = "";
    if (providerState.loading && !providerState.list) {
      fServices.append(h("p", { class: "service-empty", text: "Loading services…" }));
      return;
    }
    if (providerState.error && !providerState.list) {
      fServices.append(h("div", { class: "service-empty" },
        h("p", { class: "service-empty__text", text: "Could not load the service list." }),
        h("button", { type: "button", class: "linkbtn linkbtn--small", text: "Try again", onclick: ensureProviders })
      ));
      return;
    }

    const list = providerState.list || [];
    const rawQuery = fServiceSearch.value.trim();
    const q = rawQuery.toLowerCase();
    const shown = q ? list.filter(function (p) { return p.name.toLowerCase().indexOf(q) >= 0; }) : list;
    if (!shown.length) {
      fServices.append(h("p", { class: "service-empty", text: q ? "No services match “" + rawQuery + "”." : "No services found." }));
      return;
    }

    const selected = new Set(filters.services);
    const frag = document.createDocumentFragment();
    shown.forEach(function (p) {
      const cb = h("input", { type: "checkbox", "data-provider": String(p.id), value: String(p.id) });
      cb.checked = selected.has(p.id);
      const label = h("label", { class: "svc" + (cb.checked ? " is-on" : "") },
        cb,
        serviceLogoEl(p),
        h("span", { class: "svc__name", text: p.name })
      );
      cb.addEventListener("change", function () {
        const id = Number(cb.value);
        const idx = filters.services.indexOf(id);
        if (cb.checked && idx < 0) filters.services.push(id);
        else if (!cb.checked && idx >= 0) filters.services.splice(idx, 1);
        label.classList.toggle("is-on", cb.checked);
        onFiltersChanged();
      });
      frag.append(label);
    });
    fServices.append(frag);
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

  function renderEmpty(container, title, text, action) {
    container.textContent = "";
    const state = h("div", { class: "state" },
      h("p", { class: "state__title", text: title }),
      h("p", { class: "state__text", text: text })
    );
    if (action) state.append(h("button", { type: "button", class: "btn", text: action.label, onclick: action.onClick }));
    container.append(state);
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

  /* ---------- filter and sort logic ---------- */

  function sortModels(list, sort) {
    const out = list.slice();
    if (sort === "rating") {
      out.sort(function (a, b) { return b.rating - a.rating || b.votes - a.votes || b.popularity - a.popularity; });
    } else if (sort === "newest") {
      out.sort(function (a, b) {
        if (!a.date && !b.date) return b.popularity - a.popularity;
        if (!a.date) return 1;
        if (!b.date) return -1;
        return b.date.localeCompare(a.date) || b.popularity - a.popularity;
      });
    } else if (sort === "az") {
      out.sort(function (a, b) {
        return a.title.localeCompare(b.title, "en", { sensitivity: "base" }) || b.popularity - a.popularity;
      });
    } else {
      out.sort(function (a, b) { return b.popularity - a.popularity || b.rating - a.rating; });
    }
    return out;
  }

  function inDecade(year, decade) {
    const y = Number(year);
    if (!y) return false;
    if (decade === "pre1960") return y < 1960;
    const start = Number(decade);
    return y >= start && y < start + 10;
  }

  function hasProviderIn(m, ids, includedOnly) {
    const w = m.watch || {};
    const groups = includedOnly ? [w.stream, w.free] : [w.stream, w.free, w.rent, w.buy];
    for (let g = 0; g < groups.length; g++) {
      const list = groups[g] || [];
      for (let i = 0; i < list.length; i++) {
        if (ids.indexOf(list[i].id) >= 0) return true;
      }
    }
    return false;
  }

  function matchesFilters(m, f) {
    if (f.type !== "any" && m.mediaType !== f.type) return false;
    if (f.genre && m.genres.indexOf(f.genre) < 0) return false;
    if (f.decade && !inDecade(m.year, f.decade)) return false;
    if (f.minRating > 0 && !(m.rating >= f.minRating)) return false;
    if (f.maxRuntime > 0 && (!m.runtime || m.runtime > f.maxRuntime)) return false;
    const w = m.watch || {};
    const included = (w.stream && w.stream.length > 0) || (w.free && w.free.length > 0);
    if (f.includedOnly && !included) return false;
    if (f.services.length && !hasProviderIn(m, f.services, f.includedOnly)) return false;
    return true;
  }

  function activeFilterCount(f) {
    let n = 0;
    if (f.services.length) n++;
    if (f.includedOnly) n++;
    if (f.genre) n++;
    if (f.type !== "any") n++;
    if (f.decade) n++;
    if (f.minRating > 0) n++;
    if (f.maxRuntime > 0) n++;
    if (f.sort !== "popularity") n++;
    return n;
  }

  /* ---------- browse tabs ---------- */

  let activeTab = TABS[0];
  let mode = "browse"; // "browse" | "search"
  let listController = null;
  let browseSeq = 0;
  let browsePool = [];
  const tabButtons = new Map();
  let filters = loadFilters();
  let searchPrefs = loadSearchPrefs();
  let recents = loadRecent();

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
    const pageCount = tab.pages || 2;

    const pageData = await Promise.all(Array.from({ length: pageCount }, function (_, i) {
      return api(tab.path, Object.assign({}, tab.params, { page: i + 1 }), signal).catch(function (err) {
        if (i === 0) throw err;
        return null;
      });
    }));
    const allPagesLoaded = pageData.every(Boolean);

    const raw = [];
    const seen = new Set();
    pageData.forEach(function (data) {
      if (!data) return;
      (data.results || []).forEach(function (r) {
        const mt = r.media_type || tab.mediaType;
        if (mt !== "movie" && mt !== "tv") return;
        const k = mt + ":" + r.id;
        if (seen.has(k)) return;
        seen.add(k);
        raw.push({ r: r, mt: mt });
      });
    });
    const picked = raw.slice(0, POOL_SIZE);
    if (!picked.length) throw new Error("No titles came back for this list. Try again in a moment.");

    // Add US watch providers for every title (one detail call per title, run in parallel).
    const models = await Promise.all(picked.map(function (item) {
      return getTitle(item.mt, item.r.id).catch(function () { return null; });
    }));
    const list = models.filter(Boolean);
    if (!list.length) throw new Error("Could not load the titles in this list.");
    if (list.length === models.length && allPagesLoaded) cacheSet(key, list);
    return list;
  }

  function filteredBrowse() {
    return sortModels(browsePool.filter(function (m) { return matchesFilters(m, filters); }), filters.sort);
  }

  function updateBrowseCount(n) {
    if (!browsePool.length) {
      browseCount.textContent = browseList.getAttribute("aria-busy") === "true" ? "Loading…" : "";
      return;
    }
    const active = activeFilterCount(filters) > 0;
    browseCount.textContent = active
      ? n + " of " + browsePool.length
      : browsePool.length + (browsePool.length === 1 ? " title" : " titles");
  }

  function renderBrowse() {
    if (mode !== "browse") return;
    const list = filteredBrowse();
    if (list.length) {
      renderCards(browseList, list);
    } else {
      renderEmpty(browseList, "No titles match", "Try removing a filter, or clear them all to see this list again.", {
        label: "Clear filters",
        onClick: clearAllFilters
      });
    }
    updateBrowseCount(list.length);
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
      browsePool = hit;
      browseList.setAttribute("aria-busy", "false");
      renderBrowse();
      updateFilterUI();
      return;
    }

    browsePool = [];
    browseList.setAttribute("aria-busy", "true");
    renderSkeletons(browseList, 6);
    updateFilterUI();
    updateBrowseCount(0);
    try {
      const list = await loadList(tab, force, key);
      if (seq !== browseSeq) return;
      browsePool = list;
      browseList.setAttribute("aria-busy", "false");
      renderBrowse();
      updateFilterUI();
    } catch (err) {
      if (seq !== browseSeq || (err && err.name === "AbortError")) return;
      browseList.setAttribute("aria-busy", "false");
      renderError(browseList, err, function () { showTab(tab, true); });
      updateFilterUI();
      updateBrowseCount(0);
    }
  }

  /* ---------- filter sheet and controls ---------- */

  function addOptions(select, items) {
    items.forEach(function (item) {
      select.append(h("option", { value: String(item.value), text: item.label }));
    });
  }

  function buildOptions() {
    addOptions(fGenre, [{ value: "", label: "Any genre" }].concat(GENRES.map(function (g) { return { value: g, label: g }; })));
    addOptions(fDecade, [{ value: "", label: "Any decade" }].concat(DECADES));
    addOptions(fSort, SORTS);
    addOptions(fRating, RATINGS);
    addOptions(fRuntime, RUNTIMES);
    addOptions(searchSort, SORTS);
  }

  function syncServiceChecks() {
    const selected = new Set(filters.services);
    Array.prototype.slice.call(fServices.querySelectorAll("input[data-provider]")).forEach(function (cb) {
      const on = selected.has(Number(cb.value));
      cb.checked = on;
      const label = cb.closest(".svc");
      if (label) label.classList.toggle("is-on", on);
    });
  }

  function syncFilterControls() {
    fIncluded.setAttribute("aria-checked", filters.includedOnly ? "true" : "false");
    filterTypeBtns.forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-filter-type") === filters.type ? "true" : "false");
    });
    fGenre.value = filters.genre;
    fDecade.value = filters.decade;
    fSort.value = filters.sort;
    fRating.value = String(filters.minRating);
    fRuntime.value = String(filters.maxRuntime);
    syncServiceChecks();
  }

  function syncSearchControls() {
    searchTypeBtns.forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-search-type") === searchPrefs.type ? "true" : "false");
    });
    searchSort.value = searchPrefs.sort;
  }

  function updateFilterUI() {
    const n = activeFilterCount(filters);
    filterBadge.textContent = String(n);
    filterBadge.hidden = n === 0;
    openFiltersBtn.setAttribute("aria-label", n ? "Filters, " + n + " active" : "Filters");
    browseClear.hidden = n === 0;
    filtersClear.disabled = n === 0;

    fServiceCount.textContent = filters.services.length ? filters.services.length + " selected" : "";
    fServicesClear.hidden = filters.services.length === 0;

    if (browsePool.length) {
      const count = browsePool.filter(function (m) { return matchesFilters(m, filters); }).length;
      filtersDone.textContent = "Show " + count + (count === 1 ? " title" : " titles");
    } else {
      filtersDone.textContent = "Show titles";
    }
  }

  function onFiltersChanged() {
    saveFilters();
    updateFilterUI();
    if (mode === "browse" && browsePool.length) renderBrowse();
  }

  function clearAllFilters() {
    filters = defaultFilters();
    saveFilters();
    syncFilterControls();
    onFiltersChanged();
  }

  function clearServices() {
    filters.services = [];
    saveFilters();
    syncServiceChecks();
    onFiltersChanged();
  }

  function trapTab(container, e) {
    if (e.key !== "Tab") return;
    const items = Array.prototype.slice.call(container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(function (el) {
      return !el.disabled && el.getClientRects().length > 0;
    });
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !container.contains(active)) { e.preventDefault(); last.focus(); }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  let lastFilterFocus = null;

  function openFilters() {
    if (mode !== "browse" || !filterSheet.hidden) return;
    lastFilterFocus = document.activeElement;
    filterSheet.hidden = false;
    openFiltersBtn.setAttribute("aria-expanded", "true");
    syncSheetState();
    filterBody.scrollTop = 0;
    ensureProviders();
    try { filtersClose.focus({ preventScroll: true }); } catch (e) { filtersClose.focus(); }
  }

  function closeFilters() {
    if (filterSheet.hidden) return;
    filterSheet.hidden = true;
    openFiltersBtn.setAttribute("aria-expanded", "false");
    syncSheetState();
    const target = lastFilterFocus;
    lastFilterFocus = null;
    if (target && document.contains(target)) {
      try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function wireFilters() {
    openFiltersBtn.setAttribute("aria-expanded", "false");
    openFiltersBtn.addEventListener("click", openFilters);
    filtersClose.addEventListener("click", closeFilters);
    filtersDone.addEventListener("click", closeFilters);
    filterSheet.addEventListener("click", function (e) {
      if (e.target === filterSheet) closeFilters();
    });
    filterSheet.addEventListener("keydown", function (e) { trapTab(filterPanel, e); });
    filtersClear.addEventListener("click", clearAllFilters);
    browseClear.addEventListener("click", clearAllFilters);

    fIncluded.addEventListener("click", function () {
      filters.includedOnly = !filters.includedOnly;
      syncFilterControls();
      onFiltersChanged();
    });
    filterTypeBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        filters.type = btn.getAttribute("data-filter-type");
        syncFilterControls();
        onFiltersChanged();
      });
    });
    fGenre.addEventListener("change", function () { filters.genre = fGenre.value; onFiltersChanged(); });
    fDecade.addEventListener("change", function () { filters.decade = fDecade.value; onFiltersChanged(); });
    fSort.addEventListener("change", function () { filters.sort = fSort.value; onFiltersChanged(); });
    fRating.addEventListener("change", function () { filters.minRating = Number(fRating.value) || 0; onFiltersChanged(); });
    fRuntime.addEventListener("change", function () { filters.maxRuntime = Number(fRuntime.value) || 0; onFiltersChanged(); });
    fServiceSearch.addEventListener("input", renderServiceList);
    fServicesClear.addEventListener("click", clearServices);
  }

  /* ---------- search ---------- */

  let searchController = null;
  let searchSeq = 0;
  let searchTimer = 0;
  let searchQuery = "";
  let searchResults = [];

  async function loadSearch(query, signal) {
    const key = searchKey(query);
    const hit = cacheGet(key);
    if (hit) return hit;

    const raw = [];
    const seen = new Set();
    let incomplete = false;
    for (let page = 1; page <= SEARCH_PAGES; page++) {
      let data;
      try {
        data = await api("/search/multi", { query: query, include_adult: false, page: page }, signal);
      } catch (err) {
        if (page === 1) throw err;
        incomplete = true;
        break;
      }
      (data.results || []).forEach(function (r) {
        if (r.media_type !== "movie" && r.media_type !== "tv") return;
        const k = r.media_type + ":" + r.id;
        if (seen.has(k)) return;
        seen.add(k);
        raw.push({ r: r, mt: r.media_type });
      });
      if (page >= (data.total_pages || 1)) break;
      if (raw.length >= SEARCH_SIZE) break;
    }

    const picked = raw.slice(0, SEARCH_SIZE);
    if (!picked.length) { cacheSet(key, []); return []; }

    const models = await Promise.all(picked.map(function (item) {
      return getTitle(item.mt, item.r.id).catch(function () { return null; });
    }));
    const list = models.filter(Boolean);
    if (list.length === models.length && !incomplete) cacheSet(key, list);
    return list;
  }

  function renderSearchResults() {
    const type = searchPrefs.type;
    const filtered = searchResults.filter(function (m) { return type === "all" || m.mediaType === type; });
    const list = sortModels(filtered, searchPrefs.sort);
    const total = searchResults.length;

    if (list.length) {
      renderCards(resultsList, list);
    } else if (total === 0) {
      renderEmpty(resultsList, "No matches", "No movies or TV shows matched “" + searchQuery + "”. Check the spelling or try a shorter title.");
    } else {
      const label = type === "tv" ? "TV shows" : "movies";
      renderEmpty(resultsList, "No " + label + " in these results", "None of the matches for “" + searchQuery + "” are " + label + ". Try “All” to see every match.", {
        label: "Show all types",
        onClick: function () {
          searchPrefs.type = "all";
          saveSearchPrefs();
          syncSearchControls();
          renderSearchResults();
        }
      });
    }

    searchSummary.textContent = total === 0
      ? ""
      : (list.length === total ? total + (total === 1 ? " title" : " titles") : list.length + " of " + total + " titles");
    searchStatus.textContent = list.length + (list.length === 1 ? " result" : " results") + " for “" + searchQuery + "”.";
  }

  function enterSearch(query) {
    const clean = String(query || "").replace(/\s+/g, " ").trim();
    if (!clean) return;
    mode = "search";
    window.clearTimeout(searchTimer);
    if (searchController) searchController.abort();
    searchController = new AbortController();
    const seq = ++searchSeq;
    if (listController) { listController.abort(); listController = null; }

    tabsEl.hidden = true;
    browseSection.hidden = true;
    recentSection.hidden = true;
    resultsSection.hidden = false;
    searchQuery = clean;
    searchResults = [];
    resultsHeading.textContent = "Results for “" + clean + "”";
    syncSearchControls();

    const key = searchKey(clean);
    const hit = cacheGet(key);
    if (hit) {
      searchResults = hit;
      resultsList.setAttribute("aria-busy", "false");
      renderSearchResults();
      return;
    }

    resultsList.setAttribute("aria-busy", "true");
    renderSkeletons(resultsList, 4);
    searchSummary.textContent = "Searching…";
    searchStatus.textContent = "Searching for " + clean + "…";

    loadSearch(clean, searchController.signal).then(function (list) {
      if (seq !== searchSeq) return;
      searchResults = list;
      resultsList.setAttribute("aria-busy", "false");
      renderSearchResults();
    }).catch(function (err) {
      if (seq !== searchSeq || (err && err.name === "AbortError")) return;
      resultsList.setAttribute("aria-busy", "false");
      searchSummary.textContent = "";
      renderError(resultsList, err, function () { enterSearch(clean); });
      searchStatus.textContent = "The search failed.";
    });
  }

  function exitSearch() {
    window.clearTimeout(searchTimer);
    searchSeq++;
    if (searchController) { searchController.abort(); searchController = null; }
    if (mode === "search" && searchQuery && searchResults.length) addRecent(searchQuery);
    mode = "browse";
    searchQuery = "";
    searchResults = [];
    searchInput.value = "";
    searchClear.hidden = true;
    resultsSection.hidden = true;
    tabsEl.hidden = false;
    browseSection.hidden = false;
    searchStatus.textContent = "";
    renderRecent();
    if (browsePool.length) renderBrowse();
    updateFilterUI();
  }

  function addRecent(query) {
    const clean = String(query || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!clean) return;
    recents = [clean].concat(recents.filter(function (r) { return r.toLowerCase() !== clean.toLowerCase(); })).slice(0, RECENT_MAX);
    saveRecent();
    renderRecent();
  }

  function renderRecent() {
    const show = mode === "browse" && recents.length > 0;
    recentSection.hidden = !show;
    recentChips.textContent = "";
    if (!show) return;
    recents.forEach(function (q) {
      const btn = h("button", { type: "button", class: "chip", "aria-label": "Search again for " + q, text: q });
      btn.addEventListener("click", function () {
        searchInput.value = q;
        searchClear.hidden = false;
        addRecent(q);
        enterSearch(q);
        searchInput.blur();
      });
      recentChips.append(btn);
    });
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
      const q = searchInput.value.replace(/\s+/g, " ").trim();
      if (!q) return;
      searchInput.blur();
      window.clearTimeout(searchTimer);
      addRecent(q);
      if (mode === "search" && searchQuery === q && resultsList.getAttribute("aria-busy") === "true") return;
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

    recentClear.addEventListener("click", function () {
      recents = [];
      saveRecent();
      renderRecent();
    });
  }

  function wireSearchControls() {
    searchTypeBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        searchPrefs.type = btn.getAttribute("data-search-type");
        saveSearchPrefs();
        syncSearchControls();
        if (mode === "search" && searchResults.length) renderSearchResults();
      });
    });
    searchSort.addEventListener("change", function () {
      searchPrefs.sort = searchSort.value;
      saveSearchPrefs();
      if (mode === "search" && searchResults.length) renderSearchResults();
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

  function syncSheetState() {
    const anyOpen = !sheet.hidden || !filterSheet.hidden;
    document.documentElement.classList.toggle("sheet-open", anyOpen);
    setPageInert(anyOpen);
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
      syncSheetState();
    }
    detailPanel.scrollTop = 0;
    try { detailClose.focus({ preventScroll: true }); } catch (e) { detailClose.focus(); }
  }

  function hideSheet() {
    if (sheet.hidden) return;
    sheet.hidden = true;
    syncSheetState();
    const target = lastFocus;
    lastFocus = null;
    if (target && document.contains(target)) {
      try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function openDetail(m, opener) {
    if (mode === "search" && searchQuery) addRecent(searchQuery);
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
    syncSheetState();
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
      if (e.key !== "Escape") return;
      if (!sheet.hidden) closeDetail();
      else if (!filterSheet.hidden) closeFilters();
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
    buildOptions();
    buildTabs();
    syncFilterControls();
    syncSearchControls();
    wireFilters();
    wireSearch();
    wireSearchControls();
    wireSheet();
    renderRecent();
    updateFilterUI();
    showTab(TABS[0]);
    window.setTimeout(ensureProviders, 700);
    const deep = parseHash();
    if (deep) openDeepLink(deep);
  }

  init();
})();
