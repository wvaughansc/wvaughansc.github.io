"use strict";

  /* ---------- full catalog (TMDB discover) ---------- */

  function catalogFresh() {
    return !!(catalogState && catalogState.key === catalogKey(filters) && !catalogLoading && !catalogError);
  }

  function catalogHasMore(state) {
    if (!state || !state.types) return false;
    if (state.items.length >= state.totalResults) return false;
    return state.types.some(function (mt) { return (state.pages[mt] || 0) < (state.totalPages[mt] || 0); });
  }

  function fetchDiscoverPage(mediaType, page, f, signal) {
    const params = discoverParams(mediaType, f);
    if (!params) return Promise.resolve({ mediaType: mediaType, items: [], totalResults: 0, totalPages: 0 });
    const key = "disc:" + REGION + ":" + mediaType + ":" + page + ":" + stableParams(params);
    const hit = cacheGet(key);
    if (hit) {
      hit.items.forEach(remember);
      return Promise.resolve(hit);
    }
    return api("/discover/" + mediaType, Object.assign({}, params, { page: page }), signal).then(function (data) {
      const items = (data.results || []).map(function (r) { return normalizeDiscover(r, mediaType); });
      const out = {
        mediaType: mediaType,
        items: items,
        totalResults: Number(data.total_results) || 0,
        totalPages: Number(data.total_pages) || 0
      };
      cacheSet(key, out);
      items.forEach(remember);
      return out;
    });
  }

  async function loadCatalog(force) {
    window.clearTimeout(catalogTimer);
    catalogTimer = 0;
    if (mode !== "browse" || !activeTab.catalog) return;
    const key = catalogKey(filters);
    if (!force && catalogState && catalogState.key === key && !catalogError) {
      renderBrowse();
      updateFilterUI();
      return;
    }
    if (catalogAbort) catalogAbort.abort();
    catalogAbort = new AbortController();
    const signal = catalogAbort.signal;
    const seq = ++catalogSeq;
    const queryFilters = cloneFilters(filters);
    const types = mediaTypesFor(queryFilters);

    catalogState = null;
    catalogLoading = true;
    catalogLoadingMore = false;
    catalogError = null;
    catalogMoreError = null;
    browseList.setAttribute("aria-busy", "true");
    renderSkeletons(browseList, 6);
    updateBrowseCount(0);
    updateLoadMore();
    updatePickButton();
    updateFilterUI();

    if (!types.length) {
      if (seq !== catalogSeq) return;
      catalogLoading = false;
      catalogState = { key: key, filters: queryFilters, types: [], items: [], pages: {}, totalPages: {}, totalResults: 0 };
      browseList.setAttribute("aria-busy", "false");
      renderBrowse();
      updateFilterUI();
      return;
    }

    try {
      const results = await Promise.all(types.map(function (mt) {
        return fetchDiscoverPage(mt, 1, queryFilters, signal);
      }));
      if (seq !== catalogSeq) return;
      const pages = {};
      const totalPages = {};
      const items = [];
      const seen = new Set();
      let totalResults = 0;
      results.forEach(function (res) {
        pages[res.mediaType] = 1;
        totalPages[res.mediaType] = res.totalPages;
        totalResults += res.totalResults;
        res.items.forEach(function (m) {
          const k = keyOf(m);
          if (seen.has(k)) return;
          seen.add(k);
          items.push(m);
        });
      });
      catalogState = {
        key: key,
        filters: queryFilters,
        types: types,
        items: items,
        pages: pages,
        totalPages: totalPages,
        totalResults: totalResults
      };
      catalogLoading = false;
      catalogError = null;
      browseList.setAttribute("aria-busy", "false");
      renderBrowse();
      updateFilterUI();
    } catch (err) {
      if (seq !== catalogSeq || (err && err.name === "AbortError")) return;
      catalogLoading = false;
      catalogState = null;
      catalogError = err || new Error("Could not load titles right now.");
      browseList.setAttribute("aria-busy", "false");
      renderError(browseList, catalogError, function () { loadCatalog(true); });
      updateBrowseCount(0);
      updateLoadMore();
      updatePickButton();
      updateFilterUI();
    }
  }

  function scheduleCatalogLoad() {
    window.clearTimeout(catalogTimer);
    catalogTimer = window.setTimeout(function () {
      catalogTimer = 0;
      loadCatalog(false);
    }, 250);
  }

  async function loadMoreCatalog() {
    if (mode !== "browse" || !activeTab.catalog || catalogLoading || catalogLoadingMore) return;
    const state = catalogState;
    if (!catalogFresh() || !catalogHasMore(state)) return;
    const seq = catalogSeq;
    const nextPages = [];
    state.types.forEach(function (mt) {
      const next = (state.pages[mt] || 0) + 1;
      if (next <= (state.totalPages[mt] || 0)) nextPages.push({ mt: mt, page: next });
    });
    if (!nextPages.length) { updateLoadMore(); return; }

    catalogLoadingMore = true;
    catalogMoreError = null;
    updateLoadMore();
    try {
      const results = await Promise.all(nextPages.map(function (item) {
        return fetchDiscoverPage(item.mt, item.page, state.filters, null);
      }));
      if (catalogState !== state || catalogSeq !== seq) return;
      const seen = new Set(state.items.map(keyOf));
      results.forEach(function (res, i) {
        state.pages[nextPages[i].mt] = nextPages[i].page;
        state.totalPages[nextPages[i].mt] = res.totalPages;
        res.items.forEach(function (m) {
          const k = keyOf(m);
          if (seen.has(k)) return;
          seen.add(k);
          state.items.push(m);
        });
      });
      catalogLoadingMore = false;
      browseList.setAttribute("aria-busy", "false");
      renderBrowse();
    } catch (err) {
      if (catalogState !== state || catalogSeq !== seq) return;
      catalogLoadingMore = false;
      catalogMoreError = err || new Error("Could not load more titles.");
      updateLoadMore();
    }
  }

  function filteredBrowse() {
    return sortModels(browsePool.filter(function (m) { return matchesFilters(m, filters); }), filters.sort);
  }

  function currentBrowseList() {
    if (mode !== "browse") return [];
    if (activeTab.catalog) return catalogFresh() ? sortModels(catalogState.items, catalogState.filters.sort) : [];
    return filteredBrowse();
  }

  function updateBrowseCount(n) {
    if (activeTab.catalog) {
      if (catalogLoading) { browseCount.textContent = "Loading…"; return; }
      if (catalogError || !catalogState) { browseCount.textContent = ""; return; }
      const total = catalogState.totalResults;
      browseCount.textContent = total.toLocaleString("en-US") + (total === 1 ? " title" : " titles");
      return;
    }
    if (!browsePool.length) {
      browseCount.textContent = browseList.getAttribute("aria-busy") === "true" ? "Loading…" : "";
      return;
    }
    const active = activeFilterCount(filters) > 0;
    browseCount.textContent = active
      ? n + " of " + browsePool.length
      : browsePool.length + (browsePool.length === 1 ? " title" : " titles");
  }

  function updateLoadMore() {
    if (mode !== "browse" || !activeTab.catalog || catalogLoading || catalogError || !catalogState || !catalogFresh()) {
      browseMore.hidden = true;
      return;
    }
    if (!catalogHasMore(catalogState)) {
      browseMore.hidden = true;
      return;
    }
    browseMore.hidden = false;
    loadMoreBtn.disabled = catalogLoadingMore;
    loadMoreBtn.textContent = catalogLoadingMore ? "Loading more…" : (catalogMoreError ? "Try loading more again" : "Load more titles");
    const shown = catalogState.items.length;
    const total = catalogState.totalResults;
    loadMoreNote.textContent = catalogMoreError
      ? "Could not load more titles. Check your connection and try again."
      : "Showing " + shown.toLocaleString("en-US") + " of " + total.toLocaleString("en-US");
  }

  function updatePickButton() {
    pickBtn.disabled = currentBrowseList().length === 0;
  }

  function renderBrowse() {
    if (mode !== "browse") return;
    if (activeTab.catalog) {
      if (catalogError) {
        renderError(browseList, catalogError, function () { loadCatalog(true); });
        updateBrowseCount(0);
        updateLoadMore();
        updatePickButton();
        return;
      }
      if (!catalogFresh()) {
        if (!catalogLoading) loadCatalog(false);
        return;
      }
      const list = currentBrowseList();
      if (list.length) {
        renderCards(browseList, list);
      } else {
        renderEmpty(browseList, "No titles match", "Try removing a filter, or clear them all to see more titles.", {
          label: "Clear filters",
          onClick: clearAllFilters
        });
      }
      updateBrowseCount(list.length);
      updateLoadMore();
      updatePickButton();
      return;
    }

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
    updatePickButton();
  }

  async function showTab(tab, force) {
    window.clearTimeout(catalogTimer);
    catalogTimer = 0;
    hidePick();
    mode = "browse";
    activeTab = tab;
    updateTabs();
    browseHeading.textContent = tab.heading;
    browseNote.textContent = tab.note;

    if (tab.catalog) {
      if (listController) { listController.abort(); listController = null; }
      browsePool = [];
      browseSeq++;
      await loadCatalog(force);
      return;
    }

    // Leaving the catalog: stop any catalog request. A finished result stays cached for when the tab returns.
    if (catalogAbort) { catalogAbort.abort(); catalogAbort = null; }
    catalogSeq++;
    catalogLoading = false;
    catalogLoadingMore = false;
    catalogMoreError = null;
    updateLoadMore();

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
    updatePickButton();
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
      updatePickButton();
    }
  }

  /* ---------- filter sheet and controls ---------- */

  function addOptions(select, items) {
    items.forEach(function (item) {
      select.append(h("option", { value: String(item.value), text: item.label }));
    });
  }

  function buildOptions() {
    addOptions(fGenre, [{ value: "", label: "Any genre" }].concat(GENRE_DEFS.map(function (g) { return { value: g.value, label: g.label }; })));
    addOptions(fDecade, [{ value: "", label: "Any decade" }].concat(DECADES));
    addOptions(fSort, SORTS);
    addOptions(fRating, RATINGS);
    addOptions(fRuntime, RUNTIMES);
    addOptions(fVotes, VOTES);
    addOptions(searchSort, SORTS);
  }

  function refreshGenreOptions() {
    Array.prototype.slice.call(fGenre.options).forEach(function (opt) {
      if (!opt.value) return;
      opt.disabled = !genreAllowedForType(opt.value, filters.type);
    });
    if (filters.genre && !genreAllowedForType(filters.genre, filters.type)) filters.genre = "";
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
    refreshGenreOptions();
    fGenre.value = filters.genre;
    fDecade.value = filters.decade;
    fSort.value = filters.sort;
    fRating.value = String(filters.minRating);
    fRuntime.value = String(filters.maxRuntime);
    fVotes.value = String(filters.minVotes);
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

    if (activeTab.catalog) {
      if (catalogFresh()) {
        const total = catalogState.totalResults;
        filtersDone.textContent = "Show " + total.toLocaleString("en-US") + (total === 1 ? " title" : " titles");
      } else {
        filtersDone.textContent = "Show titles";
      }
    } else if (browsePool.length) {
      const count = browsePool.filter(function (m) { return matchesFilters(m, filters); }).length;
      filtersDone.textContent = "Show " + count + (count === 1 ? " title" : " titles");
    } else {
      filtersDone.textContent = "Show titles";
    }
  }

  function onFiltersChanged() {
    saveFilters();
    updateFilterUI();
    if (mode !== "browse") return;
    hidePick();
    if (activeTab.catalog) {
      scheduleCatalogLoad();
    } else if (browsePool.length) {
      renderBrowse();
    } else {
      updatePickButton();
    }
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
    loadMoreBtn.addEventListener("click", loadMoreCatalog);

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
    fVotes.addEventListener("change", function () { filters.minVotes = Number(fVotes.value) || 0; onFiltersChanged(); });
    fServiceSearch.addEventListener("input", renderServiceList);
    fServicesClear.addEventListener("click", clearServices);
  }

  /* ---------- pick for me ---------- */

  function hidePick() {
    if (pickPanel.hidden) return;
    pickPanel.hidden = true;
    pickBody.textContent = "";
    pickLive.textContent = "";
    pickModel = null;
  }

  function showPick() {
    const list = currentBrowseList();
    if (!list.length) { hidePick(); return; }
    let idx = Math.floor(Math.random() * list.length);
    if (list.length > 1 && pickModel) {
      let guard = 0;
      while (keyOf(list[idx]) === keyOf(pickModel) && guard < 20) {
        idx = Math.floor(Math.random() * list.length);
        guard++;
      }
    }
    const m = list[idx];
    pickModel = m;
    remember(m);

    const meta = h("p", { class: "pick__meta" });
    if (m.year) meta.append(h("span", { text: m.year }));
    meta.append(h("span", { class: "badge", text: m.mediaType === "tv" ? "TV" : "Movie" }));
    if (m.rating > 0) meta.append(h("span", { class: "rating", text: "★ " + m.rating.toFixed(1) }));
    if (m.votes) meta.append(h("span", { text: m.votes.toLocaleString("en-US") + " votes" }));

    const info = h("div", { class: "pick__info" },
      h("p", { class: "pick__kicker", text: m.mediaType === "tv" ? "TV show" : "Movie" }),
      h("h3", { class: "pick__title", text: m.title }),
      meta
    );
    if (m.genres && m.genres.length) {
      info.append(h("p", { class: "pick__genres", text: m.genres.slice(0, 3).join(" · ") }));
    }

    const watchWrap = h("div", { class: "pick__watch" });
    const paintWatch = function () {
      if (pickModel !== m) return;
      watchWrap.textContent = "";
      if (m.watchError) {
        watchWrap.append(h("p", { class: "watch__none", text: "Could not check where to watch right now." }));
      } else if (m.watchLoaded === false) {
        watchWrap.append(h("p", { class: "watch__none", text: "Checking where to watch…" }));
      } else {
        watchWrap.append(watchBlock(m.watch, true) || h("p", { class: "watch__none", text: "Not on a US service right now." }));
      }
    };

    pickBody.textContent = "";
    pickBody.append(h("div", { class: "pick__main" }, posterEl(m, "", POSTER), info), watchWrap);
    pickPanel.hidden = false;
    pickLive.textContent = "Pick: " + m.title + (m.year ? " (" + m.year + ")" : "") + ".";
    paintWatch();
    if (m.watchLoaded === false) {
      ensureWatch(m).then(paintWatch, paintWatch);
    }
  }

  function wirePick() {
    pickBtn.addEventListener("click", function () {
      if (mode !== "browse" || pickBtn.disabled) return;
      showPick();
    });
    pickReroll.addEventListener("click", function () {
      if (mode !== "browse") return;
      showPick();
    });
    pickClose.addEventListener("click", function () {
      hidePick();
      pickBtn.focus();
    });
    pickDetails.addEventListener("click", function () {
      if (pickModel && mode === "browse") openDetail(pickModel, pickDetails);
    });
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
    hidePick();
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
    if (activeTab.catalog) {
      renderBrowse();
    } else if (browsePool.length) {
      renderBrowse();
    }
    updateFilterUI();
    updatePickButton();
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
  let shownKey = "";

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

    let watchContent;
    if (m.watchError) {
      watchContent = h("p", { class: "watch__none watch__none--large", text: "Could not check where to watch right now. Close this and try again in a moment." });
    } else if (m.watchLoaded === false) {
      watchContent = h("p", { class: "watch__none watch__none--large", text: "Checking where to watch…" });
    } else {
      watchContent = watchBlock(m.watch, true) || h("p", { class: "watch__none watch__none--large", text: "Not on a US streaming service right now. It may still be in theaters or not yet released." });
    }
    const watchSection = h("section", { class: "detail__section" },
      h("h3", { text: "Where to watch in the US" }),
      watchContent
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
    shownKey = keyOf(m);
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
    shownKey = "";
    sheet.hidden = true;
    syncSheetState();
    const target = lastFocus;
    lastFocus = null;
    if (target && document.contains(target)) {
      try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function refreshShownDetail() {
    if (sheet.hidden || !shownKey || !modelStore.has(shownKey)) return;
    const m = modelStore.get(shownKey);
    detailBody.textContent = "";
    detailBody.append(detailEl(m));
  }

  function openDetail(m, opener) {
    if (mode === "search" && searchQuery) addRecent(searchQuery);
    remember(m);
    showSheet(m, opener);
    history.pushState({ detail: keyOf(m) }, "", hashFor(m));
    sheetFromPush = true;
    if (m.watchLoaded === false) {
      ensureWatch(m).then(refreshShownDetail, refreshShownDetail);
    }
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
    wirePick();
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
