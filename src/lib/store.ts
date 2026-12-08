"use client";

import { create } from "zustand";
import type { Role } from "./types";
import { getAction } from "./actions/registry";
import { evalCondition, resolveParams, resolveValue, type Step } from "./plan";

// Client-side state + the EXECUTOR. The executor walks the plan step by step:
// resolve refs → check condition → drive the UI → call server (policy → run → verify → audit)
// → handle approval / failure / recovery.

export type StepStatus = "pending" | "running" | "verified" | "skipped" | "failed" | "awaiting_approval" | "denied";

export interface StepState extends Step {
  status: StepStatus;
  summary?: string;
  error?: string;
  attempts: number;
  auditId?: string;
  output?: unknown;
  resolved?: Record<string, unknown>;
  approvedBy?: string;
}

export interface PlanInfo {
  intent: { summary: string; goalType?: string; entities?: Record<string, unknown> };
  clarification?: { question: string; options?: string[] } | null;
  source: string;
  model?: string;
  warnings: string[];
  policyPreview: Record<string, { decision: string; reason: string }>;
  llmError?: string;
}

export interface Pause {
  stepId: string;
  kind: "approval" | "error" | "denied";
  reason: string;
}

export type RunStatus = "planning" | "clarify" | "review" | "running" | "paused" | "done" | "failed" | "cancelled";

export interface Run {
  id: string;
  goal: string;
  path: string;
  role: Role;
  status: RunStatus;
  plan?: PlanInfo;
  steps: StepState[];
  pause?: Pause;
  startedAt: number;
  finishedAt?: number;
  outcome?: string;
  downloads: { filename: string; csv: string }[];
}

export interface Chart {
  title: string;
  rows: { label: string; value: number }[];
  metric: string;
}

type Decision = "approve" | "reject" | "retry" | "skip" | "stop";

interface State {
  role: Role;
  run: Run | null;
  history: Run[];
  highlight: string[];
  refreshKey: number;
  chart: Chart | null;
  panelOpen: boolean;
  panelTab: "plan" | "live" | "history";
  speed: number;
  navigate: (path: string) => void;
  setNavigate: (fn: (path: string) => void) => void;
  setRole: (r: Role) => void;
  setPanel: (open: boolean, tab?: State["panelTab"]) => void;
  setSpeed: (n: number) => void;
  refresh: () => void;
  setHighlight: (ids: string[]) => void;
  submitGoal: (goal: string, path: string) => Promise<void>;
  startRun: () => Promise<void>;
  decide: (d: Decision) => void;
  cancel: () => void;
}

let resolver: ((d: Decision) => void) | null = null;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rid = () => `RUN-${Date.now().toString(36).toUpperCase()}`;

