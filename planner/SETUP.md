# Planner setup checklist

Everything in one place: accounts, keys, secrets, and the steps to finish.
No secret value goes in this file, the repo, or chat.

## Status at a glance

| Part | Works now? | What you must do |
| --- | --- | --- |
| Planner page (GitHub Pages) | Live | Nothing |
| Live data: Google Calendar, Notion tasks, Planning Center | Live (GitHub Action refreshes it) | Nothing |
| Sync between devices | Live | Optional: turn it on in the page |
| Editable layout + calendars | Live | Nothing (no keys) |
| Budget (Plaid bank link, editable categories, merchant rules) | Live | Nothing (see `planner/BUDGET-SETUP.md`) |

## 1. Layout and calendars (no keys)

- **Edit layout:** tap **Edit layout** in the top bar (computer) or in the
  footer (phone). Use the arrows to move a section, **Hide** to remove one from
  the page, and **Show** in the "Hidden sections" box to bring it back.
  **Reset** puts every section back in the default order.
- **Calendars:** open **Calendar -> Calendars**. You can add a calendar (name
  and color), hide or show any calendar, and remove one you made. Removing a
  calendar deletes its events on this planner only. The page keeps at least one
  calendar.
- **Google Calendar** is a read-only live feed. You can hide or show it, but not
  remove it. Events you add on the page pick one of your calendars.
- Both save on the device right away. When **sync** is on, they also go to your
  other devices. Reload the page once on each device after this update.

### To change which Google calendars feed the live data (optional)

The live Google Calendar data comes from secret iCal addresses stored in the
GitHub repo **wvaughansc/worship-scheduler**, not from this page.

1. In Google Calendar: Settings -> pick the calendar -> **Secret address in
   iCal format**. Copy it.
2. On GitHub: repo `wvaughansc/worship-scheduler` -> Settings -> Secrets and
   variables -> Actions -> **`GCAL_ICS_URLS`**. Put one iCal address per line
   (1 to 3 lines). To remove a Google calendar, delete its line.
3. The "Planner feed" Action runs every 30 minutes. To refresh at once: repo ->
   Actions -> **Planner feed** -> Run workflow.
4. In the planner, tap the refresh icon in **Live data**.

Other feed secrets already set there (do not change unless one breaks):
`NOTION_TOKEN`, `PCO_CLIENT_ID`, `PCO_CLIENT_SECRET`, `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`. They already work because Live data shows "live".

## 2. Budget (Plaid) — your steps

Full detail: [BUDGET-SETUP.md](BUDGET-SETUP.md).

1. **Plaid account (once):** sign up at https://dashboard.plaid.com/signup with
   **Personal use**. This gives the free Trial plan: real data, up to 10 linked
   banks. Copy the **Client ID** and the **Production secret** from Developers ->
   Keys.
2. **Allowed redirect URI:** Plaid dashboard -> Developers -> API -> Allowed
   redirect URIs. Add exactly `https://wvaughansc.github.io/planner/`.
3. **Budget key:** open the planner -> **Budget** -> **Make a key** -> copy the
   36-character key -> **Save key**.
4. **Supabase secrets:** project `kbxpguoqmksmeegyazzy` -> Project Settings ->
   Edge Functions -> Secrets. Add:

   | Secret | Value |
   | --- | --- |
   | `BUDGET_KEY` | the key from step 3 |
   | `PLAID_CLIENT_ID` | Plaid Client ID |
   | `PLAID_SECRET` | Plaid Production secret |
   | `PLAID_ENV` | `production` |

5. **Turn it on:** on the Budget card tap **Check again**, then **Link a bank
   account**. Plaid opens its own window for the bank login. This page never
   sees your bank password.
6. Do step 3 with the same key on each other device that needs the budget.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are added by Supabase. Do not
change them.

## 3. Accounts

- **GitHub** (`wvaughansc`): hosts the page and the feed Action. Done.
- **Supabase** (project `kbxpguoqmksmeegyazzy`): live data, sync, budget server
  function, budget tables. Done.
- **Plaid**: you must make this account (part 2, step 1).
- **Google / Notion / Planning Center**: already connected through the
  worship-scheduler GitHub secrets. Done.

## 4. Keys and secrets (names only)

| Where | Names | Status |
| --- | --- | --- |
| Supabase -> Edge Functions -> Secrets | `BUDGET_KEY`, `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` | You add these (part 2) |
| GitHub -> worship-scheduler -> Actions secrets | `GCAL_ICS_URLS`, `NOTION_TOKEN`, `PCO_CLIENT_ID`, `PCO_CLIENT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Already set |
| Planner page on each device | the budget key (local only, not synced) | Made in part 2, step 3 |
| Sync | sync code (shown in the page's sync card) | Optional, made in the page |

## 5. If you share the page

The budget key is one shared private key, not a user sign-in. The sync code is
also shared. Keep both private. If you want a real email sign-in before sharing
this page, ask for Supabase Auth.
