import type { AuditEvent, Role } from "../types";
import { getAction } from "../actions/registry";
import { db, nextId, persist } from "./db";
import { ActionError, IMPL } from "./impl";
import { evaluatePolicy } from "./policy";

export interface ExecRequest {
  runId: string;
  stepId: string;
  goal?: string;
  action: string;
  params: Record<string, unknown>;
  role: Role;
  approvedBy?: string;
}

export type ExecStatus = "verified" | "needs_approval" | "denied" | "precondition_failed" | "error" | "verify_failed" | "invalid";

export interface ExecResult {
  status: ExecStatus;
  output?: unknown;
  summary: string;
  error?: string;
  retryable?: boolean;
  auditId?: string;
  policy?: { decision: string; reason: string; rule: string };
  params?: Record<string, unknown>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function audit(e: Omit<AuditEvent, "id" | "ts" | "undone">): AuditEvent {
  const ev: AuditEvent = { ...e, id: nextId("audit", "EV-", 4), ts: new Date().toISOString(), undone: false };
  db().audit.unshift(ev);
  return ev;
}

export async function execute(req: ExecRequest): Promise<ExecResult> {
  const t0 = Date.now();
  const def = getAction(req.action);
  if (!def || def.clientOnly || !IMPL[req.action]) {
    return { status: "invalid", summary: `Unknown or client-only action "${req.action}"` };
  }
  const parsed = def.params.safeParse(req.params ?? {});
  if (!parsed.success) {
    return { status: "invalid", summary: "Invalid parameters", error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  }
  const params = parsed.data as Record<string, unknown>;
  const base = { runId: req.runId, stepId: req.stepId, goal: req.goal, action: req.action, params, actor: req.role, approvedBy: req.approvedBy, reversible: def.reversible };

  if (db().chaos.slowNetwork) await sleep(1500);

  // 1. Policy (re-checked at execution time)
  const policy = evaluatePolicy(req.action, params, req.role);
  if (policy.decision === "deny") {
    const ev = audit({ ...base, kind: "denied", status: "denied", summary: policy.reason, durationMs: Date.now() - t0 });
    persist();
    return { status: "denied", summary: policy.reason, policy, auditId: ev.id, params };
  }
  if (policy.decision === "needs_approval" && !req.approvedBy) {
    const ev = audit({ ...base, kind: "approval_required", status: "awaiting_approval", summary: policy.reason, durationMs: Date.now() - t0 });
    persist();
    return { status: "needs_approval", summary: policy.reason, policy, auditId: ev.id, params };
  }

  const impl = IMPL[req.action];
  try {
    // 2. Preconditions
    const pre = impl.precondition?.(params);
    if (pre) {
      const ev = audit({ ...base, kind: "precondition_failed", status: "skipped", summary: pre, durationMs: Date.now() - t0 });
      persist();
      return { status: "precondition_failed", summary: pre, auditId: ev.id, policy, params };
    }
    // 3. Run with before/after snapshots
    const before = impl.snapshot?.(params);
    const { output, summary } = impl.run(params, { role: req.role, approvedBy: req.approvedBy });
    // Chaos "lost write": the write silently doesn't stick (simulated by undoing it), so verification must catch it.
    if (db().chaos.lostWrite && req.action === "flagCustomer" && impl.undo) impl.undo(params, output);
    const after = impl.snapshot?.(params);
    // 4. Verify against fresh state
    const ok = impl.verify ? impl.verify(params, output) : true;
    const slim = output && typeof output === "object" && "csv" in output ? { ...(output as object), csv: "[omitted]" } : output;
    const ev = audit({ ...base, kind: "action", status: ok ? "verified" : "verify_failed", summary: ok ? summary : `Verification failed: "${summary}" did not stick`, before, after, output: slim, durationMs: Date.now() - t0 });
    persist();
    if (!ok) return { status: "verify_failed", summary: `Verification failed after ${req.action}`, output, auditId: ev.id, policy, params };
    return { status: "verified", output, summary, auditId: ev.id, policy, params };
  } catch (e) {
    const err = e instanceof ActionError ? e : new ActionError(String((e as Error)?.message ?? e));
    const ev = audit({ ...base, kind: "error", status: "error", summary: err.message, error: err.code, durationMs: Date.now() - t0 });
    persist();
    return { status: "error", summary: err.message, error: err.code, retryable: err.retryable, auditId: ev.id, policy, params };
  }
}

export function undo(auditId: string, role: Role): ExecResult {
  const d = db();
  const ev = d.audit.find((e) => e.id === auditId);
  if (!ev) return { status: "invalid", summary: `Audit event ${auditId} not found` };
  if (ev.kind !== "action" || ev.status !== "verified") return { status: "invalid", summary: "Only verified actions can be undone" };
  if (!ev.reversible || !IMPL[ev.action]?.undo) return { status: "invalid", summary: `${ev.action} is not reversible` };
  if (ev.undone) return { status: "invalid", summary: "Already undone" };
  if (role === "viewer") return { status: "denied", summary: "Viewers cannot undo actions" };
  const msg = IMPL[ev.action].undo!(ev.params, ev.output);
  ev.undone = true;
  const u = audit({ runId: ev.runId, stepId: ev.stepId, kind: "undo", action: ev.action, params: ev.params, actor: role, status: "verified", summary: `Undo ${ev.id}: ${msg}`, durationMs: 0, reversible: false });
  persist();
  return { status: "verified", summary: u.summary, auditId: u.id };
}
