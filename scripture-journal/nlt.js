/* Fetches chapter text: NLT first, World English Bible as a fallback.
   Text is cached in the browser so repeat visits do not need a request. */

(function () {
  "use strict";

  var CACHE_PREFIX = "sj:text:v4:";
  var CACHE_DAYS = 30;

  var CREDIT = {
    NLT:
      "Scripture quotations are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, 2015 by Tyndale House Ministries. Used by permission. All rights reserved.",
    WEB: "Scripture text is from the World English Bible, which is in the public domain."
  };

  function readCache(key) {
    try {
      var raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      var value = JSON.parse(raw);
      var age = Date.now() - value.at;
      if (age > CACHE_DAYS * 86400000) return null;
      return value;
    } catch (e) {
      return null;
    }
  }

  function writeCache(key, value) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
    } catch (e) {
      /* storage full or blocked: no cache, no problem */
    }
  }

  function parseNlt(html) {
    /* Some paragraph tags in the source are left open. Close them, so each
       verse keeps its own text and nothing is swallowed by the next verse. */
    html = html.replace(/<\/verse_export>/g, "</p></verse_export>");
    var doc = new DOMParser().parseFromString(html, "text/html");
    var nodes = doc.querySelectorAll("verse_export");
    if (!nodes.length) return null;

    var items = [];
    Array.prototype.forEach.call(nodes, function (node) {
      var sub = node.querySelector(".subhead");
      if (sub && sub.textContent.trim()) {
        items.push({ type: "sub", text: sub.textContent.trim() });
      }

      var clone = node.cloneNode(true);
      Array.prototype.forEach.call(
        clone.querySelectorAll(".tn, .a-tn, .vn, h1, h2, h3, h4"),
        function (n) {
          n.remove();
        }
      );

      /* Poetry and prose both use p tags. Keep each one as its own line. */
      var lines = [];
      Array.prototype.forEach.call(clone.querySelectorAll("p"), function (p) {
        var line = p.textContent.replace(/\s+/g, " ").trim();
        if (line) lines.push(line);
      });

      var text = lines.length
        ? lines.join("\n")
        : clone.textContent.replace(/\s+/g, " ").trim();

      if (text) items.push({ n: node.getAttribute("vn") || "", text: text });
    });
    return items.length ? items : null;
  }

  async function fromNlt(book, chapter) {
    var ref = encodeURIComponent(book + "." + chapter);
    var res = await fetch(
      "https://api.nlt.to/api/passages?ref=" + ref + "&key=TEST&version=NLT",
      { mode: "cors" }
    );
    if (!res.ok) throw new Error("NLT request failed: " + res.status);
    var html = await res.text();
    /* The API sometimes answers with the Spanish NTV. Ask for English NLT,
       and fall back to the public-domain text if it still comes back Spanish. */
    if (/class="[^"]*NTV/.test(html)) throw new Error("NLT returned another language");
    var items = parseNlt(html);
    if (!items) throw new Error("NLT returned no verses");
    return { version: "NLT", items: items };
  }

  async function fromWeb(book, chapter) {
    var ref = encodeURIComponent(book + " " + chapter);
    var res = await fetch("https://bible-api.com/" + ref + "?translation=web");
    if (!res.ok) throw new Error("WEB request failed: " + res.status);
    var data = await res.json();
    if (!data || !data.verses || !data.verses.length) {
      throw new Error("WEB returned no verses");
    }
    return {
      version: "WEB",
      items: data.verses.map(function (v) {
        return { n: String(v.verse), text: v.text.replace(/\s+/g, " ").trim() };
      })
    };
  }

  async function getChapter(book, chapter) {
    var key = book + " " + chapter;
    var cached = readCache(key);
    if (cached) return { version: cached.version, items: cached.items, credit: CREDIT[cached.version] };

    var result;
    try {
      result = await fromNlt(book, chapter);
    } catch (e) {
      try {
        result = await fromWeb(book, chapter);
      } catch (e2) {
        return null;
      }
    }

    writeCache(key, { at: Date.now(), version: result.version, items: result.items });
    return {
      version: result.version,
      items: result.items,
      credit: CREDIT[result.version]
    };
  }

  window.BibleText = { getChapter: getChapter, credit: CREDIT };
})();
