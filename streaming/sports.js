/* What to Watch — sports schedule.
   Uses ESPN's public scoreboard API (no key needed) to list upcoming games
   and where to watch them. Times are shown in Eastern time. */

"use strict";

(function () {
  const CFG = window.TMDB_CONFIG || {};
  const TTL = Math.max(1, Number(CFG.sportsCacheMinutes) || 5) * 60 * 1000;
  const WINDOW_DAYS = Math.max(1, Math.min(14, Number(CFG.sportsDays) || 7));
  const NEXT_TEAM_DAYS = 322;
  const PAGE_SIZE = 30;
  const PARALLEL = 8;
  const REQUEST_TIMEOUT = 15000;
  const STORE = "watch.sports.v1:";
  const SPORT_KEY = "watch.sports.v1:sport";
  const SITE = "https://site.api.espn.com/apis/site/v2/sports/";
  const CORE = "https://sports.core.api.espn.com/v2/sports/";
  const TZ = "America/New_York";

  /* Leagues we follow. "sport" is the value used by the sport filter. */
  const LEAGUES = [
    { id: "nfl", path: "football/nfl", sport: "nfl", label: "NFL" },
    { id: "cfb", path: "football/college-football", sport: "cfb", label: "College football", short: "CFB", groups: "80" },
    { id: "nba", path: "basketball/nba", sport: "nba", label: "NBA" },
    { id: "mlb", path: "baseball/mlb", sport: "mlb", label: "MLB" },
    { id: "nhl", path: "hockey/nhl", sport: "nhl", label: "NHL" },
    { id: "mls", path: "soccer/usa.1", sport: "soccer", label: "MLS" },
    { id: "epl", path: "soccer/eng.1", sport: "soccer", label: "Premier League", short: "EPL" },
    { id: "ucl", path: "soccer/uefa.champions", sport: "soccer", label: "Champions League", short: "UCL" }
  ];
  const LEAGUE_BY_ID = {};
  LEAGUES.forEach(function (lg) { LEAGUE_BY_ID[lg.id] = lg; });

  const SPORTS = [
    { id: "all", label: "All sports" },
    { id: "nfl", label: "NFL" },
    { id: "cfb", label: "College football" },
    { id: "nba", label: "NBA" },
    { id: "mlb", label: "MLB" },
    { id: "nhl", label: "NHL" },
    { id: "soccer", label: "Soccer" }
  ];

  /* Local teams pinned first. Matched by ESPN team ID and by exact name. */
  const TEAMS = [
    { key: "panthers", name: "Carolina Panthers", league: "nfl", teamId: "29", match: ["Carolina Panthers"] },
    { key: "clemson", name: "Clemson Tigers", league: "cfb", teamId: "228", match: ["Clemson Tigers"] },
    { key: "gamecocks", name: "South Carolina Gamecocks", league: "cfb", teamId: "2579", match: ["South Carolina Gamecocks"] },
    { key: "hornets", name: "Charlotte Hornets", league: "nba", teamId: "30", match: ["Charlotte Hornets"] },
    { key: "braves", name: "Atlanta Braves", league: "mlb", teamId: "15", match: ["Atlanta Braves"] },
    { key: "hurricanes", name: "Carolina Hurricanes", league: "nhl", teamId: "7", match: ["Carolina Hurricanes"] },
    { key: "atlutd", name: "Atlanta United", league: "mls", teamId: "18418", match: ["Atlanta United FC", "Atlanta United"] }
  ];
  const TEAM_BY_KEY = {};
  TEAMS.forEach(function (t) { TEAM_BY_KEY[t.key] = t; });

  /* ---------- broadcast names: streaming services vs TV channels ---------- */

  const CHANNEL_NAMES = {
    "usa net": "USA Network",
    "cbs sports net": "CBS Sports Network",
    "cbssn": "CBS Sports Network",
    "accn": "ACC Network",
    "secn": "SEC Network",
    "btn": "Big Ten Network",
    "nfl net": "NFL Network",
    "nfl network": "NFL Network",
    "nhl net": "NHL Network",
    "nhl network": "NHL Network",
    "mlb net": "MLB Network",
    "mlb network": "MLB Network",
    "espn plus": "ESPN+",
    "amazon prime video": "Prime Video",
    "prime video": "Prime Video",
    "apple tv+": "Apple TV",
    "apple tv app": "Apple TV",
    "apple tv": "Apple TV",
    "hbo max": "Max",
    "paramount plus": "Paramount+",
    "disney plus": "Disney+",
    "fubo tv": "Fubo",
    "mlbtv": "MLB.TV",
    "mlb tv": "MLB.TV",
    "nhl center ice": "NHL Center Ice"
  };

  const STREAM_EXACT = {
    "espn+": 1,
    "prime video": 1,
    "apple tv": 1,
    "peacock": 1,
    "paramount+": 1,
    "max": 1,
    "netflix": 1,
    "hulu": 1,
    "disney+": 1,
    "nba league pass": 1,
    "nfl sunday ticket": 1,
    "sunday ticket": 1,
    "mlb.tv": 1,
    "mlb tv": 1,
    "nhl center ice": 1,
    "mls season pass": 1,
    "youtube tv": 1,
    "fubo": 1,
    "fubotv": 1,
    "sling tv": 1,
    "directv stream": 1,
    "victory+": 1,
    "espn select": 1,
    "nfl+": 1,
    "watch espn": 1,
    "flosports": 1,
    "flo sports": 1,
    "flohockey": 1,
    "flofootball": 1,
    "big ten+": 1,
    "big ten plus": 1
  };

  function cleanChannel(raw) {
    const name = String(raw || "").replace(/\s+/g, " ").trim();
    if (!name) return "";
    return CHANNEL_NAMES[name.toLowerCase()] || name;
  }

  function isStreaming(name) {
    const n = name.toLowerCase();
    if (STREAM_EXACT[n]) return true;
    if (/^espn\+/.test(n)) return true;
    if (/ app$/.test(n)) return true;
    if (/league pass|season pass|sunday ticket|center ice/.test(n)) return true;
    return false;
  }

  /* ---------- small helpers ---------- */

  const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ, timeZoneName: "short" });
  const dayLongFmt = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: TZ });
  const shortDayFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: TZ });
  const yearDayFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: TZ });

  function etYmd(date) {
    const parts = dayFmt.formatToParts(date);
    let y = "", m = "", d = "";
    parts.forEach(function (p) {
      if (p.type === "year") y = p.value;
      else if (p.type === "month") m = p.value;
      else if (p.type === "day") d = p.value;
    });
    return y + "-" + m + "-" + d;
  }

  function ymdCompact(date) { return etYmd(date).replace(/-/g, ""); }

  function anchorFor(key) { return new Date(key + "T12:00:00Z"); }

  function nextKey(key) {
    const d = anchorFor(key);
    return etYmd(new Date(d.getTime() + 86400000));
  }

  function upcomingDays() {
    const today = etYmd(new Date());
    const base = anchorFor(today);
    const out = [];
    for (let i = 0; i < WINDOW_DAYS; i++) {
      const key = etYmd(new Date(base.getTime() + i * 86400000));
      out.push({ key: key, ymd: key.replace(/-/g, "") });
    }
    return out;
  }

  function dayHeading(key) {
    const today = etYmd(new Date());
    if (key === today) return "Today · " + dayLongFmt.format(anchorFor(key));
    if (key === nextKey(today)) return "Tomorrow · " + dayLongFmt.format(anchorFor(key));
    return dayLongFmt.format(anchorFor(key));
  }

  function whenLabel(g) {
    const d = new Date(g.ts);
    const sameYear = etYmd(d).slice(0, 4) === etYmd(new Date()).slice(0, 4);
    const day = sameYear ? shortDayFmt.format(d) : yearDayFmt.format(d);
    if (g.timeValid === false) return day + " · Time TBD";
    return day + " · " + timeFmt.format(d);
  }

  function byTime(a, b) { return a.ts - b.ts || a.league.localeCompare(b.league); }

  /* ---------- cache (memory + sessionStorage, short TTL) ---------- */

  const mem = new Map();

  function cacheRead(key) {
    const now = Date.now();
    const hit = mem.get(key);
    if (hit) {
      if (now - hit.t < TTL) return hit.v;
      mem.delete(key);
    }
    try {
      const raw = sessionStorage.getItem(STORE + key);
      if (raw) {
        const entry = JSON.parse(raw);
        if (entry && now - entry.t < TTL) {
          mem.set(key, entry);
          return entry.v;
        }
        sessionStorage.removeItem(STORE + key);
      }
    } catch (e) { /* storage can be off or full */ }
    return null;
  }

  function cacheWrite(key, value) {
    const entry = { t: Date.now(), v: value };
    mem.set(key, entry);
    try { sessionStorage.setItem(STORE + key, JSON.stringify(entry)); } catch (e) { /* memory cache still works */ }
  }

  /* ---------- ESPN requests ---------- */

  function fetchJson(url) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? window.setTimeout(function () { ctrl.abort(); }, REQUEST_TIMEOUT) : 0;
    return fetch(url, {
      signal: ctrl ? ctrl.signal : undefined,
      headers: { Accept: "application/json" }
    }).then(function (res) {
      if (!res.ok) throw new Error("ESPN answered with status " + res.status + ".");
      return res.json();
    }).finally(function () {
      if (timer) window.clearTimeout(timer);
    });
  }

  function runPool(jobs, limit, worker) {
    return new Promise(function (resolve) {
      let next = 0;
      let active = 0;
      let done = 0;
      if (!jobs.length) { resolve(); return; }
      function fill() {
        while (active < limit && next < jobs.length) {
          const job = jobs[next++];
          active++;
          Promise.resolve().then(function () { return worker(job); }).catch(function () { /* counted by worker */ }).then(function () {
            active--;
            done++;
            if (done === jobs.length) resolve();
            else fill();
          });
        }
      }
      fill();
    });
  }

  /* ---------- normalising ESPN data ---------- */

  function teamFromCompetitor(c) {
    const t = c.team || {};
    return {
      id: String(t.id || c.id || ""),
      name: t.displayName || [t.location, t.name].filter(Boolean).join(" ") || "TBD",
      short: t.shortDisplayName || t.name || t.displayName || "TBD",
      abbr: t.abbreviation || "",
      logo: t.logo || ""
    };
  }

  function splitWatch(names) {
    const watch = { streaming: [], tv: [] };
    names.forEach(function (name) {
      if (isStreaming(name)) watch.streaming.push(name);
      else watch.tv.push(name);
    });
    return watch;
  }

  function normalizeEvent(ev, lg) {
    const comp = (ev.competitions || [])[0];
    if (!comp) return null;
    const iso = comp.date || ev.date || "";
    const ts = Date.parse(iso);
    if (!isFinite(ts)) return null;

    let home = null;
    let away = null;
    (comp.competitors || []).forEach(function (c) {
      if (c.homeAway === "home") home = teamFromCompetitor(c);
      else if (c.homeAway === "away") away = teamFromCompetitor(c);
    });
    if (!home || !away) return null;

    const names = [];
    (comp.broadcasts || []).forEach(function (b) {
      (b.names || []).forEach(function (raw) {
        const name = cleanChannel(raw);
        if (name && names.indexOf(name) < 0) names.push(name);
      });
    });

    return {
      id: lg.id + ":" + ev.id,
      eventId: String(ev.id || ""),
      league: lg.id,
      sport: lg.sport,
      badge: lg.short || lg.label,
      leagueLabel: lg.label,
      iso: iso,
      ts: ts,
      timeValid: comp.timeValid !== false,
      home: home,
      away: away,
      watch: splitWatch(names),
      local: [],
      nextOnly: false
    };
  }

  async function fetchDay(lg, day, force) {
    const key = "day:" + lg.id + ":" + day.ymd;
    if (!force) {
      const hit = cacheRead(key);
      if (hit) return hit;
    }
    const url = SITE + lg.path + "/scoreboard?dates=" + day.ymd + (lg.groups ? "&groups=" + lg.groups : "");
    const data = await fetchJson(url);
    const now = Date.now();
    const list = [];
    (data.events || []).forEach(function (ev) {
      const g = normalizeEvent(ev, lg);
      if (!g) return;
      if (ev.status && ev.status.type && ev.status.type.state && ev.status.type.state !== "pre") return;
      if (g.ts < now - 5 * 60000) return;
      list.push(g);
    });
    cacheWrite(key, list);
    return list;
  }

  /* ---------- local teams ---------- */

  function sideMatchesTeam(side, team) {
    if (!side) return false;
    if (team.teamId && side.id === team.teamId) return true;
    const n = (side.name || "").toLowerCase();
    return team.match.some(function (m) { return n === m.toLowerCase(); });
  }

  function localTeamsFor(g) {
    const out = [];
    TEAMS.forEach(function (t) {
      if (t.league !== g.league) return;
      if (sideMatchesTeam(g.away, t) || sideMatchesTeam(g.home, t)) out.push(t.key);
    });
    return out;
  }

  /* Next game for a local team whose next game is past the visible window.
     The team events list is read in short date windows and the earliest game
     is picked, because ESPN does not sort wide date ranges reliably. */
  async function fetchNextGame(team, force) {
    const key = "next:" + team.key;
    if (!force) {
      const hit = cacheRead(key);
      if (hit) return hit;
    }
    const lg = LEAGUE_BY_ID[team.league];
    if (!lg) return null;
    const parts = lg.path.split("/");
    const base = anchorFor(etYmd(new Date())).getTime();
    const STEP = 14;
    const now = Date.now();
    let found = null;
    for (let offset = 0; offset < NEXT_TEAM_DAYS && !found; offset += STEP) {
      const s = ymdCompact(new Date(base + offset * 86400000));
      const e = ymdCompact(new Date(base + (offset + STEP - 1) * 86400000));
      const listUrl = CORE + parts[0] + "/leagues/" + parts[1] + "/teams/" + team.teamId + "/events?dates=" + s + "-" + e + "&limit=40";
      let list;
      try { list = await fetchJson(listUrl); } catch (err) { break; }
      const items = (list && list.items) || [];
      if (!items.length) continue;
      const refs = items.map(function (it) {
        return String(it.$ref || "").replace(/^http:/, "https:");
      }).filter(Boolean).slice(0, 16);
      const evs = [];
      await Promise.all(refs.map(async function (ref) {
        try {
          const item = await fetchJson(ref);
          const itemTs = Date.parse(item.date || "");
          if (!isFinite(itemTs) || itemTs < now - 6 * 3600000) return;
          evs.push({ ev: item, ts: itemTs });
        } catch (err) { /* skip this game */ }
      }));
      if (evs.length) {
        evs.sort(function (a, b) { return a.ts - b.ts; });
        found = evs[0];
      }
    }
    if (!found) { cacheWrite(key, null); return null; }
    const ev = found.ev;
    const iso = ev.date || "";
    const ts = found.ts;

    let game = null;
    try {
      const ymd = ymdCompact(new Date(iso));
      const board = await fetchJson(SITE + lg.path + "/scoreboard?dates=" + ymd + (lg.groups ? "&groups=" + lg.groups : ""));
      (board.events || []).forEach(function (e) {
        if (game) return;
        const comp = (e.competitions || [])[0];
        if (!comp) return;
        const has = (comp.competitors || []).some(function (c) {
          return String((c.team && c.team.id) || c.id || "") === team.teamId;
        });
        if (!has) return;
        const g = normalizeEvent(e, lg);
        if (g) { g.nextOnly = true; game = g; }
      });
    } catch (e) { game = null; }

    if (!game) {
      const comp = (ev.competitions || [])[0] || {};
      let home = null;
      let away = null;
      (comp.competitors || []).forEach(function (c) {
        const side = { id: String(c.id || ""), name: "TBD", short: "TBD", abbr: "", logo: "" };
        if (c.homeAway === "home") home = side;
        else if (c.homeAway === "away") away = side;
      });
      if (!home || !away) return null;
      const names = String(ev.name || "").split(" at ");
      if (names.length === 2) {
        away.name = away.short = names[0];
        home.name = home.short = names[1];
      }
      game = {
        id: lg.id + ":" + ev.id,
        eventId: String(ev.id || ""),
        league: lg.id,
        sport: lg.sport,
        badge: lg.short || lg.label,
        leagueLabel: lg.label,
        iso: iso,
        ts: ts,
        timeValid: true,
        home: home,
        away: away,
        watch: { streaming: [], tv: [] },
        local: [],
        nextOnly: true
      };
    }
    cacheWrite(key, game);
    return game;
  }

  /* ---------- state ---------- */

  const state = {
    games: null,
    nextGames: [],
    loadedAt: 0,
    loading: false,
    error: null,
    partial: false,
    page: 1,
    sport: loadSportPref(),
    seq: 0
  };

  function loadSportPref() {
    try {
      const v = localStorage.getItem(SPORT_KEY);
      if (v && SPORTS.some(function (s) { return s.id === v; })) return v;
    } catch (e) { /* ignore */ }
    return "all";
  }

  function saveSportPref() {
    try { localStorage.setItem(SPORT_KEY, state.sport); } catch (e) { /* ignore */ }
  }

  /* ---------- DOM ---------- */

  const h = window.h;
  let sportsSection = null;
  let sportsContent = null;
  let sportsChips = null;
  let sportsSub = null;
  let sportsCount = null;
  let sportsRefresh = null;
  let sportsStatus = null;

  function announce(text) {
    if (sportsStatus) sportsStatus.textContent = text;
  }

  /* ---------- loading ---------- */

  async function loadSports(force) {
    if (!sportsSection) return;
    if (state.loading) return;
    if (!force && state.games && Date.now() - state.loadedAt < TTL) {
      render();
      return;
    }
    const seq = ++state.seq;
    state.loading = true;
    state.error = null;
    state.partial = false;
    state.page = 1;
    render();

    const days = upcomingDays();
    const jobs = [];
    LEAGUES.forEach(function (lg) {
      days.forEach(function (day) { jobs.push({ lg: lg, day: day }); });
    });

    const collected = [];
    let failed = 0;
    await runPool(jobs, PARALLEL, async function (job) {
      try {
        const list = await fetchDay(job.lg, job.day, force);
        if (seq !== state.seq) return;
        list.forEach(function (g) { collected.push(g); });
      } catch (err) {
        failed++;
      }
    });
    if (seq !== state.seq) return;

    const seen = new Set();
    const games = [];
    collected.forEach(function (g) {
      if (seen.has(g.id)) return;
      seen.add(g.id);
      g.local = localTeamsFor(g);
      games.push(g);
    });
    games.sort(byTime);

    // Local teams with no game in the window: show their next listed game.
    const covered = new Set();
    games.forEach(function (g) {
      g.local.forEach(function (k) { covered.add(k); });
    });
    const nextGames = [];
    await Promise.all(TEAMS.filter(function (t) { return !covered.has(t.key); }).map(async function (t) {
      try {
        const g = await fetchNextGame(t, force);
        if (g && seq === state.seq) {
          g.local = [t.key];
          g.nextOnly = true;
          nextGames.push(g);
        }
      } catch (e) { /* no listed next game */ }
    }));
    if (seq !== state.seq) return;

    state.games = games;
    state.nextGames = nextGames.sort(byTime);
    state.loading = false;
    state.loadedAt = Date.now();
    state.partial = failed > 0 && (games.length > 0 || nextGames.length > 0);
    state.error = (games.length === 0 && nextGames.length === 0)
      ? new Error("ESPN did not return any games. Check your connection and try again.")
      : null;
    render();
  }

  /* ---------- rendering ---------- */

  function renderChips() {
    if (!sportsChips) return;
    sportsChips.textContent = "";
    SPORTS.forEach(function (s) {
      const on = state.sport === s.id;
      const btn = h("button", {
        type: "button",
        class: "chip sportchip",
        "aria-pressed": on ? "true" : "false",
        text: s.label
      });
      btn.addEventListener("click", function () {
        if (state.sport === s.id) return;
        state.sport = s.id;
        state.page = 1;
        saveSportPref();
        renderChips();
        render();
      });
      sportsChips.append(btn);
    });
  }

  function teamInitialEl(side) {
    const ch = String(side.abbr || side.name || "?").trim().charAt(0).toUpperCase() || "?";
    return h("span", { class: "game__logo game__logo--empty", "aria-hidden": "true", text: ch });
  }

  function teamLogoEl(side) {
    if (side.logo) {
      const im = h("img", {
        class: "game__logo",
        src: side.logo,
        alt: "",
        width: "26",
        height: "26",
        loading: "lazy",
        decoding: "async"
      });
      im.addEventListener("error", function () { im.replaceWith(teamInitialEl(side)); }, { once: true });
      return im;
    }
    return teamInitialEl(side);
  }

  function watchEl(g) {
    const wrap = h("div", { class: "game__watch" });
    const streaming = (g.watch && g.watch.streaming) || [];
    const tv = (g.watch && g.watch.tv) || [];
    if (streaming.length) {
      wrap.append(h("div", { class: "game__watchrow" },
        h("span", { class: "game__wlabel game__wlabel--stream", text: "Streaming" }),
        h("span", { class: "game__wlist" }, streaming.map(function (name) {
          return h("span", { class: "wp wp--stream", text: name });
        }))
      ));
    }
    if (tv.length) {
      wrap.append(h("div", { class: "game__watchrow" },
        h("span", { class: "game__wlabel", text: "TV" }),
        h("span", { class: "game__wlist" }, tv.map(function (name) {
          return h("span", { class: "wp", text: name });
        }))
      ));
    }
    if (!streaming.length && !tv.length) {
      wrap.append(h("p", { class: "game__wempty", text: "Watch options not listed yet" }));
    }
    return wrap;
  }

  function gameEl(g) {
    const localKeys = g.local || [];
    const localTeam = localKeys.length ? TEAM_BY_KEY[localKeys[0]] : null;
    const card = h("article", {
      class: "game" + (localTeam ? " game--local" : ""),
      "aria-label": g.away.name + " at " + g.home.name + ", " + whenLabel(g)
    });

    const top = h("div", { class: "game__top" },
      h("span", { class: "game__league", text: g.badge })
    );
    if (localTeam) top.append(h("span", { class: "game__tag", text: "Your team" }));
    top.append(h("span", { class: "game__when", text: whenLabel(g) }));
    card.append(top);

    const teams = h("div", { class: "game__teams" });
    [g.away, g.home].forEach(function (side, idx) {
      const isLocal = localKeys.some(function (k) {
        const t = TEAM_BY_KEY[k];
        return t ? sideMatchesTeam(side, t) : false;
      });
      teams.append(h("div", { class: "game__team" + (isLocal ? " game__team--local" : "") },
        h("span", { class: "game__vs", "aria-hidden": "true", text: idx === 1 ? "vs" : "" }),
        teamLogoEl(side),
        h("span", { class: "game__teamname", text: side.name })
      ));
    });
    card.append(teams);
    card.append(watchEl(g));
    return card;
  }

  function paintSkeleton() {
    for (let i = 0; i < 4; i++) {
      sportsContent.append(h("div", { class: "game game--skeleton", "aria-hidden": "true" },
        h("span", { class: "sk sk--game-top" }),
        h("span", { class: "sk sk--game-team" }),
        h("span", { class: "sk sk--game-team" }),
        h("span", { class: "sk sk--game-watch" })
      ));
    }
  }

  function setSport(id) {
    state.sport = id;
    state.page = 1;
    saveSportPref();
    renderChips();
    render();
  }

  function render() {
    if (!sportsSection || sportsSection.hidden) return;
    if (sportsRefresh) sportsRefresh.disabled = state.loading;

    const loaded = state.games || [];
    const visible = loaded.concat(state.nextGames).filter(function (g) {
      return state.sport === "all" || g.sport === state.sport;
    });
    visible.sort(byTime);
    const localGames = visible.filter(function (g) { return g.local && g.local.length > 0; });
    const otherGames = visible.filter(function (g) { return !(g.local && g.local.length > 0); });
    const total = localGames.length + otherGames.length;

    if (sportsSub) sportsSub.textContent = "Next " + WINDOW_DAYS + " days · Eastern time";
    if (sportsCount) {
      if (state.loading && !state.games) {
        sportsCount.textContent = "Loading games…";
      } else if (state.error && !loaded.length) {
        sportsCount.textContent = "";
      } else {
        const bits = [total.toLocaleString("en-US") + (total === 1 ? " game" : " games")];
        if (state.loading) bits.push("Updating…");
        else if (state.loadedAt) bits.push("Updated " + timeFmt.format(new Date(state.loadedAt)));
        if (state.partial) bits.push("Some leagues did not load");
        sportsCount.textContent = bits.join(" · ");
      }
    }

    sportsContent.textContent = "";

    if (state.loading && !state.games) {
      paintSkeleton();
      announce("Loading upcoming games.");
      return;
    }

    if (state.error && !loaded.length) {
      sportsContent.append(h("div", { class: "state", role: "alert" },
        h("p", { class: "state__title", text: "Could not load the sports schedule" }),
        h("p", { class: "state__text", text: state.error.message || "Check your connection and try again." }),
        h("button", { type: "button", class: "btn", text: "Try again", onclick: function () { loadSports(true); } })
      ));
      announce("Could not load the sports schedule.");
      return;
    }

    if (!total) {
      const sportDef = SPORTS.filter(function (s) { return s.id === state.sport; })[0];
      const box = h("div", { class: "state" });
      if (state.sport !== "all" && sportDef) {
        box.append(
          h("p", { class: "state__title", text: "No " + sportDef.label + " games in the next " + WINDOW_DAYS + " days" }),
          h("p", { class: "state__text", text: "Try another sport, or show every sport." }),
          h("button", { type: "button", class: "btn", text: "Show all sports", onclick: function () { setSport("all"); } })
        );
      } else {
        box.append(
          h("p", { class: "state__title", text: "No upcoming games found" }),
          h("p", { class: "state__text", text: "ESPN did not list any games in the next " + WINDOW_DAYS + " days. Try Refresh in a moment." }),
          h("button", { type: "button", class: "btn", text: "Refresh", onclick: function () { loadSports(true); } })
        );
      }
      sportsContent.append(box);
      announce("No upcoming games.");
      return;
    }

    const frag = document.createDocumentFragment();

    /* Your teams */
    const yourSec = h("section", { class: "sports-sec", "aria-labelledby": "sports-your-heading" });
    yourSec.append(h("div", { class: "sectionhead sports-sec__head" },
      h("h3", { class: "sports-sec__title", id: "sports-your-heading", text: "Your teams" }),
      h("span", { class: "sectionhead__note", text: "Pinned local teams" })
    ));
    if (localGames.length) {
      const list = h("div", { class: "sports-list" });
      localGames.forEach(function (g) { list.append(gameEl(g)); });
      yourSec.append(list);
    } else {
      yourSec.append(h("p", { class: "sports-empty", text: "No games for your teams in the next " + WINDOW_DAYS + " days." }));
    }
    frag.append(yourSec);

    /* Other games, grouped by day in Eastern time */
    if (otherGames.length) {
      const shown = Math.min(otherGames.length, state.page * PAGE_SIZE);
      const otherSec = h("section", { class: "sports-sec", "aria-labelledby": "sports-other-heading" });
      otherSec.append(h("div", { class: "sectionhead sports-sec__head" },
        h("h3", { class: "sports-sec__title", id: "sports-other-heading", text: "Other games" }),
        h("span", { class: "sectionhead__note", text: otherGames.length.toLocaleString("en-US") + (otherGames.length === 1 ? " game" : " games") })
      ));
      const list = h("div", { class: "sports-list" });
      let lastDay = "";
      for (let i = 0; i < shown; i++) {
        const g = otherGames[i];
        const dk = etYmd(new Date(g.ts));
        if (dk !== lastDay) {
          lastDay = dk;
          list.append(h("h4", { class: "sports-day", text: dayHeading(dk) }));
        }
        list.append(gameEl(g));
      }
      otherSec.append(list);
      if (shown < otherGames.length) {
        const left = otherGames.length - shown;
        otherSec.append(h("div", { class: "loadmore" },
          h("button", {
            type: "button",
            class: "btn loadmore__btn",
            text: "Show more games (" + left.toLocaleString("en-US") + " left)",
            onclick: function () { state.page++; render(); }
          }),
          h("p", { class: "loadmore__note", text: "Showing " + shown.toLocaleString("en-US") + " of " + otherGames.length.toLocaleString("en-US") + " games" })
        ));
      }
      frag.append(otherSec);
    }

    sportsContent.append(frag);
    announce(total + (total === 1 ? " upcoming game. " : " upcoming games. ") + localGames.length + " for your teams.");
  }

  /* ---------- show and hide the sports view ---------- */

  function show(force) {
    if (!sportsSection) return;
    sportsSection.hidden = false;
    renderChips();
    loadSports(!!force);
  }

  function hide() {
    if (sportsSection) sportsSection.hidden = true;
  }

  /* ---------- attach to the page ---------- */

  function buildSection() {
    const section = h("section", { id: "sports-section", "aria-labelledby": "sports-heading", hidden: true },
      h("div", { class: "sports-head" },
        h("div", null,
          h("h2", { class: "sports-title", id: "sports-heading", text: "Upcoming games" }),
          h("p", { class: "sports-sub", id: "sports-sub", text: "Next " + WINDOW_DAYS + " days · Eastern time" })
        ),
        h("button", { class: "sports-refresh", id: "sports-refresh", type: "button", text: "Refresh" })
      ),
      h("div", { class: "sportchips", id: "sport-chips", role: "group", "aria-label": "Filter by sport" }),
      h("p", { class: "sports-count", id: "sports-count" }),
      h("p", { class: "sr-only", id: "sports-status", role: "status", "aria-live": "polite" }),
      h("div", { id: "sports-content" })
    );
    const browse = document.getElementById("browse-section");
    if (!browse || !browse.parentNode) return null;
    browse.parentNode.insertBefore(section, browse.nextSibling);
    return section;
  }

  function wrapTabSwitching() {
    const browse = document.getElementById("browse-section");
    if (!browse || typeof window.showTab !== "function") return;

    // The Sports tab goes right after "All titles".
    const tab = { id: "sports", label: "Sports", heading: "Upcoming games", note: "Next " + WINDOW_DAYS + " days", sports: true };
    TABS.splice(1, 0, tab);
    tabsEl.textContent = "";
    buildTabs();
    updateTabs();

    const baseShowTab = window.showTab;
    window.showTab = async function (which, force) {
      if (which && which.sports) {
        window.clearTimeout(catalogTimer);
        catalogTimer = 0;
        hidePick();
        mode = "browse";
        activeTab = which;
        updateTabs();
        if (listController) { listController.abort(); listController = null; }
        if (catalogAbort) { catalogAbort.abort(); catalogAbort = null; }
        catalogSeq++;
        catalogLoading = false;
        catalogLoadingMore = false;
        catalogMoreError = null;
        browse.hidden = true;
        show(force);
        return;
      }
      hide();
      browse.hidden = false;
      return baseShowTab(which, force);
    };

    const baseEnterSearch = window.enterSearch;
    if (typeof baseEnterSearch === "function") {
      window.enterSearch = function (query) {
        hide();
        return baseEnterSearch(query);
      };
    }

    const baseExitSearch = window.exitSearch;
    if (typeof baseExitSearch === "function") {
      window.exitSearch = function () {
        const onSports = !!(activeTab && activeTab.sports);
        const out = baseExitSearch();
        if (onSports) {
          browse.hidden = true;
          show(false);
        }
        return out;
      };
    }
  }

  function boot() {
    const section = buildSection();
    if (!section) return;
    sportsSection = section;
    sportsContent = document.getElementById("sports-content");
    sportsChips = document.getElementById("sport-chips");
    sportsSub = document.getElementById("sports-sub");
    sportsCount = document.getElementById("sports-count");
    sportsRefresh = document.getElementById("sports-refresh");
    sportsStatus = document.getElementById("sports-status");
    sportsRefresh.addEventListener("click", function () {
      if (!state.loading) loadSports(true);
    });
    wrapTabSwitching();
  }

  boot();
})();
