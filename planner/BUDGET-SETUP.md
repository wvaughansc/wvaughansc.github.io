# Budget + Plaid setup checklist

The budget section is live on the page. It shows linked bank data after you
sign in. No secret values go in this file, the repo, or chat. No budget key is
made or typed on any device.

## What is already done

- Page: **Budget** section (editable categories with monthly amounts, linked
  accounts, transactions with a category picker, remembered merchants, and
  category picks). Code: `planner/budget.js`, `planner/budget-cats.js`,
  `planner/budget.css`, `planner/store.js`, `planner/index.html`.
- Sign-in: Supabase Auth email sign-in on the device, checked on every call.
  The page holds only public config (Supabase URL + publishable key).
- Server: Supabase Edge Function **budget-api** in project
  `kbxpguoqmksmeegyazzy`. Source copy: `work/budget-api.ts` in this chat.
  It checks the signed-in user on every request: no valid session -> 401,
  email not on `public.planner_allowlist` -> 403.
- Database: `public.planner_plaid_items` and `public.planner_plaid_tx`
  (row-level security on, no public access). Bank access tokens live only in
  `planner_plaid_items`; the browser never receives them.
- Database: `public.planner_budget_config` (row-level security on, no public
  access). It holds the budget categories and merchant rules. Only the
  budget-api function reads and writes it (service role, after the sign-in and
  allowlist check).
- Allowlist: `public.planner_allowlist` (row-level security on, no public
  access). The owner adds and removes people in the page's **Account** card.

## 1. Sign in

1. Open https://wvaughansc.github.io/planner/ and sign in with
   `wvaughan@gracechurchsc.org`.
2. Tap the **Sign in** link in the email. The budget loads with your linked
   bank, balances, transactions, categories and remembered merchants already
   in place. Nothing is lost: the old per-device budget key was only a gate to
   the same server tables, and it is cleared from the browser automatically.
3. Each new device signs in once. No Plaid key, Plaid password or budget key
   is typed on the page.

## 2. Plaid dashboard (only if not set up yet)

1. Sign up or sign in at https://dashboard.plaid.com/signup. Pick
   **Personal use** to get the free Trial plan (real data, up to 10 linked
   accounts).
2. Open **Developers -> Keys**. Copy the **Client ID** and the **Production
   secret** (use Sandbox keys only for testing).
3. Open **Developers -> API -> Allowed redirect URIs**. Add exactly:
   `https://wvaughansc.github.io/planner/`
   (no trailing slash after `planner`, no query string).

## 3. Supabase function secrets (only if not set up yet)

Supabase dashboard -> project `kbxpguoqmksmeegyazzy` ->
**Project Settings -> Edge Functions -> Secrets** (or Edge Functions ->
Manage secrets). Add these names:

| Secret name       | Value                                            |
| ----------------- | ------------------------------------------------ |
| `PLAID_CLIENT_ID` | Plaid Client ID                                  |
| `PLAID_SECRET`    | Plaid secret for the environment you use         |
| `PLAID_ENV`       | `production` (or `sandbox` for test data)        |

Optional: `PLAID_REDIRECT_URI` if the page moves to a new address.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase; do
not change them. `BUDGET_KEY` is no longer used; delete it when convenient.
The function secret `BUDGET_KEY` is not checked any more.

## 4. Turn it on

1. Sign in on the page. If the budget server says it needs Plaid keys, tap
   **Check again** after adding them.
2. Tap **Link a bank account**. Plaid's own window opens. Pick your bank and
   sign in there. This page never sees your bank password.
3. After the bank login, Plaid returns to `planner/` and finishes the link
   automatically (OAuth banks like Chase do this through the redirect URI).
4. Transactions and balances show up. Tap **Refresh** any time. New data is
   also pulled when the page opens if it is more than 30 minutes old.

## 5. Categories and merchant rules

1. Open **Budget -> Budget categories**. Change a name, a monthly amount, or a
   color. Use the trash icon to remove a category (keep at least one). Use the
   form at the bottom to add a category.
2. In **Transactions**, pick a category for a charge. The amount counts in
   that category for the month. The page also remembers the merchant and
   shows it in **Remembered merchants**.
3. Later charges from the same merchant sort into that category after the
   next bank refresh. Matching uses the merchant name (or the charge name),
   lower case, with store numbers removed.
4. A category you pick on one charge wins over the merchant rule. **Do not
   count** is remembered as a rule too.
5. Change a rule in **Remembered merchants**, or remove it with the trash
   icon. Removing a category also removes its rules.
6. Categories and rules save on the budget server and show on every device
   where you sign in.

## Good to know

- **Free plan:** Trial plan = 10 linked banks ("Items"), no time limit listed
  by Plaid. Removing a link does not free a slot. If you pass 10, Plaid asks
  you to move to a paid plan.
- **Read-only:** the link asks only for `transactions`. No payments, no
  transfers.
- **Remove a bank:** trash icon on the linked bank. It calls Plaid
  `/item/remove` and deletes that bank's rows and transactions.
- **Bank needs sign-in again:** it shows "Sign in again". Remove it and link it
  again.
- **Lock this device:** **Account -> Sign out on this device** clears the
  session and saved planner data from the browser. Linked banks and settings
  stay on the server.
- **Share access:** **Account -> People with access** (owner only). Add an
  email, tick the tabs (Budget is one of them), or remove a person. Bank actions
  need the Budget tab; without it the server answers 403. Removed people are
  rejected on their next call.
- **Sign-in ended:** if the session stops working, the page clears this
  device and shows the sign-in screen again. Sign in with a new email link.
- **Checks:** run `node work/test-budget-api.mjs` (mocked Plaid + mocked Auth + tabs,
  73 checks), `node work/test-budget-store.mjs` (43 checks) and
  `node work/test-sync.mjs` (two devices, 20 checks) in the chat workspace.

## Commands (for the record)

- SQL run: see `work/planner-auth.sql`, `work/planner-tabs.sql` and
  `work/budget-config.sql` (allowlist with tabs, tab-checked feed/sync RPCs,
  budget tables).
- Deploy: `SUPABASE_DEPLOY_FUNCTION` slug `budget-api`, then
  `SUPABASE_UPDATE_A_FUNCTION` with `verify_jwt: false` (the function checks
  the user session itself on every call).
- Auth settings: `uri_allow_list` now includes
  `https://wvaughansc.github.io/planner/` and
  `https://wvaughansc.github.io/planner/*`.
