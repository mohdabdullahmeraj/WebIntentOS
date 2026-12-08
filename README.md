# WebIntentOS: intent-native web navigation (SNH-WD-05)

Users type a **goal** ("Why did payment 4512 fail? Refund the customer if it was our fault").
WebIntentOS turns it into a plan of typed actions, checks permissions, **drives the real app UI**,
verifies each change against fresh state, recovers from failures and records an auditable trail.
It is not a chatbot overlay: every step changes the actual application state, and every step can also be done by hand.

The demo app is **PayOps**, a payments/ops dashboard for a fictional store. All data is synthetic.

## Run it

```bash
cd D:\WebIntentOS\app
npm install
npm run dev        # http://localhost:3000
```

`npm run dev` uses `scripts/next.mjs`. On this PC, Windows Application Control blocks Next's native compiler,
so the launcher falls back to the WebAssembly compiler automatically. The first compile of each page is slower.

## Tests

With the dev server running: `npm run test:smoke`. It runs 101 API checks covering every action, the permission
rules, preconditions, verification, undo, failure switches and input validation. It resets the demo data before and after.

## Gemini API key

1. Get a free key at https://aistudio.google.com/apikey
2. Open `app/.env.local` and paste it after `GEMINI_API_KEY=`
3. Restart `npm run dev`. The **⚙ Demo** menu then shows "Gemini · gemini-3.5-flash".

Without a key, an **offline planner** (keyword templates) handles the demo goals, so the demo never dies.
Gemini plans are cached per goal, so a rate-limit on stage falls back to the cached plan.
Change the model with `GEMINI_MODEL=` in `.env.local`.

## How it works

```
Goal ─► Planner (Gemini, JSON) ─► Validator (zod + registry, 1 repair round) ─► Plan preview (flowchart)
     ─► Executor: for each step
          resolve $refs → check `if` → navigate/highlight UI → POST /api/execute
              server: policy → precondition → snapshot(before) → run → snapshot(after) → verify → audit
          needs_approval → pause for approval · error → retry ×2 w/ backoff → ask (retry/skip/stop)
          verify failed → roll back reversible steps
```

| Piece | File |
|---|---|
| Action registry (16 typed actions, risk, permissions, UI routes) | `src/lib/actions/registry.ts` |
| Action implementations, preconditions, verify, undo | `src/lib/server/impl.ts` |
| Policy engine (RBAC, ₹5,000 agent refund limit, external-email approval) | `src/lib/server/policy.ts` |
| Execution pipeline + audit + undo | `src/lib/server/execute.ts` |
| Planner prompt, repair loop, cache, offline templates | `src/lib/server/planner.ts` |
| Plan schema, `$ref` resolution, safe condition evaluator | `src/lib/plan.ts` |
| LLM adapter (swap providers here) | `src/lib/server/llm.ts` |
| Client executor + state | `src/lib/store.ts` |
| Command bar, run panel, plan flowchart | `src/components/` |
| JSON-file DB + deterministic seed | `src/lib/server/db.ts`, `seed.ts` (stored in `data/db.json`) |

Pages: Dashboard, Payments, Payment detail (logs, manual actions), Orders, Customers, Refunds,
Reports (charts, monthly reports, email outbox), **Audit trail** (before/after, approvals, undo, JSON export),
**Action console** (run any registry action by hand).

## Demo script (about 4 minutes)

Before presenting: **⚙ Demo → Reset demo data** (re-seeds "today's" failures), role = **Support agent**.

1. **"Why did payment 4512 fail? Refund the customer if it was our fault"**
   Shows the plan flowchart, then the app opens the payment, reads the logs and diagnoses GATEWAY_TIMEOUT (merchant side).
   The ₹7,499 refund exceeds the agent limit, so the **approval card** appears. Approve: refund verified, note added.
2. **"Investigate today's failed transactions"**: read-only, so it auto-runs, charts failures by cause and highlights the rows.
3. Turn on **⚙ Demo → Email service down**, then **"Prepare last month's report and email it to finance@payops.test"**.
   The email step retries twice and then asks Retry / Skip / Stop. Turn chaos off and click Retry: done.
4. Switch the role to **Viewer** and ask "Refund payment 4527": the step is **denied** by policy.
5. Open the **Audit trail**: every step with actor, approver, params, before/after; undo a note; export JSON.
6. Turn on **⚙ Demo → Customer-flag writes get lost**, then as manager: "Add a note to customer C007, then flag C007 for risk review".
   The flag fails verification and the note is **rolled back** automatically.
7. Open the **Action console**: "the AI can only do these 16 typed things."

Bulk goals work too: "Refund every debited customer whose payment failed today because of us"
plans a search plus a `forEach` refund step; one manager approval covers the whole batch.

Planning speed: Gemini calls take about 5-10s on the free tier (thinking level "low", 12s timeout per model, then fallback).
Repeated goals come from the plan cache instantly, so **run your demo goals once before presenting** to warm the cache.

Other goals: "Compare the top 3 products by refunds", "Retry payment 4533",
"Export failed payments from this month as CSV", "Flag customer C012 for risk review".
On a payment page: "Why did this payment fail?" / "Refund this payment" (uses page context).