export const useStore = create<State>((set, get) => {
  const patchRun = (fn: (r: Run) => Partial<Run>) => {
    const r = get().run;
    if (!r) return;
    set({ run: { ...r, ...fn(r) } });
  };
  const patchStep = (id: string, p: Partial<StepState>) =>
    patchRun((r) => ({ steps: r.steps.map((s) => (s.id === id ? { ...s, ...p } : s)) }));

  const waitDecision = (pause: Pause) =>
    new Promise<Decision>((res) => {
      patchRun(() => ({ status: "paused", pause }));
      set({ panelOpen: true, panelTab: "live" });
      resolver = (d) => {
        resolver = null;
        patchRun(() => ({ status: "running", pause: undefined }));
        res(d);
      };
    });

  async function callExec(run: Run, step: StepState, params: Record<string, unknown>, approvedBy?: string) {
    const res = await fetch("/api/execute", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ runId: run.id, stepId: step.id, goal: run.goal, action: step.action, params, role: get().role, approvedBy }),
    });
    return res.json();
  }

  function applyOutputToUI(step: StepState, output: any) {
    if (!output) return;
    if (output.chart && Array.isArray(output.rows)) {
      set({ chart: { title: output.title, metric: output.metric, rows: output.rows.map((r: any) => ({ label: r.label ?? r.name, value: r.value })) } });
    }
    if (Array.isArray(output.ids)) set({ highlight: output.ids.slice(0, 50) });
    if (step.action === "getCustomer" && output.id) get().navigate(`/customers/${output.id}`);
    if (output.csv && output.filename) patchRun((r) => ({ downloads: [...r.downloads, { filename: output.filename, csv: output.csv }] }));
  }

  async function rollback(run: Run) {
    const done = get().run!.steps.filter((s) => s.status === "verified" && s.auditId && getAction(s.action)?.reversible);
    for (const s of done.reverse()) {
      await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "undo", auditId: s.auditId, role: get().role }) });
      patchStep(s.id, { summary: `${s.summary} (rolled back)` });
    }
    void run;
  }

  async function driveUI(def: ReturnType<typeof getAction>, params: Record<string, unknown>) {
    try {
      const route = def?.uiRoute?.(def.params.parse(params) as never);
      if (route) get().navigate(route);
      const pid = (params.paymentId ?? params.id ?? params.customerId) as string | undefined;
      if (pid) set({ highlight: [String(pid)] });
    } catch {}
    await sleep(650 / get().speed);
  }

  type ExecOutcome = { kind: "verified" | "denied" | "skipped" | "failed" | "fatal"; summary: string; output?: unknown; auditId?: string };

  // One call to the server with the full recovery policy: approval (shared across a batch via ctx),
  // retry with backoff for transient errors, rollback on failed verification, then ask the human.
  async function execWithRecovery(step: StepState, params: Record<string, unknown>, ctx: { approvedBy?: string }, stepId: string): Promise<ExecOutcome> {
    let attempts = 0;
    for (;;) {
      attempts++;
      patchStep(step.id, { attempts, status: "running" });
      const r = await callExec(get().run!, { ...step, id: stepId }, params, ctx.approvedBy);
      if (r.status === "verified") return { kind: "verified", summary: r.summary, output: r.output, auditId: r.auditId };
      if (r.status === "needs_approval") {
        patchStep(step.id, { status: "awaiting_approval", summary: r.summary });
        const d = await waitDecision({ stepId: step.id, kind: "approval", reason: step.forEach ? `${r.summary}. Approval covers every item in this batch.` : r.summary });
        if (d === "approve") { ctx.approvedBy = "manager (demo approval)"; attempts--; continue; }
        return { kind: "denied", summary: `Rejected by approver: ${r.summary}` };
      }
      if (r.status === "denied") return { kind: "denied", summary: r.summary };
      if (r.status === "precondition_failed") return { kind: "skipped", summary: r.summary };
      if (r.status === "invalid") return { kind: "failed", summary: `${r.summary}${r.error ? `: ${r.error}` : ""}` };
      if (r.status === "error" && r.retryable && attempts < 3) {
        patchStep(step.id, { summary: `${r.summary}; retrying (${attempts}/2)…`, error: r.summary });
        await sleep((800 * 2 ** (attempts - 1)) / get().speed);
        continue;
      }
      if (r.status === "verify_failed") {
        await rollback(get().run!);
        return { kind: "fatal", summary: `${r.summary} (earlier reversible steps rolled back)` };
      }
      // Hard error, or retries exhausted: ask the human.
      patchStep(step.id, { status: "failed", summary: r.summary, error: r.error ?? r.status });
      const d = await waitDecision({ stepId: step.id, kind: "error", reason: `${r.summary}${r.retryable ? " (still failing after 2 retries)" : ""}` });
      if (d === "retry") { attempts = 0; continue; }
      if (d === "skip") return { kind: "skipped", summary: `Skipped by user after error: ${r.summary}` };
      return { kind: "fatal", summary: r.summary };
    }
  }

  return {
    role: "agent",
    run: null,
    history: [],
    highlight: [],
    refreshKey: 0,
    chart: null,
    panelOpen: false,
    panelTab: "plan",
    speed: 1,
    navigate: () => {},
    setNavigate: (fn) => set({ navigate: fn }),
    setRole: (role) => {
      set({ role });
      try { localStorage.setItem("role", role); } catch {}
    },
    setPanel: (panelOpen, tab) => set({ panelOpen, ...(tab ? { panelTab: tab } : {}) }),
    setSpeed: (speed) => set({ speed }),
    refresh: () => set({ refreshKey: get().refreshKey + 1 }),
    setHighlight: (highlight) => set({ highlight }),

    submitGoal: async (goal, path) => {
      const prev = get().run;
      if (prev && (prev.status === "running" || prev.status === "paused")) return;
      if (prev) set({ history: [prev, ...get().history].slice(0, 30) });
      const run: Run = { id: rid(), goal, path, role: get().role, status: "planning", steps: [], startedAt: Date.now(), downloads: [] };
      set({ run, panelOpen: true, panelTab: "plan", highlight: [] });
      try {
        const res = await fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ goal, path, role: get().role }) });
        const p = await res.json();
        if (p.error) throw new Error(p.error);
        const steps: StepState[] = (p.steps ?? []).map((s: Step) => ({ ...s, status: "pending", attempts: 0 }));
        const plan: PlanInfo = { intent: p.intent, clarification: p.clarification, source: p.source, model: p.model, warnings: p.warnings ?? [], policyPreview: p.policyPreview ?? {}, llmError: p.llmError };
        if (p.clarification || !steps.length) {
          patchRun(() => ({ plan, steps, status: "clarify" }));
          return;
        }
        patchRun(() => ({ plan, steps, status: "review" }));
        // Auto-run plans that only read/analyse; anything that writes waits for the user to approve the plan.
        const safe = steps.every((s) => getAction(s.action)?.risk === "low" && getAction(s.action)?.group !== "write");
        if (safe) await get().startRun();
      } catch (e) {
        patchRun(() => ({ status: "failed", outcome: `Planning failed: ${(e as Error).message}` }));
      }
    },

    startRun: async () => {
      const run = get().run;
      if (!run || run.status !== "review") return;
      patchRun(() => ({ status: "running" }));
      set({ panelTab: "live" });
      const outputs: Record<string, unknown> = {};
      let fatal = false;

      for (const s0 of run.steps) {
        if (get().run?.status === "cancelled") return;
        const step = get().run!.steps.find((s) => s.id === s0.id)!;
        const def = getAction(step.action);

        // Dependencies
        const badDep = (step.dependsOn ?? []).find((d) => {
          const ds = get().run!.steps.find((s) => s.id === d);
          return ds && ["failed", "denied"].includes(ds.status);
        });
        if (fatal || badDep) {
          patchStep(step.id, { status: "skipped", summary: fatal ? "Skipped: run stopped" : `Skipped: depends on ${badDep}, which did not complete` });
          continue;
        }
        // forEach: run the step once per item of an earlier output.
        if (step.forEach) {
          const raw = resolveValue(step.forEach, outputs);
          const items = (Array.isArray(raw) ? raw : []).slice(0, 25);
          if (!items.length) {
            patchStep(step.id, { status: "skipped", summary: "Nothing to do: the list is empty" });
            continue;
          }
          const results: unknown[] = [];
          let done = 0, skipped = 0, failedN = 0;
          const ctx: { approvedBy?: string } = {};
          for (let i = 0; i < items.length; i++) {
            if (get().run?.status === "cancelled") return;
            const scope = { ...outputs, item: items[i] };
            const itemLabel = typeof items[i] === "object" && items[i] ? String((items[i] as any).id ?? i + 1) : String(items[i]);
            if (step.if) {
              let ok = false;
              try { ok = evalCondition(step.if, scope); } catch { ok = false; }
              if (!ok) { skipped++; results.push({ item: itemLabel, status: "skipped", summary: "condition not met" }); continue; }
            }
            const params = resolveParams(step.params, scope);
            patchStep(step.id, { status: "running", resolved: params, summary: `Item ${i + 1}/${items.length} (${itemLabel})…` });
            await driveUI(def, params);
            const res = await execWithRecovery(step, params, ctx, `${step.id}[${i}]`);
            results.push({ item: itemLabel, status: res.kind, summary: res.summary });
            if (res.kind === "verified") { done++; applyOutputToUI(step, res.output); get().refresh(); }
            else if (res.kind === "skipped") skipped++;
            else failedN++;
            if (res.kind === "fatal" || res.kind === "denied") { fatal = res.kind === "fatal"; if (res.kind === "denied") break; }
            if (fatal) break;
          }
          outputs[step.id] = { count: done, results };
          patchStep(step.id, {
            status: done ? "verified" : failedN ? "failed" : "skipped",
            summary: `${done}/${items.length} done${skipped ? `, ${skipped} skipped` : ""}${failedN ? `, ${failedN} failed/denied` : ""}`,
            output: { results },
            approvedBy: ctx.approvedBy,
          });
          continue;
        }

        // Condition
        if (step.if) {
          let ok = false;
          try { ok = evalCondition(step.if, outputs); } catch { ok = false; }
          if (!ok) {
            patchStep(step.id, { status: "skipped", summary: `Condition not met: ${step.if.replace(/\$(s\d+)\.output\./g, "$1.")}` });
            continue;
          }
        }
        const params = resolveParams(step.params, outputs);
        patchStep(step.id, { status: "running", resolved: params });
        await driveUI(def, params);

        if (def?.clientOnly) {
          patchStep(step.id, { status: "verified", summary: `Opened ${String(params.page)}`, attempts: 1 });
          outputs[step.id] = params;
          continue;
        }

        const ctx: { approvedBy?: string } = {};
        const res = await execWithRecovery(step, params, ctx, step.id);
        if (res.kind === "verified") {
          outputs[step.id] = res.output;
          patchStep(step.id, { status: "verified", summary: res.summary, output: res.output, auditId: res.auditId, approvedBy: ctx.approvedBy, error: undefined });
          applyOutputToUI(step, res.output);
          get().refresh();
        } else if (res.kind === "denied") {
          patchStep(step.id, { status: "denied", summary: res.summary });
        } else if (res.kind === "skipped") {
          patchStep(step.id, { status: "skipped", summary: res.summary });
        } else {
          patchStep(step.id, { status: "failed", summary: res.summary });
          if (res.kind === "fatal") fatal = true;
        }
      }

      const final = get().run!;
      if (final.status === "cancelled") return;
      const v = final.steps.filter((s) => s.status === "verified").length;
      const failed = final.steps.filter((s) => ["failed", "denied"].includes(s.status)).length;
      const skipped = final.steps.filter((s) => s.status === "skipped").length;
      const outcome = `${v} step(s) verified${skipped ? `, ${skipped} skipped` : ""}${failed ? `, ${failed} failed/denied` : ""}.`;
      patchRun(() => ({ status: failed && !v ? "failed" : "done", finishedAt: Date.now(), outcome }));
      get().refresh();
    },

    decide: (d) => resolver?.(d),
    cancel: () => {
      const r = get().run;
      if (!r) return;
      if (resolver) resolver("stop");
      patchRun(() => ({ status: "cancelled", finishedAt: Date.now(), outcome: "Cancelled by user" }));
    },
  };
});

export function inr(n: number | undefined | null) {
  return `₹${Math.round(Number(n ?? 0)).toLocaleString("en-IN")}`;
}
