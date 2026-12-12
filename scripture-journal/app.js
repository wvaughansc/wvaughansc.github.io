/* Picks the reading (from the plan, or a lookup) and draws the page. */
(function () {
  "use strict";

  var BOOKS = window.BOOKS || [];
  var PLAN_KEY = "sj:plan";
  var notesRun = 0;
  var textRun = 0;

  function $(id) {
    return document.getElementById(id);
  }

  function bookByName(name) {
    for (var i = 0; i < BOOKS.length; i++) {
      if (BOOKS[i].name.toLowerCase() === String(name).toLowerCase()) return BOOKS[i];
    }
    return null;
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function todayISO(date) {
    var d = date || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function parseISO(iso) {
    var p = String(iso).split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  function longDate(iso) {
    return parseISO(iso).toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }

  /* ---------- the reading plan ---------- */

  function readPlan() {
    try {
      var raw = localStorage.getItem(PLAN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writePlan(plan) {
    try {
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
    } catch (e) {
      /* ignore */
    }
  }

  function planPosition(plan) {
    var book = bookByName(plan.book);
    if (!book) return null;
    var days = Math.round(
      (parseISO(todayISO()) - parseISO(plan.startDate)) / 86400000
    );
    if (days < 0) days = 0;
    var chapter = (plan.startChapter || 1) + days;
    return {
      book: book,
      chapter: Math.min(chapter, book.chapters),
      over: chapter > book.chapters,
      day: days + 1
    };
  }

  /* ---------- the reference in the address bar ---------- */

  function parseHash() {
    var raw = location.hash.replace(/^#/, "");
    if (!raw) return null;
    var text;
    try {
      text = decodeURIComponent(raw);
    } catch (e) {
      return null;
    }
    var m = text.match(/^(.+?)\s+(\d+)(?::(\d+(?:\s*-\s*\d+)?))?$/);
    if (!m) return null;
    var book = bookByName(m[1].trim());
    if (!book) return null;
    return {
      mode: "lookup",
      book: book.name,
      chapter: Math.min(Math.max(1, +m[2]), book.chapters),
      verses: m[3] ? m[3].replace(/\s+/g, "") : ""
    };
  }

  function setHash(view) {
    var ref = view.book + " " + view.chapter + (view.verses ? ":" + view.verses : "");
    var url = location.pathname + location.search + (view.mode === "lookup" ? "#" + encodeURIComponent(ref) : "");
    history.pushState(null, "", url);
  }

  /* ---------- choosing what to show ---------- */

  function currentView() {
    var fromHash = parseHash();
    if (fromHash) return fromHash;

    var plan = readPlan();
    if (plan) {
      var pos = planPosition(plan);
      if (pos) {
        return {
          mode: "plan",
          book: pos.book.name,
          chapter: pos.chapter,
          verses: "",
          plan: pos
        };
      }
    }

    return { mode: "default", book: "Ezekiel", chapter: 18, verses: "" };
  }

  /* ---------- small builders ---------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function fill(id, text) {
    var node = $(id);
    if (node) node.textContent = text || "";
  }

  /* ---------- fills in the book lists ---------- */

  function fillSelects() {
    [["plan-book", "Old"], ["lookup-book", "Old"]].forEach(function (pair) {
      var select = $(pair[0]);
      if (!select) return;
      select.textContent = "";
      var groups = { Old: el("optgroup"), New: el("optgroup") };
      groups.Old.label = "Old Testament";
      groups.New.label = "New Testament";
      BOOKS.forEach(function (book) {
        var option = el("option", null, book.name);
        option.value = book.name;
        groups[book.testament].appendChild(option);
      });
      select.appendChild(groups.Old);
      select.appendChild(groups.New);
    });
  }

  function syncSelects(view) {
    var plan = readPlan();
    if ($("plan-book")) $("plan-book").value = plan ? plan.book : view.book;
    if ($("lookup-book")) $("lookup-book").value = view.book;
    if ($("lookup-chapter") && document.activeElement !== $("lookup-chapter")) {
      $("lookup-chapter").value = view.chapter;
    }
  }

  /* ---------- the verse text ---------- */

  function verseRange(text) {
    var m = String(text || "").match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) return null;
    var a = +m[1];
    var b = m[2] ? +m[2] : a;
    if (b < a) {
      var t = a;
      a = b;
      b = t;
    }
    return { a: a, b: b };
  }

  function renderVerses(items, range, hideSubheads) {
    var host = $("verse-text");
    host.textContent = "";
    var paragraph = null;
    var shown = 0;

    function addTo(textNode) {
      if (!paragraph) paragraph = el("p", "versepara");
      paragraph.appendChild(textNode);
    }

    items.forEach(function (item) {
      if (item.type === "sub") {
        if (range || hideSubheads) return;
        if (paragraph) {
          host.appendChild(paragraph);
          paragraph = null;
        }
        host.appendChild(el("div", "subhead", item.text));
        return;
      }
      var n = +item.n;
      if (range && n && (n < range.a || n > range.b)) return;
      shown++;
      addTo(el("span", "vnum", item.n));
      var lines = item.text.split("\n");
      lines.forEach(function (line, index) {
        if (index) addTo(document.createElement("br"));
        addTo(document.createTextNode(index === lines.length - 1 ? line + " " : line));
      });
    });

    if (paragraph) host.appendChild(paragraph);
    return shown;
  }

  async function loadText(view) {
    var run = ++textRun;
    var state = $("text-state");
    var host = $("verse-text");
    state.hidden = false;
    state.textContent = "The text is loading…";
    host.textContent = "";
    fill("notes-credit", "");

    var data = await window.BibleText.getChapter(view.book, view.chapter);
    if (run !== textRun) return;
    if (!data) {
      state.hidden = false;
      state.textContent = "";
      state.appendChild(
        document.createTextNode("The text could not be loaded. ")
      );
      var link = el("a", "link", "Read this chapter on BibleGateway");
      link.href =
        "https://www.biblegateway.com/passage/?search=" +
        encodeURIComponent(view.book + " " + view.chapter) +
        "&version=NLT";
      link.target = "_blank";
      link.rel = "noopener";
      state.appendChild(link);
      state.appendChild(document.createTextNode("."));
      fill("credit", "Scripture quotations are from the New Living Translation (NLT).");
      return;
    }

    state.hidden = true;
    var range = verseRange(view.verses);
    var firstSub = data.items.filter(function (i) {
      return i.type === "sub";
    })[0];
    /* The chapter's first subhead sits above the text, so drop it from the
       text itself to avoid showing the same line twice. */
    var items = data.items.filter(function (i) {
      return i !== firstSub;
    });
    var shown = renderVerses(items, range, false);
    fill("credit", data.credit);
    if (firstSub) fill("reading-subhead", firstSub.text);

    if (shown) {
      var nums = data.items
        .filter(function (i) {
          return i.type !== "sub";
        })
        .map(function (i) {
          return +i.n;
        });
      var last = range ? range.b : Math.max.apply(null, nums);
      var first = range ? range.a : Math.min.apply(null, nums);
      fill(
        "reading-detail",
        "Chapter " + view.chapter + " · verses " + first + "–" + last
      );
    }
  }

  /* ---------- the notes ---------- */

  async function renderNotes(view) {
    var run = ++notesRun;
    var host = $("study-notes");
    var state = $("notes-state");
    var empty = $("notes-empty");
    var about = $("section-about");
    var intro = $("book-intro");
    var overview = $("chapter-overview");
    var overviewBox = $("section-overview");

    overview.textContent = "";
    overviewBox.hidden = true;
    host.hidden = true;
    host.textContent = "";
    empty.hidden = true;
    empty.textContent = "";
    state.hidden = false;
    state.textContent = "The notes are loading…";
    about.hidden = true;
    intro.textContent = "";

    var range = verseRange(view.verses);
    var data = null;
    try {
      data = await window.StudyNotes.get(view.book, view.chapter);
    } catch (e) {
      data = null;
    }
    if (run !== notesRun) return;

    if (!data) {
      state.hidden = true;
      empty.hidden = false;
      empty.textContent = "No study notes were found for " + bookLabel(view) + ".";
      return;
    }

    if (data.overview && data.overview.rows.length) {
      data.overview.rows.forEach(function (row) {
        var line = el("div", "overview-row");
        line.appendChild(el("dt", null, row.v));
        line.appendChild(el("dd", null, row.text));
        overview.appendChild(line);
      });
      fill(
        "overview-credit",
        "Chapter outline: " + data.overview.source.name + " (public domain)."
      );
      overviewBox.hidden = false;
    }

    var notes = data.notes;
    if (range) {
      var near = notes.filter(function (note) {
        if (note.chapter > view.chapter || note.endChapter < view.chapter) return false;
        if (note.chapter === view.chapter && note.endChapter === view.chapter) {
          return note.from <= range.b && note.to >= range.a;
        }
        if (note.chapter === view.chapter) return note.from <= range.b;
        if (note.endChapter === view.chapter) return note.to >= range.a;
        return true;
      });
      if (near.length) notes = near;
    }

    state.hidden = true;
    host.hidden = false;
    notes.forEach(function (note) {
      var block = el("div", "study-note");
      block.appendChild(el("p", "study-note__ref", note.tag));
      block.appendChild(el("p", "study-note__text", note.text));
      host.appendChild(block);
    });

    if (data.intro) {
      data.intro.split(/\n{2,}/).forEach(function (part) {
        var text = part.replace(/\s+/g, " ").trim();
        if (text) intro.appendChild(el("p", null, text));
      });
      about.hidden = false;
    }

    var credit = $("notes-credit");
    credit.textContent = "";
    credit.appendChild(document.createTextNode("Study notes: " + data.source.name + " ("));
    var licence = el("a", "link", data.source.licence || "source");
    licence.href = data.source.licenceUrl || data.source.site;
    licence.target = "_blank";
    licence.rel = "noopener";
    credit.appendChild(licence);
    credit.appendChild(
      document.createTextNode(
        "), from the Free Use Bible API. Scripture references inside the notes are as the source gives them."
      )
    );
  }

  function bookLabel(view) {
    return view.book + " " + view.chapter;
  }

  /* ---------- the whole page ---------- */

  async function render() {
    var view = currentView();
    var book = bookByName(view.book) || { name: view.book, chapters: 1 };

    document.title = bookLabel(view) + " · Scripture Journal";
    fill("reading-title", book.name);
    fill("reading-numeral", window.roman(view.chapter));
    fill("reading-detail", "Chapter " + view.chapter);
    fill("reading-subhead", "");

    if (view.mode === "plan") {
      fill("reading-date", "The reading for " + longDate(todayISO()));
      fill(
        "statusline",
        "Day " + view.plan.day + " of " + view.plan.book.name +
          (view.plan.over ? " · this plan is finished" : " · one chapter a day")
      );
    } else if (view.mode === "lookup") {
      fill("reading-date", "Looked up · " + longDate(todayISO()));
      var plan = readPlan();
      var status = $("statusline");
      status.textContent = "";
      if (plan) {
        var pos = planPosition(plan);
        if (pos) {
          status.appendChild(
            document.createTextNode(
              "Your plan is " + pos.book.name + ", chapter " + pos.chapter + ". "
            )
          );
        }
      }
      var back = el("button", "linkbutton", "Back to today’s reading");
      back.type = "button";
      back.addEventListener("click", function () {
        setHash({ mode: "plan" });
        render();
      });
      status.appendChild(back);
    } else {
      fill("reading-date", "The reading for " + longDate(todayISO()));
      fill("statusline", "No reading plan yet. Choose a book above to begin.");
    }

    syncSelects(view);
    renderNotes(view);
    await loadText(view);
  }

  /* ---------- events ---------- */

  fillSelects();

  $("plan-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var name = $("plan-book").value;
    writePlan({ book: name, startDate: todayISO(), startChapter: 1 });
    history.pushState(null, "", location.pathname + location.search);
    render();
  });

  $("lookup-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var name = $("lookup-book").value;
    var book = bookByName(name);
    var chapter = Math.min(
      Math.max(1, parseInt($("lookup-chapter").value, 10) || 1),
      book ? book.chapters : 1
    );
    var verses = $("lookup-verses").value.trim();
    var view = { mode: "lookup", book: name, chapter: chapter, verses: verses };
    setHash(view);
    render();
  });

  window.addEventListener("hashchange", render);
  window.addEventListener("popstate", render);

  render();
})();
