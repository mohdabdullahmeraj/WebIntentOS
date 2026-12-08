import type { Role } from "../types";
import { getAction } from "../actions/registry";
import { db } from "./db";

// POLICY ENGINE: plain rules, no AI. Evaluated at plan time (to warn early)
// and again at execution time (data may have changed).

export type Decision = "allow" | "needs_approval" | "deny";
export interface PolicyResult {
  decision: Decision;
  reason: string;
  rule: string;
}

export const AGENT_REFUND_LIMIT = 5000;
export const INTERNAL_DOMAIN = "@payops.test";

const ROLE_PERMS: Record<Role, string[]> = {
  viewer: ["read", "export"],
  agent: ["read", "export", "note:create", "refund:create", "payment:retry", "report:create", "report:email", "customer:flag"],
  manager: ["*"],
};

export const POLICY_RULES = [
  { rule: "viewer-readonly", text: "Viewers can only read, analyse and export." },
  { rule: "agent-refund-limit", text: `Agents can refund up to ₹${AGENT_REFUND_LIMIT.toLocaleString("en-IN")}; larger refunds need manager approval.` },
  { rule: "agent-flag-approval", text: "Agents need manager approval to flag a customer." },
  { rule: "external-email-approval", text: `Emailing outside ${INTERNAL_DOMAIN} needs manager approval (agents).` },
  { rule: "manager-all", text: "Managers can do everything." },
];

function refundAmount(params: Record<string, unknown>): number | null {
  if (typeof params.amount === "number") return params.amount;
  const p = db().payments.find((x) => x.id === String(params.paymentId));
  return p ? p.amount - p.refundedAmount : null;
}

export function evaluatePolicy(action: string, params: Record<string, unknown>, role: Role): PolicyResult {
  const def = getAction(action);
  if (!def) return { decision: "deny", reason: `Unknown action ${action}`, rule: "unknown" };
  const perms = ROLE_PERMS[role];
  const has = perms.includes("*") || perms.includes(def.permission);
  if (!has) {
    return { decision: "deny", reason: `Role "${role}" lacks permission "${def.permission}"`, rule: role === "viewer" ? "viewer-readonly" : "rbac" };
  }
  if (role === "manager") return { decision: "allow", reason: "Manager", rule: "manager-all" };

  if (action === "issueRefund") {
    const amt = refundAmount(params);
    if (amt !== null && amt > AGENT_REFUND_LIMIT) {
      return { decision: "needs_approval", reason: `Refund ₹${amt.toLocaleString("en-IN")} exceeds agent limit ₹${AGENT_REFUND_LIMIT.toLocaleString("en-IN")}`, rule: "agent-refund-limit" };
    }
  }
  if (action === "flagCustomer") {
    return { decision: "needs_approval", reason: "Flagging a customer requires a manager", rule: "agent-flag-approval" };
  }
  if (action === "emailReport") {
    const to = String(params.to ?? "");
    if (!to.toLowerCase().endsWith(INTERNAL_DOMAIN)) {
      return { decision: "needs_approval", reason: `${to} is outside ${INTERNAL_DOMAIN}`, rule: "external-email-approval" };
    }
  }
  return { decision: "allow", reason: `Role "${role}" has "${def.permission}"`, rule: "rbac" };
}
