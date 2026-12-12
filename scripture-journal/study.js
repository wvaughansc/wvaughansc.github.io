/* Study notes for any chapter, fetched from the Free Use Bible API.
   Source: Tyndale Open Study Notes (CC BY-SA 4.0).
   Fallback: Matthew Henry's Commentary (public domain).
   Chapter outline: Treasury of Scripture Knowledge (public domain).
   Notes are kept in the browser for 30 days. */

(function () {
  "use strict";

  var API = "https://bible.helloao.org/api/c/";
  var CACHE_PREFIX = "sj:notes:v4:";
  var CACHE_DAYS = 30;

  /* The book codes the API uses. */
  var IDS = {
    Genesis: "GEN",
    Exodus: "EXO",
    Leviticus: "LEV",
    Numbers: "NUM",
    Deuteronomy: "DEU",
    Joshua: "JOS",
    Judges: "JDG",
    Ruth: "RUT",
    "1 Samuel": "1SA",
    "2 Samuel": "2SA",
    "1 Kings": "1KI",
    "2 Kings": "2KI",
    "1 Chronicles": "1CH",
    "2 Chronicles": "2CH",
    Ezra: "EZR",
    Nehemiah: "NEH",
    Esther: "EST",
    Job: "JOB",
    Psalms: "PSA",
    Proverbs: "PRO",
    Ecclesiastes: "ECC",
    "Song of Songs": "SNG",
    Isaiah: "ISA",
    Jeremiah: "JER",
    Lamentations: "LAM",
    Ezekiel: "EZK",
    Daniel: "DAN",
    Hosea: "HOS",
    Joel: "JOL",
    Amos: "AMO",
    Obadiah: "OBA",
    Jonah: "JON",
    Micah: "MIC",
    Nahum: "NAM",
    Habakkuk: "HAB",
    Zephaniah: "ZEP",
    Haggai: "HAG",
    Zechariah: "ZEC",
    Malachi: "MAL",
    Matthew: "MAT",
    Mark: "MRK",
    Luke: "LUK",
    John: "JHN",
    Acts: "ACT",
    Romans: "ROM",
    "1 Corinthians": "1CO",
    "2 Corinthians": "2CO",
    Galatians: "GAL",
    Ephesians: "EPH",
    Philippians: "PHP",
    Colossians: "COL",
    "1 Thessalonians": "1TH",
    "2 Thessalonians": "2TH",
    "1 Timothy": "1TI",
    "2 Timothy": "2TI",
    Titus: "TIT",
    Philemon: "PHM",
    Hebrews: "HEB",
    James: "JAS",
    "1 Peter": "1PE",
    "2 Peter": "2PE",
    "1 John": "1JN",
    "2 John": "2JN",
    "3 John": "3JN",
    Jude: "JUD",
    Revelation: "REV"
  };

  var SOURCES = {
    tyndale: {
      name: "Tyndale Open Study Notes",
      site: "https://tyndaleopenresources.com/",
      licence: "CC BY-SA 4.0",
      licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
    },
    "matthew-henry": {
      name: "Matthew Henry’s Commentary",
      site: "https://www.ccel.org/ccel/henry",
      licence: "public domain",
      licenceUrl: "https://www.ccel.org/ccel/henry"
    },
    tsk: {
      name: "Treasury of Scripture Knowledge",
      site: "https://www.ccel.org/ccel/torrey",
      licence: "public domain",
      licenceUrl: "https://www.ccel.org/ccel/torrey"
    }
  };

  function readCache(key) {
    try {
      var raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      var value = JSON.parse(raw);
      if (Date.now() - value.at > CACHE_DAYS * 86400000) return null;
      return value.data;
    } catch (e) {
      return null;
    }
  }

  function writeCache(key, data) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), data: data }));
    } catch (e) {
      /* storage full or blocked: no cache, no problem */
    }
  }

  /* Each note starts with the verses it explains, for example "18:3-4" or
     "Ps 23". Split that off, so the page can show it as a small label. */
  function parseNote(raw, chapter, number) {
    var text = String(raw).replace(/\s+/g, " ").trim();
    if (!text) return null;
    var m;

    m = text.match(/^(\d+)\s*:\s*(\d+)\s*[-\u2013]\s*(\d+)\s*:\s*(\d+)\s+(.*)$/);
    if (m) {
      return {
        tag: m[1] + ":" + m[2] + "\u2013" + m[3] + ":" + m[4],
        text: m[5],
        from: +m[1] === chapter ? +m[2] : 1,
        to: +m[3] === chapter ? +m[4] : 999,
        other: +m[1] !== chapter,
        chapter: +m[1],
        endChapter: +m[3]
      };
    }

    m = text.match(/^(\d+)\s*:\s*(\d+)\s*[-\u2013]\s*(\d+)\s+(.*)$/);
    if (m) {
      return {
        tag: +m[1] === chapter ? "Verses " + m[2] + "\u2013" + m[3] : m[1] + ":" + m[2] + "\u2013" + m[3],
        text: m[4],
        from: +m[2],
        to: +m[3],
        other: +m[1] !== chapter,
        chapter: +m[1],
        endChapter: +m[1]
      };
    }

    m = text.match(/^(\d+)\s*:\s*(\d+)\s+(.*)$/);
    if (m) {
      return {
        tag: +m[1] === chapter ? "Verse " + m[2] : m[1] + ":" + m[2],
        text: m[3],
        from: +m[2],
        to: +m[2],
        other: +m[1] !== chapter,
        chapter: +m[1],
        endChapter: +m[1]
      };
    }

    m = text.match(/^(Pss?)\s+(\d+)(?:\s*[-\u2013]\s*(\d+))?\s+(.*)$/);
    if (m) {
      return {
        tag: m[1] + " " + m[2] + (m[3] ? "\u2013" + m[3] : ""),
        text: m[4],
        from: 1,
        to: 999,
        other: true,
        chapter: +m[2],
        endChapter: +(m[3] || m[2])
      };
    }

    return {
      tag: number ? "Verse " + number : "Note",
      text: text,
      from: number || 1,
      to: 999,
      other: true,
      chapter: chapter,
      endChapter: chapter
    };
  }

  function chapterCount(book) {
    var list = window.BOOKS || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === book) return list[i].chapters;
    }
    return 0;
  }

  /* A few chapters in the source come back with notes for another book.
     Reject a chapter when its notes point past the last chapter of the book. */
  function pointsOutside(notes, limit) {
    if (!limit) return false;
    return notes.some(function (note) {
      return note.endChapter > limit;
    });
  }

  function parseChapter(data) {
    var content = (data.chapter && data.chapter.content) || [];
    var chapter = (data.chapter && data.chapter.number) || 1;
    var notes = [];

    content.forEach(function (item) {
      (item.content || []).forEach(function (raw) {
        var note = parseNote(raw, chapter, item.number);
        if (note) notes.push(note);
      });
    });

    return {
      notes: notes,
      intro: (data.book && data.book.introduction) || ""
    };
  }

  async function fromApi(id, book, chapter) {
    var code = IDS[book];
    if (!code) return null;
    var res = await fetch(API + id + "/" + code + "/" + chapter + ".json");
    if (!res.ok) return null;
    var data = await res.json();
    var parsed = parseChapter(data);
    if (!parsed.notes.length) return null;
    if (pointsOutside(parsed.notes, chapterCount(book))) return null;
    parsed.source = SOURCES[id] || {
      name: (data.commentary && data.commentary.name) || id,
      site: (data.commentary && data.commentary.website) || "",
      licence: ""
    };
    return parsed;
  }

  /* The Treasury of Scripture Knowledge opens each chapter with a short
     verse-by-verse outline of the whole chapter. */
  function parseOverview(data) {
    var content = (data.chapter && data.chapter.content) || [];
    var first = content[0] && content[0].content && content[0].content[0];
    if (!first) return [];

    var rows = [];
    var lines = String(first).split("\n");
    for (var i = 0; i < lines.length && rows.length < 12; i++) {
      var m = lines[i].match(/^(\d+)\s+(\D.*)$/);
      if (m) {
        var line = m[2].trim().replace(/;\s*$/, "");
        rows.push({ v: m[1], text: line.charAt(0).toUpperCase() + line.slice(1) });
        continue;
      }
      /* Some chapters start with a title line or a short note. */
      if (rows.length || i > 2) break;
    }
    return rows;
  }

  async function fromTsk(book, chapter) {
    var code = IDS[book];
    if (!code) return null;
    try {
      var res = await fetch(API + "tsk/" + code + "/" + chapter + ".json");
      if (!res.ok) return null;
      var rows = parseOverview(await res.json());
      if (!rows.length) return null;
      return { rows: rows, source: SOURCES.tsk };
    } catch (e) {
      return null;
    }
  }

  async function get(book, chapter) {
    var key = book + " " + chapter;
    var cached = readCache(key);
    if (cached) return cached;

    var result = null;
    var ids = ["tyndale", "matthew-henry"];
    for (var i = 0; i < ids.length && !result; i++) {
      try {
        result = await fromApi(ids[i], book, chapter);
      } catch (e) {
        result = null;
      }
    }

    if (!result) return null;
    result.overview = await fromTsk(book, chapter);
    writeCache(key, result);
    return result;
  }

  window.StudyNotes = { get: get, books: IDS };
})();
