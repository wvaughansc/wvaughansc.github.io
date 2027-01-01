# Planner setup checklist

Everything in one place: accounts, sign-in, secrets, and the steps to finish.
No secret value goes in this file, the repo, or chat.

## Status at a glance

| Part | Works now? | What you must do |
| --- | --- | --- |
| Planner page (GitHub Pages) | Live | Set a password once, then sign in once per device (section 1) |
| Live data: Google Calendar, Notion tasks, Planning Center | Live (GitHub Action refreshes it) | Nothing |
| Sync between devices | Live | Nothing; it follows your sign-in (no code) |
| Editable layout + calendars | Live | Nothing (no keys) |
| Budget (Plaid bank link, editable categories, merchant rules) | Live | Nothing; it follows your sign-in (see `planner/BUDGET-SETUP.md`) |
| Home hub + tabs | Live | Nothing. The page opens on Home with counts from your tabs |
| People with access + tabs | Live | You (the owner) add people and tick the tabs they can open in the Account card |

## 1. Sign in (set a password once, then sign in once per device)

1. Open https://wvaughansc.github.io/planner/.
2. First time: type your allowed email (`wvaughan@gracechurchsc.org`), leave
   the password empty, and tap **Sign in** (or **Email me a sign-in link
   instead**). Open the email from Supabase and tap **Sign in**. If the email
   shows a code instead of a link, type the code in the box and tap
   **Sign in with code**.
3. In the **Account** card on the Home tab, type a password (8+ characters) and
   tap **Save password**. The password is saved for your email. It works on
   every device.
4. On each device, sign in once with your email and password. The planner opens
   with everything: live feed, calendar, Notion tasks, Planning Center plans,
   budget, banks and remembered merchants. No keys are typed on any device.
5. The device stays signed in for a long time. To sign out, use **Account ->
   Sign out on this device** at the bottom of the page. Signing out clears saved
   planner data on that device.

Notes:
- The password is only a sign-in method. The allowlist still decides who gets
  in: an email that is not on the list cannot get in with a password either.
- Forgot the password? Sign out, then leave the password empty and tap
  **Sign in** to get a one-time sign-in email. Then set a new password in the
  Account card.
- The sign-in email comes from the Supabase project's built-in mailer. It
  allows only 2 emails per hour. If one does not arrive, check spam, then wait
  before trying again.
- The email template is shared with the worship-scheduler app, so the email
  shows a **Sign in** link. If you want a typed code in the email, open
  Supabase dashboard -> Authentication -> Email Templates -> **Magic Link** and
  add `{{ .Token }}` to the message. The page already has a code box.
- On an iPhone, open the planner in the browser you will keep using (Safari),
  then sign in there once.

## 2. Who can open it

- Only emails on the private list `public.planner_allowlist` (in Supabase) can
  sign in and use the planner. Your email is the owner and always has every tab.
- The page opens on the **Home** tab: a few counts from your other tabs (events,
  open tasks, uncategorized bank charges, Sunday plan, house and car, family,
  habits, goals). Tap a card to open that tab. Each section is a tab.
- As owner, the **Account** card at the bottom of the Home tab lists **People
  with access**. Type a person's email, tick the tabs they can open, and tap
  **Add person**. Tick or untick a box on a person to change their tabs at once.
  Tap **Remove** to take access away. A person with no ticked tabs cannot sign in.
- People share one planner copy and can edit inside the tabs you give them.
- The server checks tabs on every call: the feed only sends the parts for the
  person's tabs, sync only reads and writes their tabs, and the budget API
  refuses bank actions without the Budget tab. A stranger gets only the sign-in
  screen; calls without a valid session get 401, not allowed gets 403.

## 3. What lives where (no secrets in the browser)

| Thing | Where it lives |
| --- | --- |
| Supabase URL + publishable key | Public config in the page (`auth.js`, `store.js`); safe to be public |
| Session on a device | Browser storage on that device only (sign in once) |
| Plaid Client ID / secret, Plaid env | Supabase Edge Function secrets (`budget-api`) |
| Plaid bank access tokens | Supabase table `planner_plaid_items` (server only) |
| Notion, Planning Center, Google Calendar keys | GitHub Actions secrets in `wvaughansc/worship-scheduler` |
| Feed key, budget key, sync code | No longer used. The old feed key was removed from the page and the old feed/sync functions now require sign-in |

`BUDGET_KEY` in Supabase Edge Function secrets is no longer read. You can
delete it when convenient. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are
added by Supabase; do not change them.

## 4. Budget (Plaid)

Full detail: [BUDGET-SETUP.md](BUDGET-SETUP.md).

- If the Plaid secrets are already set, do nothing. Your linked bank,
  transactions, categories and remembered merchants stay on the same tables
  and show after you sign in. The old per-device budget key is cleared
  automatically and is not needed.
- If Plaid is not set up yet: in Supabase -> Project Settings -> Edge Functions
  -> Secrets add `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` (`production`).
  In Plaid dashboard -> Developers -> API -> Allowed redirect URIs add
  `https://wvaughansc.github.io/planner/`. Then sign in and tap **Link a bank
  account**.

## 5. Sync

Sync no longer uses a code. It is on for every signed-in device: your own
events, tasks, goals, habits, calendars, layout and category picks stay the
same on your phone and computer. Old sync data was moved to the account
record.

## 6. Accounts

- **GitHub** (`wvaughansc`): hosts the page and the feed Action. Done.
- **Supabase** (project `kbxpguoqmksmeegyazzy`): Auth email sign-in, planner
  allowlist, live feed, sync, budget function and tables. Done.
- **Plaid**: set up already, or follow section 4.
- **Google / Notion / Planning Center**: already connected through the
  worship-scheduler GitHub secrets. Done.

## 7. If something is wrong

- **"This email is not on the planner access list"**: add that email in the
  Account card, or sign in with the allowed email.
- **No sign-in email**: wait for the hourly mail limit, check spam.
- **Old device still shows a budget key box**: reload the page once to get the
  new files.
