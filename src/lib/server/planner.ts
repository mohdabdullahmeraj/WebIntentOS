import type { Role } from "../types";
import { ACTIONS, ACTION_NAMES } from "../actions/registry";
import { PlanResponseSchema, validateSteps, type PlanResponse } from "../plan";
import { db, persist } from "./db";
import { generateJSON, lastModelUsed, llmConfigured } from "./llm";
import { evaluatePolicy, POLICY_RULES } from "./policy";

export interface PlanContext {
  path?: string;
  role: Role;
}

export interface PlanResult extends PlanResponse {
  source: "gemini" | "gemini-repaired" | "cache" | "offline";
  model?: string;
  warnings: string[];
  policyPreview: Record<string, { decision: string; reason: string }>;
  llmError?: string;
}

function systemPrompt() {
  const actions = ACTION_NAMES.map((n) => {
    const a = ACTIONS[n];
    return `- ${n} ${a.paramsDoc}\n    ${a.description} [risk:${a.risk}${a.reversible ? ", reversible" : ""}]`;
  }).join("\n");
  return `You are the planning engine of WebIntentOS, an intent-native operations app for "PayOps", an Indian e-commerce store's payments dashboard.
Turn the user's goal into a short, valid plan of ACTIONS that manipulate the real app. You are NOT a chatbot: never answer in prose; only plan.

AVAILABLE ACTIONS (use ONLY these, with ONLY these params):
${actions}

DATA FACTS
- Payment ids are numbers like "4512" (range 4301-4600). Order ids look like "O1212". Customer ids look like "C007". Product ids "P01".."P30".
- Failure codes: INSUFFICIENT_FUNDS, CARD_DECLINED (customer side), BANK_DOWN (bank side, retryable), GATEWAY_TIMEOUT, WEBHOOK_MISMATCH (merchant side: customer was debited, so refundable).
- Internal email domain is @payops.test. Finance team: finance@payops.test. Managers: ops-lead@payops.test.
- Currency is INR.

POLICIES (enforced automatically by the system at run time; do NOT avoid valid actions because of them, the system will ask for approval):
${POLICY_RULES.map((r) => `- ${r.text}`).join("\n")}

PLANNING RULES
1. Read before you write: fetch/diagnose before refunding, retrying or flagging.
2. Never invent ids. If the goal needs an id/recipient that is not in the goal or context, return a clarification instead of steps.
3. Pass data between steps with references: "$s1.output.amount" as a whole value, or "{{s3.output.cause}}" inside text.
   Known outputs: getPayment → {id, amount, status, failureCode, debited, refundable, customerId, orderId}; diagnoseFailure → {cause, side, debited, refundable, refundableAmount, recommendation}; searchPayments → {count, ids, payments}; generateReport → {reportId}; getCustomer → {id, name, flagged}.
4. Conditional steps use "if", e.g. "$s3.output.side == 'merchant' && $s3.output.refundable == true". Supported operators: == != > < >= <= && ||.
5. BULK work ("all", "every", "each"): first search with filters (e.g. searchPayments {side: "merchant", debited: true, dateRange: "today"}),
   then ONE step with "forEach": "$s1.output.payments" and params using "$item.id" (or "$item" for plain id lists like "$s1.output.ids").
   "if" on a forEach step is checked per item and may use "$item.<field>". Never pass a whole list into a single-id param.
6. dateRange must be one of: today, yesterday, last_7_days, last_30_days, this_month, last_month, all, or YYYY-MM. Never a full date.
7. Keep plans minimal (1-8 steps). Step ids are s1, s2, ... in execution order. Add "dependsOn" for steps that use earlier outputs.
8. Every step gets a short "why" (max 12 words), written for the user.
9. Charts: queryMetrics and compareProducts results are shown as charts automatically.
10. "this payment"/"this customer" refer to the id in the current page context.
11. If the goal is not about this app at all, return a clarification explaining what you can do.

OUTPUT: a single JSON object, no markdown:
{"intent":{"summary":"<one line restating the goal>","goalType":"<snake_case>","entities":{...}},
 "clarification": null | {"question":"...","options":["...","..."]},
 "steps":[{"id":"s1","action":"...","params":{...},"dependsOn":["..."],"if":"...","forEach":"(optional)","why":"..."}]}`;
}

