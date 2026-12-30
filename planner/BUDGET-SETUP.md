# Budget + Plaid setup checklist

The budget section is live on the page. It is safe to open now. It only shows
linked bank data after the steps below. No secret values go in this file, the
repo, or chat.

## What is already done

- Page: **Budget** section (monthly limits, linked accounts, transactions,
  category picks). Code: `planner/budget.js`, `planner/budget.css`,
  `planner/store.js`, `planner/index.html`.
- Server: Supabase Edge Function **budget-api** in project
  `kbxpguoqmksmeegyazzy`. Source copy: `work/budget-api.ts` in this chat.
  It has JWT check OFF and uses its own private key header instead.
- Database: `public.planner_plaid_items` and `public.planner_plaid_tx`
  (row-level security on, no public access). Bank access tokens live only in
  `planner_plaid_items`; the browser never receives them.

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
- **Other check:** run `node work/test-budget-api.mjs` (mocked Plaid, 30
  checks) and `node work/test-budget-store.mjs` in the chat workspace.
- **Later upgrade:** the budget key is a shared private key, not a user
  sign-in. If you want a real email sign-in (Supabase Auth magic link) before
  sharing this page with anyone else, say so.

## Commands (for the record)

- SQL run: create `planner_plaid_items`, `planner_plaid_tx`, RLS on, revoke
  from `anon` and `authenticated`.
- Deploy: `SUPABASE_DEPLOY_FUNCTION` slug `budget-api`, then
  `SUPABASE_UPDATE_A_FUNCTION` with `verify_jwt: false`.
