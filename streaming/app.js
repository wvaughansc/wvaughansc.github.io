/* What to Watch — a small streaming finder powered by the TMDB API.
   No build step. config.js holds the settings; this file does the rest. */

"use strict";

  /* ---------- settings ---------- */

  const CFG = window.TMDB_CONFIG || {};
  const API = CFG.apiBase || "https://api.themoviedb.org/3";
  const IMG = CFG.imageBase || "https://image.tmdb.org/t/p";
  const REGION = CFG.region || "US";
  const LANG = CFG.language || "en-US";
  const POOL_SIZE = CFG.poolSize || 40;
  const WATCH_PARALLEL = Math.max(1, Math.min(10, Number(CFG.catalogParallel) || 6));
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

  /* Browse tabs. "All titles" queries TMDB's full catalog. The other tabs load a smaller list. */
  const TABS = [
    {
      id: "all",
      label: "All titles",
      heading: "All titles",
      note: "Full TMDB catalog",
      catalog: true
    },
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

  /* Filter choices. Genres map to the TMDB movie and TV genre IDs. */
  const GENRE_DEFS = [
    { value: "action", label: "Action & Adventure", movieId: "28|12", tvId: 10759, movieNames: ["Action", "Adventure"], tvNames: ["Action & Adventure"], old: ["Action", "Adventure"] },
    { value: "animation", label: "Animation", movieId: 16, tvId: 16, movieNames: ["Animation"], tvNames: ["Animation"] },
    { value: "comedy", label: "Comedy", movieId: 35, tvId: 35, movieNames: ["Comedy"], tvNames: ["Comedy"] },
    { value: "crime", label: "Crime", movieId: 80, tvId: 80, movieNames: ["Crime"], tvNames: ["Crime"] },
    { value: "documentary", label: "Documentary", movieId: 99, tvId: 99, movieNames: ["Documentary"], tvNames: ["Documentary"] },
    { value: "drama", label: "Drama", movieId: 18, tvId: 18, movieNames: ["Drama"], tvNames: ["Drama"] },
    { value: "family", label: "Family", movieId: 10751, tvId: 10751, movieNames: ["Family"], tvNames: ["Family"] },
    { value: "history", label: "History", movieId: 36, tvId: null, movieNames: ["History"], tvNames: [] },
    { value: "horror", label: "Horror", movieId: 27, tvId: null, movieNames: ["Horror"], tvNames: [] },
    { value: "kids", label: "Kids", movieId: null, tvId: 10762, movieNames: [], tvNames: ["Kids"] },
    { value: "music", label: "Music", movieId: 10402, tvId: null, movieNames: ["Music"], tvNames: [] },
    { value: "mystery", label: "Mystery", movieId: 9648, tvId: 9648, movieNames: ["Mystery"], tvNames: ["Mystery"] },
    { value: "news", label: "News", movieId: null, tvId: 10763, movieNames: [], tvNames: ["News"] },
    { value: "reality", label: "Reality", movieId: null, tvId: 10764, movieNames: [], tvNames: ["Reality"] },
    { value: "scifi", label: "Sci-Fi & Fantasy", movieId: "878|14", tvId: 10765, movieNames: ["Science Fiction", "Fantasy"], tvNames: ["Sci-Fi & Fantasy"], old: ["Science Fiction", "Fantasy"] },
    { value: "soap", label: "Soap", movieId: null, tvId: 10766, movieNames: [], tvNames: ["Soap"] },
    { value: "talk", label: "Talk", movieId: null, tvId: 10767, movieNames: [], tvNames: ["Talk"] },
    { value: "thriller", label: "Thriller", movieId: 53, tvId: null, movieNames: ["Thriller"], tvNames: [] },
    { value: "tvmovie", label: "TV Movie", movieId: 10770, tvId: null, movieNames: ["TV Movie"], tvNames: [] },
    { value: "war", label: "War & Politics", movieId: 10752, tvId: 10768, movieNames: ["War"], tvNames: ["War & Politics"], old: ["War"] },
    { value: "western", label: "Western", movieId: 37, tvId: 37, movieNames: ["Western"], tvNames: ["Western"] }
  ];

  const GENRE_BY_VALUE = {};
  const GENRE_ALIASES = {};
  GENRE_DEFS.forEach(function (g) {
    GENRE_BY_VALUE[g.value] = g;
    GENRE_ALIASES[g.value.toLowerCase()] = g.value;
    GENRE_ALIASES[g.label.toLowerCase()] = g.value;
    (g.old || []).forEach(function (name) { GENRE_ALIASES[String(name).toLowerCase()] = g.value; });
  });

  function normalizeGenre(raw) {
    if (typeof raw !== "string") return "";
    return GENRE_ALIASES[raw.trim().toLowerCase()] || "";
  }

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

  const VOTES = [
    { value: 0, label: "Any votes" },
    { value: 50, label: "50 or more" },
    { value: 100, label: "100 or more" },
    { value: 250, label: "250 or more" },
    { value: 500, label: "500 or more" },
    { value: 1000, label: "1,000 or more" },
    { value: 2500, label: "2,500 or more" }
  ];

  const SORTS = [
    { value: "popularity", label: "Popularity" },
    { value: "rating", label: "Highest rated" },
    { value: "newest", label: "Newest release" },
    { value: "az", label: "A–Z title" }
  ];

  function defaultFilters() {
    return { services: [], includedOnly: false, genre: "", type: "any", decade: "", minRating: 0, maxRuntime: 0, minVotes: 0, sort: "popularity" };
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
  const pickBtn = $("pick-btn");
  const pickPanel = $("pick-panel");
  const pickBody = $("pick-body");
  const pickClose = $("pick-close");
  const pickReroll = $("pick-reroll");
  const pickDetails = $("pick-details");
  const pickLive = $("pick-live");
  const browseMore = $("browse-more");
  const loadMoreBtn = $("load-more");
  const loadMoreNote = $("load-more-note");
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
  const fVotes = $("f-votes");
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
    f.genre = normalizeGenre(raw.genre);
    if (raw.type === "movie" || raw.type === "tv" || raw.type === "any") f.type = raw.type;
    if (DECADES.some(function (d) { return d.value === raw.decade; })) f.decade = raw.decade;
    const rating = Number(raw.minRating);
    if (RATINGS.some(function (r) { return r.value === rating; })) f.minRating = rating;
    const runtime = Number(raw.maxRuntime);
    if (RUNTIMES.some(function (r) { return r.value === runtime; })) f.maxRuntime = runtime;
    const votes = Number(raw.minVotes);
    if (VOTES.some(function (v) { return v.value === votes; })) f.minVotes = votes;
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

  function normalizeWatch(us) {
    const u = us || {};
    return {
      stream: pickProviders(u.flatrate),
      free: pickProviders([].concat(u.free || [], u.ads || [])),
      rent: pickProviders(u.rent),
      buy: pickProviders(u.buy)
    };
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
      watch: normalizeWatch(us),
      watchLoaded: true,
      watchError: false
    };
  }

  /* TMDB genre names for discover results, which return genre IDs only. */
  const MOVIE_GENRE_NAMES = {
    28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime",
    99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History",
    27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance",
    878: "Science Fiction", 10770: "TV Movie", 53: "Thriller", 10752: "War", 37: "Western"
  };
  const TV_GENRE_NAMES = {
    10759: "Action & Adventure", 16: "Animation", 35: "Comedy", 80: "Crime",
    99: "Documentary", 18: "Drama", 10751: "Family", 10762: "Kids", 9648: "Mystery",
    10763: "News", 10764: "Reality", 10765: "Sci-Fi & Fantasy", 10766: "Soap",
    10767: "Talk", 10768: "War & Politics", 37: "Western"
  };

  function normalizeDiscover(r, mediaType) {
    const isTv = mediaType === "tv";
    const title = (isTv ? r.name : r.title) || r.original_name || r.original_title || "Untitled";
    const date = (isTv ? r.first_air_date : r.release_date) || "";
    const names = isTv ? TV_GENRE_NAMES : MOVIE_GENRE_NAMES;
    const genres = [];
    (Array.isArray(r.genre_ids) ? r.genre_ids : []).forEach(function (id) {
      const name = names[id];
      if (name && genres.indexOf(name) < 0) genres.push(name);
    });
    return {
      id: r.id,
      mediaType: mediaType,
      title: title,
      date: date,
      year: date ? String(date).slice(0, 4) : "",
      poster: r.poster_path || null,
      backdrop: r.backdrop_path || null,
      overview: (r.overview || "").trim(),
      rating: typeof r.vote_average === "number" ? Math.round(r.vote_average * 10) / 10 : 0,
      votes: r.vote_count || 0,
      popularity: Number(r.popularity) || 0,
      runtime: null,
      seasons: null,
      episodes: null,
      genres: genres,
      watch: null,
      watchLoaded: false,
      watchError: false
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

  /* ---------- US watch options for catalog cards (cached + queued) ---------- */

  const inflightWatch = new Map();
  const watchQueue = [];
  let watchActive = 0;

  function watchKey(mediaType, id) { return "wp:" + REGION + ":" + mediaType + ":" + id; }

  function applyWatch(m, watch) {
    m.watch = watch;
    m.watchLoaded = true;
    m.watchError = false;
  }

  function ensureWatch(m) {
    if (!m || m.watchLoaded !== false) return Promise.resolve(m);
    const key = watchKey(m.mediaType, m.id);
    const hit = cacheGet(key);
    if (hit) { applyWatch(m, hit); return Promise.resolve(m); }
    let p = inflightWatch.get(key);
    if (!p) {
      p = api("/" + m.mediaType + "/" + m.id + "/watch/providers", null).then(function (data) {
        const us = data && data.results ? data.results[REGION] : null;
        const watch = normalizeWatch(us);
        cacheSet(key, watch);
        return watch;
      }).finally(function () { inflightWatch.delete(key); });
      inflightWatch.set(key, p);
    }
    return p.then(function (watch) {
      applyWatch(m, watch);
      return m;
    }, function (err) {
      m.watchError = true;
      throw err;
    });
  }

  function enqueueWatch(m, cb) {
    if (!m || m.watchLoaded !== false) { cb(null, m); return; }
    if (m.watchError) { cb(m.watchError, m); return; }
    watchQueue.push({ m: m, cb: cb });
    pumpWatchQueue();
  }

  function pumpWatchQueue() {
    while (watchActive < WATCH_PARALLEL && watchQueue.length) {
      const job = watchQueue.shift();
      watchActive++;
      ensureWatch(job.m).then(function (m) {
        job.cb(null, m);
      }, function (err) {
        job.cb(err || new Error("Could not check where to watch."), job.m);
      }).finally(function () {
        watchActive--;
        pumpWatchQueue();
      });
    }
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
    if (m.watchError) {
      body.append(h("span", { class: "watch__none", text: "Could not check where to watch right now." }));
    } else if (m.watchLoaded === false) {
      const slot = h("span", { class: "watch--pending", text: "Checking where to watch…" });
      body.append(slot);
      enqueueWatch(m, function (err, model) {
        if (!slot.isConnected) return;
        if (err) {
          slot.replaceWith(h("span", { class: "watch__none", text: "Could not check where to watch right now." }));
          return;
        }
        const w = watchBlock(model.watch, false);
        slot.replaceWith(w || h("span", { class: "watch__none", text: "Not on a US service right now" }));
      });
    } else {
      const w = watchBlock(m.watch, false);
      if (w) body.append(w);
      else body.append(h("span", { class: "watch__none", text: "Not on a US service right now" }));
    }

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

  function genreIdFor(mediaType, value) {
    const def = GENRE_BY_VALUE[value];
    if (!def) return null;
    const id = mediaType === "tv" ? def.tvId : def.movieId;
    return id === null || id === undefined ? null : id;
  }

  function genreAllowedForType(value, type) {
    const def = GENRE_BY_VALUE[value];
    if (!def) return false;
    if (type === "any") return true;
    return genreIdFor(type, value) !== null;
  }

  function genreMatches(m, value) {
    const def = GENRE_BY_VALUE[value];
    if (!def) return true;
    const names = (m.mediaType === "tv" ? def.tvNames : def.movieNames) || [];
    for (let i = 0; i < names.length; i++) {
      if (m.genres.indexOf(names[i]) >= 0) return true;
    }
    return false;
  }

  function effectiveMinVotes(f) {
    if (f.minVotes > 0) return f.minVotes;
    return f.sort === "rating" ? 50 : 0;
  }

  function mediaTypesFor(f) {
    const types = f.type === "movie" ? ["movie"] : (f.type === "tv" ? ["tv"] : ["movie", "tv"]);
    if (!f.genre) return types;
    return types.filter(function (mt) { return genreIdFor(mt, f.genre) !== null; });
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function dateISO(y, m, d) { return y + "-" + pad2(m) + "-" + pad2(d); }
  function todayISO() {
    const d = new Date();
    return dateISO(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  function decadeRange(decade) {
    if (decade === "pre1960") return { gte: null, lte: "1959-12-31" };
    const start = Number(decade);
    const nowYear = new Date().getFullYear();
    const endYear = start + 9;
    return { gte: dateISO(start, 1, 1), lte: endYear >= nowYear ? todayISO() : dateISO(endYear, 12, 31) };
  }

  const SERVER_SORTS = {
    popularity: { movie: "popularity.desc", tv: "popularity.desc" },
    rating: { movie: "vote_average.desc", tv: "vote_average.desc" },
    newest: { movie: "primary_release_date.desc", tv: "first_air_date.desc" },
    az: { movie: "title.asc", tv: "name.asc" }
  };

  function discoverParams(mediaType, f) {
    const isTv = mediaType === "tv";
    const p = {
      watch_region: REGION,
      sort_by: (SERVER_SORTS[f.sort] || SERVER_SORTS.popularity)[mediaType]
    };
    if (!isTv) p.include_adult = false;
    if (f.genre) {
      const genreId = genreIdFor(mediaType, f.genre);
      if (genreId === null) return null;
      p.with_genres = String(genreId);
    }
    if (f.services.length) {
      p.with_watch_providers = f.services.slice().sort(function (a, b) { return a - b; }).join("|");
    }
    if (f.includedOnly) p.with_watch_monetization_types = "flatrate|free|ads";
    if (f.minRating > 0) p["vote_average.gte"] = f.minRating;
    const minVotes = effectiveMinVotes(f);
    if (minVotes > 0) p["vote_count.gte"] = minVotes;
    if (f.maxRuntime > 0) p["with_runtime.lte"] = f.maxRuntime;

    const dateGte = isTv ? "first_air_date.gte" : "primary_release_date.gte";
    const dateLte = isTv ? "first_air_date.lte" : "primary_release_date.lte";
    if (f.decade) {
      const range = decadeRange(f.decade);
      if (range.gte) p[dateGte] = range.gte;
      if (range.lte) p[dateLte] = range.lte;
    } else if (f.sort === "newest") {
      p[dateLte] = todayISO();
    }
    return p;
  }

  function stableParams(params) {
    return Object.keys(params).sort().map(function (k) {
      return encodeURIComponent(k) + "=" + encodeURIComponent(String(params[k]));
    }).join("&");
  }

  function catalogKey(f) {
    return stableParams({
      services: f.services.slice().sort(function (a, b) { return a - b; }).join(","),
      includedOnly: f.includedOnly ? "1" : "0",
      genre: f.genre,
      type: f.type,
      decade: f.decade,
      minRating: String(f.minRating),
      maxRuntime: String(f.maxRuntime),
      minVotes: String(f.minVotes),
      sort: f.sort
    });
  }

  function cloneFilters(f) {
    return {
      services: f.services.slice(),
      includedOnly: f.includedOnly,
      genre: f.genre,
      type: f.type,
      decade: f.decade,
      minRating: f.minRating,
      maxRuntime: f.maxRuntime,
      minVotes: f.minVotes,
      sort: f.sort
    };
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
    if (f.genre && !genreMatches(m, f.genre)) return false;
    if (f.decade && !inDecade(m.year, f.decade)) return false;
    if (f.minRating > 0 && !(m.rating >= f.minRating)) return false;
    if (f.maxRuntime > 0 && (!m.runtime || m.runtime > f.maxRuntime)) return false;
    const minVotes = effectiveMinVotes(f);
    if (minVotes > 0 && !(m.votes >= minVotes)) return false;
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
    if (f.minVotes > 0) n++;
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

  /* Full-catalog state for the All titles tab. */
  let catalogAbort = null;
  let catalogSeq = 0;
  let catalogState = null; // { key, filters, types, items, pages, totalPages, totalResults }
  let catalogLoading = false;
  let catalogLoadingMore = false;
  let catalogError = null;
  let catalogMoreError = null;
  let catalogTimer = 0;

  /* Pick for me state. */
  let pickModel = null;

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