function userPrompt(goal: string, ctx: PlanContext) {
  const m = ctx.path?.match(/^\/(payments|customers)\/([^/?]+)/);
  return JSON.stringify({
    goal,
    context: {
      today: new Date().toLocaleDateString("en-CA"), // local YYYY-MM-DD
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      currentPage: ctx.path ?? "/",
      selected: m ? { type: m[1].slice(0, -1), id: m[2] } : null,
      userRole: ctx.role,
    },
  });
}

function policyPreview(steps: PlanResponse["steps"], role: Role) {
  const out: PlanResult["policyPreview"] = {};
  for (const s of steps) {
    const p = evaluatePolicy(s.action, Object.fromEntries(Object.entries(s.params).filter(([, v]) => typeof v !== "string" || !/\$(s\d|item)|\{\{/.test(v))), role);
    out[s.id] = { decision: p.decision, reason: p.reason };
  }
  return out;
}

const cacheKey = (goal: string, ctx: PlanContext) => `${goal.trim().toLowerCase().replace(/\s+/g, " ")}|${ctx.path ?? "/"}`;

export async function plan(goal: string, ctx: PlanContext): Promise<PlanResult> {
  const warnings: string[] = [];
  let llmError: string | undefined;

  // Exact repeat of a goal that planned fine before: reuse it instantly (also saves free-tier quota).
  const hit = db().planCache[cacheKey(goal, ctx)];
  if (hit) {
    const c = PlanResponseSchema.safeParse(hit);
    if (c.success && !validateSteps(c.data.steps).length) {
      return { ...c.data, source: "cache", warnings, policyPreview: policyPreview(c.data.steps, ctx.role) };
    }
  }

  if (llmConfigured()) {
    try {
      const system = systemPrompt();
      const user = userPrompt(goal, ctx);
      let raw = await generateJSON(system, user);
      let parsed = PlanResponseSchema.safeParse(raw);
      let errors = parsed.success ? validateSteps(parsed.data.steps) : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
      let source: PlanResult["source"] = "gemini";
      if (errors.length) {
        // One repair round: show the model its own mistakes.
        raw = await generateJSON(system, `${user}\n\nYour previous plan was INVALID:\n${JSON.stringify(raw)}\nErrors:\n- ${errors.join("\n- ")}\nReturn a corrected JSON plan.`);
        parsed = PlanResponseSchema.safeParse(raw);
        errors = parsed.success ? validateSteps(parsed.data.steps) : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
        source = "gemini-repaired";
      }
      if (parsed.success && !errors.length) {
        const result: PlanResult = { ...parsed.data, source, model: lastModelUsed, warnings, policyPreview: policyPreview(parsed.data.steps, ctx.role) };
        if (!result.clarification && result.steps.length) {
          db().planCache[cacheKey(goal, ctx)] = { intent: result.intent, steps: result.steps, clarification: null };
          persist();
        }
        return result;
      }
      llmError = `Plan invalid after repair: ${errors.slice(0, 3).join("; ")}`;
    } catch (e) {
      llmError = String((e as Error)?.message ?? e).slice(0, 300);
    }
    warnings.push(`${friendlyLlmError(llmError)} Used the fallback planner.`);
  } else {
    warnings.push("GEMINI_API_KEY not set; using the offline planner (handles the demo goals only).");
  }

  const cached = db().planCache[cacheKey(goal, ctx)];
  if (cached) {
    const c = PlanResponseSchema.parse(cached);
    return { ...c, source: "cache", warnings, llmError, policyPreview: policyPreview(c.steps, ctx.role) };
  }
  const off = offlinePlan(goal, ctx);
  return { ...off, source: "offline", warnings, llmError, policyPreview: policyPreview(off.steps, ctx.role) };
}

function friendlyLlmError(e?: string) {
  const m = e ?? "";
  if (/503|UNAVAILABLE|overloaded|high demand/i.test(m)) return "Gemini is busy right now (503).";
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(m)) return "Gemini free-tier limit reached (429).";
  if (/timed? ?out|abort/i.test(m)) return "Gemini took too long to answer.";
  if (/404|NOT_FOUND/.test(m)) return "Gemini model not available for this key.";
  if (/API key|401|403|PERMISSION/i.test(m)) return "Gemini rejected the API key.";
  if (/invalid after repair/i.test(m)) return "Gemini returned an invalid plan twice.";
  return "Gemini is unavailable.";
}

// ---------------- Offline planner (keyword templates) ----------------
// Keeps the demo alive without an API key or when the free tier is rate-limited.

export function offlinePlan(goal: string, ctx: PlanContext): PlanResponse {
  const g = goal.toLowerCase();
  const sel = ctx.path?.match(/^\/payments\/(\d+)/)?.[1];
  const payId = g.match(/(?:payment|txn|transaction|#)\s*#?\s*(\d{4})/)?.[1] ?? g.match(/\b(4[3-6]\d\d)\b/)?.[1] ?? (/(this|current) (payment|one)/.test(g) ? sel : undefined);
  const email = goal.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0];
  const range = /last month/.test(g) ? "last_month" : /this month/.test(g) ? "this_month" : /today/.test(g) ? "today" : /week|7 days/.test(g) ? "last_7_days" : undefined;
  const custId = goal.match(/\bC\d{3}\b/i)?.[0]?.toUpperCase();

  if (payId && /(why|investigat|diagnos|root cause|what happened)/.test(g)) {
    const steps: PlanResponse["steps"] = [
      { id: "s1", action: "getPayment", params: { paymentId: payId }, why: "Open the payment" },
      { id: "s2", action: "getGatewayLogs", params: { paymentId: payId }, dependsOn: ["s1"], why: "Read what the gateway recorded" },
      { id: "s3", action: "diagnoseFailure", params: { paymentId: payId }, dependsOn: ["s2"], why: "Find the root cause from the logs" },
    ];
    if (/refund/.test(g)) {
      steps.push({ id: "s4", action: "issueRefund", params: { paymentId: payId, reason: "Merchant-side failure: {{s3.output.cause}}" }, dependsOn: ["s3"], if: "$s3.output.side == 'merchant' && $s3.output.refundable == true", why: "Refund only if the failure was our fault" });
      steps.push({ id: "s5", action: "addNote", params: { entity: "payment", id: payId, text: "Investigated via WebIntentOS: {{s3.output.explanation}}" }, dependsOn: ["s3"], why: "Record the finding on the payment" });
    }
    return { intent: { summary: `Investigate why payment #${payId} failed${/refund/.test(g) ? " and refund if merchant-side" : ""}`, goalType: "investigate_payment", entities: { paymentId: payId } }, clarification: null, steps };
  }
  if (/refund/.test(g)) {
    if (!payId) return { intent: { summary: "Refund a payment", goalType: "refund" }, clarification: { question: "Which payment should I refund?", options: ["Refund payment 4512", "Refund payment 4527"] }, steps: [] };
    const amount = Number(g.match(/(?:₹|rs\.?|inr)\s*([\d,]+)/)?.[1]?.replace(/,/g, "")) || undefined;
    return {
      intent: { summary: `Refund payment #${payId}${amount ? ` (₹${amount})` : ""}`, goalType: "refund", entities: { paymentId: payId } },
      clarification: null,
      steps: [
        { id: "s1", action: "getPayment", params: { paymentId: payId }, why: "Check the payment and refundable amount" },
        { id: "s2", action: "issueRefund", params: { paymentId: payId, ...(amount ? { amount } : {}), reason: "Requested via WebIntentOS" }, dependsOn: ["s1"], if: "$s1.output.refundable > 0", why: "Issue the refund" },
      ],
    };
  }
  if (payId && /retry/.test(g)) {
    return { intent: { summary: `Retry payment #${payId}`, goalType: "retry" }, clarification: null, steps: [
      { id: "s1", action: "diagnoseFailure", params: { paymentId: payId }, why: "Make sure a retry is safe" },
      { id: "s2", action: "retryPayment", params: { paymentId: payId }, dependsOn: ["s1"], if: "$s1.output.debited == false", why: "Retry only if the customer wasn't debited" },
    ] };
  }
  if (/(compare|top|best|worst|most).*product|product.*(compare|refund|revenue)/.test(g)) {
    const metric = /refund/.test(g) ? "refunds" : /unit|sold/.test(g) ? "units" : "revenue";
    const top = Number(g.match(/top\s*(\d+)/)?.[1]) || 3;
    return { intent: { summary: `Compare the top ${top} products by ${metric}${range ? ` (${range})` : ""}`, goalType: "compare_products" }, clarification: null, steps: [
      { id: "s1", action: "compareProducts", params: { metric, top, ...(range ? { dateRange: range } : {}) }, why: "Rank products and chart them" },
    ] };
  }
  if (/report/.test(g)) {
    const steps: PlanResponse["steps"] = [{ id: "s1", action: "generateReport", params: { month: range === "this_month" ? "this_month" : "last_month" }, why: "Build the monthly report" }];
    if (/email|send|mail/.test(g)) {
      if (!email) return { intent: { summary: "Generate and email a report", goalType: "report_email" }, clarification: { question: "Who should receive the report?", options: ["finance@payops.test", "ops-lead@payops.test"] }, steps: [] };
      steps.push({ id: "s2", action: "emailReport", params: { reportId: "$s1.output.reportId", to: email }, dependsOn: ["s1"], why: `Send it to ${email}` });
    }
    return { intent: { summary: `Prepare ${range === "this_month" ? "this" : "last"} month's report${email ? ` and email it to ${email}` : ""}`, goalType: "report" }, clarification: null, steps };
  }
  if (/(fail|declin)/.test(g)) {
    return { intent: { summary: `Investigate failed payments${range ? ` (${range.replace(/_/g, " ")})` : ""}`, goalType: "investigate_failures" }, clarification: null, steps: [
      { id: "s1", action: "queryMetrics", params: { metric: "failed_payments", groupBy: "failureCode", dateRange: range ?? "today" }, why: "Group failures by root cause (chart)" },
      { id: "s2", action: "searchPayments", params: { status: "failed", dateRange: range ?? "today" }, why: "List and highlight the failed payments" },
    ] };
  }
  if (/export|csv|download/.test(g)) {
    const source = /order/.test(g) ? "orders" : /refund/.test(g) ? "refunds" : "payments";
    return { intent: { summary: `Export ${source} as CSV`, goalType: "export" }, clarification: null, steps: [
      { id: "s1", action: "exportCSV", params: { source, ...(range ? { dateRange: range } : {}) }, why: "Create the CSV file" },
    ] };
  }
  if (custId || /customer/.test(g)) {
    if (!custId) return { intent: { summary: "Look up a customer", goalType: "customer" }, clarification: { question: "Which customer (id like C007)?", options: ["C007", "C012"] }, steps: [] };
    const steps: PlanResponse["steps"] = [{ id: "s1", action: "getCustomer", params: { customerId: custId }, why: "Open the customer" }];
    if (/flag/.test(g)) steps.push({ id: "s2", action: "flagCustomer", params: { customerId: custId, reason: "Flagged via WebIntentOS" }, dependsOn: ["s1"], if: "$s1.output.flagged == false", why: "Flag for risk review" });
    steps.push({ id: `s${steps.length + 1}`, action: "searchPayments", params: { customerId: custId }, why: "Show their payments" });
    return { intent: { summary: `Review customer ${custId}`, goalType: "customer" }, clarification: null, steps };
  }
  if (/revenue|sales/.test(g)) {
    return { intent: { summary: "Show revenue trend", goalType: "metrics" }, clarification: null, steps: [
      { id: "s1", action: "queryMetrics", params: { metric: "revenue", groupBy: /method/.test(g) ? "method" : /category/.test(g) ? "category" : "day", dateRange: range ?? "last_30_days" }, why: "Aggregate revenue and chart it" },
    ] };
  }
  return {
    intent: { summary: "Unrecognised goal (offline planner)", goalType: "unknown" },
    clarification: { question: "The offline planner only understands the demo goals. Add GEMINI_API_KEY for free-form goals, or try one of these:", options: ["Why did payment 4512 fail? Refund if it was our fault", "Investigate today's failed transactions", "Compare the top 3 products by refunds", "Prepare last month's report and email it to finance@payops.test"] },
    steps: [],
  };
}
