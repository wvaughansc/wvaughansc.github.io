# Budget + Plaid setup checklist

The budget section is live on the page. It is safe to open now. It only shows
linked bank data after the steps below. No secret values go in this file, the
repo, or chat.

## What is already done

- Page: **Budget** section (editable categories with monthly amounts, linked
  accounts, transactions with a category picker, remembered merchants, and
  category picks). Code: `planner/budget.js`, `planner/budget-cats.js`,
  `planner/budget.css`, `planner/store.js`, `planner/index.html`.
- Server: Supabase Edge Function **budget-api** in project
  `kbxpguoqmksmeegyazzy`. Source copy: `work/budget-api.ts` in this chat.
  It has JWT check OFF and uses its own private key header instead.
- Database: `public.planner_plaid_items` and `public.planner_plaid_tx`
  (row-level security on, no public access). Bank access tokens live only in
  `planner_plaid_items`; the browser never receives them.
- Database: `public.planner_budget_config` (row-level security on, no public
  access). It holds the budget categories and merchant rules. Only the
  budget-api function reads and writes it, with the same budget key.

## 1. Plaid dashboard (once)

1. Sign up or sign in at https://dashboard.plaid.com/signup. Pick
   **Personal use** ("build something for fun") to get the free Trial plan
   (real data, up to 10 linked accounts).
2. Open **Developers -> Keys**. Copy the **Client ID** and the **Production
   secret** (use Sandbox keys only for testing).
3. Open **Developers -> API -> Allowed redirect URIs**. Add exactly:
   `https://wvaughansc.github.io/planner/`
   (no trailing slash after `planner`, no query string).

## 2. Budget key (made on the page)

1. Open the planner and scroll to **Budget**.
2. Tap **Make a key**. Copy the key (36 characters).
3. Tap **Save key** on the page. It stays on this device only.
4. Do the same key in step 3 below on every device that needs the budget.

## 3. Supabase function secrets (once)

Supabase dashboard -> project `kbxpguoqmksmeegyazzy` ->
**Project Settings -> Edge Functions -> Secrets** (or Edge Functions ->
Manage secrets). Add these names:

| Secret name       | Value                                            |
| ----------------- | ------------------------------------------------ |
| `BUDGET_KEY`      | the key made on the page (step 2)                |
| `PLAID_CLIENT_ID` | Plaid Client ID                                  |
| `PLAID_SECRET`    | Plaid secret for the environment you use         |
| `PLAID_ENV`       | `production` (or `sandbox` for test data)        |

Optional: `PLAID_REDIRECT_URI` if the page moves to a new address.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase; do
not change them.

## 4. Turn it on

1. Back on the Budget card, tap **Check again**.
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
6. Categories and rules save on the budget server with the same budget key.
   Every device with the key gets the same list. No new keys or accounts.
7. First run after this update: the page starts with the 11 default
   categories and keeps any monthly amounts already saved on this device.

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
- **Lock this device:** **Forget key on this device** clears the key and saved
  bank data from the browser. Linked banks stay on the server.
- **Key is wrong / lost:** make a new key on the page and change `BUDGET_KEY`
  in Supabase. The old key stops working.
- **Other check:** run `node work/test-budget-api.mjs` (mocked Plaid, 39
  checks) and `node work/test-budget-store.mjs` (37 checks) in the chat
  workspace.
- **Later upgrade:** the budget key is a shared private key, not a user
  sign-in. If you want a real email sign-in (Supabase Auth magic link) before
  sharing this page with anyone else, say so.

## Commands (for the record)

- SQL run: create `planner_plaid_items`, `planner_plaid_tx`,
  `planner_budget_config`, RLS on, revoke from `anon` and `authenticated`.
  Copy: `work/budget-config.sql`.
- Deploy: `SUPABASE_DEPLOY_FUNCTION` slug `budget-api`, then
  `SUPABASE_UPDATE_A_FUNCTION` with `verify_jwt: false`.
