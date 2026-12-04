# Sunday Keys Patches

The prompt builder tool from the GR Sunday Keys Patches site, rebuilt as a static page with a **Planning Center set** dropdown at the top so you can pick which week is showing and see the songs you still need prompts for.

Part of the `wvaughansc.github.io` site — served at `https://wvaughansc.github.io/sunday-keys-patches/`.

No build step and no dependencies: plain HTML/CSS/JS, so it runs on GitHub Pages as-is.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The page: heading, short instructions, week dropdown, prompt cards |
| `assets/styles.css` | Styling, using the same dark/gold palette as the existing patch builder |
| `assets/app.js` | Week dropdown, prompt lookup, copy-to-clipboard |
| `data/sets.json` | The weeks in the dropdown and the songs in each service |
| `data/prompts.json` | The prompt library, keyed by song title |
| `scripts/sync-planning-center.mjs` | Pulls upcoming sets from Planning Center into `data/sets.json` |

## Which week shows

The dropdown lists every week in `data/sets.json`, newest first. The page opens on the current week (the next Sunday on or after today) and marks it `(this week)`. Choosing another week updates the prompt cards and the URL (`?week=<id>`), so a specific week can be linked and shared.

A song with no entry in `data/prompts.json` shows `⚠ No matching prompt found in database` — that is the list of songs you still need to generate prompts for.

## Updating the sets

### From Planning Center (recommended)

1. In Planning Center, open **Developer → Personal Access Tokens** and create a token for Services.
2. From this folder, run the sync with the credentials in your environment — never in a file you commit:

   ```bash
   cd sunday-keys-patches
   export PCO_APP_ID=your_application_id
   export PCO_SECRET=your_secret
   npm run sync
   ```

   Optional settings: `PCO_SERVICE_TYPE` (default `Sunday Morning`, name or id), `PCO_WEEKS_BACK` (default 2), `PCO_WEEKS_AHEAD` (default 8).

3. Commit the updated `data/sets.json` and push.

The sync only writes week/song data. Prompts stay in `data/prompts.json`, so re-syncing never overwrites prompts you have written.

### By hand

Add a week to `data/sets.json`:

```json
{
  "id": "2026-12-27",
  "date": "2026-12-27",
  "title": "Sunday Morning",
  "serviceType": "Sunday Morning",
  "songs": [{ "track": 1, "title": "King Of Kings" }]
}
```

And a prompt to `data/prompts.json`, keyed by the title lowercased with punctuation and parentheses removed:

```json
"king of kings": {
  "title": "King Of Kings",
  "prompt": "Dark/Warm Piano leading with reverb. ...",
  "notes": "S1 Intro/Verse: Piano100 Pad12 Synth6 | ..."
}
```

## Local preview

```bash
cd sunday-keys-patches
npm run serve     # http://localhost:3000
```

Serve over http rather than opening the file directly, otherwise the browser blocks loading `data/*.json`.

## Publishing

Push to the default branch. If the page does not appear, enable it in **Settings → Pages → Deploy from a branch**, branch `main`, folder `/ (root)`.

Nothing in the page calls Planning Center directly, so no API credentials ever ship to the browser.
