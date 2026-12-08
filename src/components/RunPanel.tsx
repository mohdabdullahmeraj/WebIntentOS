"use client";

import {
  ArrowRight, Ban, Check, CircleCheck, CircleDashed, CircleHelp, CircleX, Download, Loader, Lock, Play, RotateCcw, Square, TriangleAlert, X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getAction } from "@/lib/actions/registry";
import { useStore, type Run, type StepState } from "@/lib/store";
import { Badge } from "./ui";
import PlanGraph from "./PlanGraph";

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  return <span className="ml-auto tabular-nums text-xs text-muted">{Math.max(0, Math.floor((now - since) / 1000))}s</span>;
}

function download(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const STEP_ICON = {
  pending: <CircleDashed size={18} className="text-muted" />,
  running: <Loader size={18} className="animate-spin text-brand" />,
  verified: <CircleCheck size={18} className="text-emerald-600" />,
  skipped: <RotateCcw size={18} className="text-muted" />,
  failed: <CircleX size={18} className="text-rose-600" />,
  denied: <Ban size={18} className="text-rose-600" />,
  awaiting_approval: <Lock size={18} className="text-brand" />,
};

const pill = "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium";

function StepRow({ s, policy }: { s: StepState; policy?: { decision: string; reason: string } }) {
  const def = getAction(s.action);
  return (
    <li className={`rounded-2xl px-3.5 py-3 ${s.status === "running" ? "bg-brand-soft" : "bg-card"}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0">{STEP_ICON[s.status]}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium text-ink">{def?.label ?? s.action}</span>
            <span className="font-mono text-[11px] text-muted">{s.id}</span>
            {def && def.risk !== "low" && <Badge tone={def.risk === "high" ? "failed" : "pending"}>{def.risk} risk</Badge>}
            {policy?.decision === "needs_approval" && s.status === "pending" && <Badge tone="pending">needs approval</Badge>}
            {policy?.decision === "deny" && s.status === "pending" && <Badge tone="denied">will be denied</Badge>}
          </div>
          {s.why && <div className="mt-0.5 text-xs text-muted">{s.why}</div>}
          {s.if && <div className="mt-1 font-mono text-[11px] text-amber-700">if {s.if.replace(/\$(s\d+)\.output\./g, "$1.")}</div>}
          {s.summary && <div className={`mt-1.5 text-[13px] ${s.status === "failed" || s.status === "denied" ? "text-rose-600" : "text-ink-2"}`}>{s.summary}</div>}
          {s.approvedBy && <div className="mt-1 text-[11px] text-amber-700">Approved by {s.approvedBy}</div>}
          {s.attempts > 1 && <div className="text-[11px] text-muted">Attempts: {s.attempts}</div>}
          <details className="mt-1.5">
            <summary className="cursor-pointer text-[11px] text-muted hover:text-ink">params{s.output ? " / output" : ""}</summary>
            <pre className="mt-1 max-h-40 overflow-auto rounded-xl bg-soft p-3 text-[11px] text-ink-2">{JSON.stringify({ params: s.resolved ?? s.params, output: s.output && typeof s.output === "object" && "csv" in (s.output as object) ? { ...(s.output as object), csv: "…" } : s.output }, null, 2)}</pre>
          </details>
        </div>
      </div>
    </li>
  );
}

function PauseCard({ run }: { run: Run }) {
  const decide = useStore((s) => s.decide);
  const p = run.pause!;
  const step = run.steps.find((s) => s.id === p.stepId);
  const ref = useRef<HTMLDivElement>(null);
  // The decision card is what the user must act on: bring it into view.
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [p.stepId, p.kind]);
  if (p.kind === "approval") {
    return (
      <div ref={ref} className="rounded-[20px] bg-ink p-4 text-white">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-ink"><Lock size={12} />Approval required</span>
        <div className="mt-3 text-[15px] font-medium">{getAction(step?.action ?? "")?.label}</div>
        <div className="mt-1 text-[13px] text-white/70">{p.reason}</div>
        <pre className="mt-3 max-h-32 overflow-auto rounded-xl bg-white/10 p-3 text-[11px] text-white/80">{JSON.stringify(step?.resolved, null, 2)}</pre>
        <div className="mt-3 flex gap-2">
          <button onClick={() => decide("approve")} className={`${pill} flex-1 bg-brand text-white hover:bg-brand-2`}><Check size={15} />Approve as manager</button>
          <button onClick={() => decide("reject")} className={`${pill} flex-1 bg-white/10 text-white hover:bg-white/20`}>Reject</button>
        </div>
        <div className="mt-2.5 text-[11px] text-white/50">Demo: a real deployment would route this to a manager&apos;s queue.</div>
      </div>
    );
  }
  return (
    <div ref={ref} className="rounded-[20px] bg-rose-50 p-4">
      <div className="flex items-center gap-2 text-sm font-medium text-rose-700"><TriangleAlert size={16} />Step failed: what should I do?</div>
      <div className="mt-1 text-[13px] text-rose-600">{getAction(step?.action ?? "")?.label}: {p.reason}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => decide("retry")} className={`${pill} bg-rose-600 text-white hover:bg-rose-500`}><RotateCcw size={14} />Retry</button>
        <button onClick={() => decide("skip")} className={`${pill} bg-card text-ink hover:bg-soft-2`}>Skip and continue</button>
        <button onClick={() => decide("stop")} className={`${pill} bg-card text-ink hover:bg-soft-2`}>Stop run</button>
      </div>
    </div>
  );
}

function CurrentRun({ run }: { run: Run }) {
  const startRun = useStore((s) => s.startRun);
  const cancel = useStore((s) => s.cancel);
  const submitGoal = useStore((s) => s.submitGoal);
  const tab = useStore((s) => s.panelTab);
  const setPanel = useStore((s) => s.setPanel);
  const plan = run.plan;

  return (
    <div className="space-y-3">
      <div className="rounded-[20px] bg-card p-4">
        <div className="text-xs text-muted">Goal</div>
        <div className="mt-0.5 text-[15px] font-medium leading-snug text-ink">“{run.goal}”</div>
        {run.status === "planning" && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-soft px-3 py-2.5 text-sm text-ink-2">
            <Loader size={16} className="animate-spin text-brand" /> Understanding intent and building a plan… <Elapsed since={run.startedAt} />
          </div>
        )}
        {plan && (
          <div className="mt-3 rounded-xl bg-soft p-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="text-xs text-muted">Understood as</div>
              <span className="text-[11px] text-muted">planner: {plan.source}{plan.model ? ` · ${plan.model}` : ""}</span>
            </div>
            <div className="mt-0.5 text-sm font-medium text-ink">{plan.intent.summary}</div>
            {plan.warnings.map((w) => <div key={w} className="mt-1 text-[11px] text-amber-700">{w}</div>)}
          </div>
        )}
      </div>

      {run.status === "clarify" && plan?.clarification && (
        <div className="rounded-[20px] bg-sky-50 p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-sky-800"><CircleHelp size={16} />I need one detail</div>
          <div className="mt-1 text-[13px] text-sky-700">{plan.clarification.question}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {plan.clarification.options?.map((o) => (
              <button key={o} onClick={() => submitGoal(o.includes(" ") ? o : `${run.goal} (${o})`, run.path)} className="rounded-full bg-card px-3.5 py-1.5 text-left text-[13px] font-medium text-sky-800 hover:bg-sky-100">{o}</button>
            ))}
          </div>
        </div>
      )}

      {run.steps.length > 0 && (
        <>
          <div className="flex gap-1 rounded-full bg-card p-1 text-sm">
            {(["plan", "live"] as const).map((t) => (
              <button key={t} onClick={() => setPanel(true, t)} className={`flex-1 rounded-full py-1.5 font-medium ${tab === t ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{t === "plan" ? "Flowchart" : "Steps"}</button>
            ))}
          </div>
          {tab === "plan" ? <PlanGraph steps={run.steps} policy={plan?.policyPreview ?? {}} /> : (
            <ol className="space-y-2">{run.steps.map((s) => <StepRow key={s.id} s={s} policy={plan?.policyPreview[s.id]} />)}</ol>
          )}
        </>
      )}

      {run.pause && <PauseCard run={run} />}

      {run.status === "review" && (
        <div className="rounded-[20px] bg-card p-4">
          <div className="text-[13px] text-ink-2">This plan changes data. Review it, then run.</div>
          <div className="mt-3 flex gap-2">
            <button onClick={() => startRun()} className={`${pill} flex-1 bg-ink text-white hover:bg-ink-2`}><Play size={14} />Run plan</button>
            <button onClick={() => cancel()} className={`${pill} flex-1 bg-soft text-ink hover:bg-soft-2`}>Cancel</button>
          </div>
        </div>
      )}
      {(run.status === "running" || run.status === "paused") && !run.pause && (
        <button onClick={() => cancel()} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-rose-600"><Square size={13} />Stop run</button>
      )}
      {run.downloads.map((d) => (
        <button key={d.filename} onClick={() => download(d.filename, d.csv)} className="flex w-full items-center gap-2 rounded-full bg-emerald-50 px-4 py-2.5 text-left text-sm font-medium text-emerald-800 hover:bg-emerald-100"><Download size={15} />Download {d.filename}</button>
      ))}
      {run.outcome && (() => {
        const problems = run.steps.some((s) => s.status === "failed" || s.status === "denied");
        const clean = run.status === "done" && !problems;
        return (
          <div className={`rounded-[20px] p-4 text-[13px] ${clean ? "bg-emerald-50 text-emerald-800" : run.status === "cancelled" ? "bg-card text-ink-2" : "bg-amber-50 text-amber-800"}`}>
            <div className="flex items-center gap-1.5 font-medium">{clean ? <><CircleCheck size={16} />Done</> : run.status === "cancelled" ? "Cancelled" : <><TriangleAlert size={16} />Finished with problems</>}</div>
            <div className="mt-0.5">{run.outcome}</div>
            <Link href={`/audit?runId=${run.id}`} className="mt-2 inline-flex items-center gap-1 font-medium text-brand hover:underline">View audit trail for {run.id} <ArrowRight size={13} /></Link>
          </div>
        );
      })()}
    </div>
  );
}

export default function RunPanel() {
  const run = useStore((s) => s.run);
  const history = useStore((s) => s.history);
  const setPanel = useStore((s) => s.setPanel);
  const tab = useStore((s) => s.panelTab);
  return (
    <aside className="absolute inset-y-0 right-0 z-30 flex w-full max-w-[400px] shrink-0 flex-col overflow-hidden rounded-[22px] bg-soft shadow-[0_16px_50px_rgba(0,0,0,0.16)] 2xl:static 2xl:z-auto 2xl:w-[400px] 2xl:shadow-none">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
        <div className="flex gap-1 rounded-full bg-card p-1 text-sm">
          <button onClick={() => setPanel(true, "live")} className={`rounded-full px-3.5 py-1.5 font-medium ${tab !== "history" ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>Current run</button>
          <button onClick={() => setPanel(true, "history")} className={`rounded-full px-3.5 py-1.5 font-medium ${tab === "history" ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>History ({history.length})</button>
        </div>
        <button onClick={() => setPanel(false)} aria-label="Close run panel" className="grid h-9 w-9 place-items-center rounded-full bg-card text-muted hover:text-ink"><X size={17} /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-4 pt-1">
        {tab === "history" ? (
          <ul className="space-y-2">
            {history.length === 0 && <li className="rounded-[20px] bg-card p-4 text-sm text-muted">No earlier runs in this session.</li>}
            {history.map((h) => (
              <li key={h.id} className="rounded-[20px] bg-card p-4 text-[13px]">
                <div className="font-medium text-ink">“{h.goal}”</div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-muted">
                  <Badge tone={h.status === "done" ? "verified" : h.status}>{h.status}</Badge>
                  {h.outcome}
                </div>
                <Link href={`/audit?runId=${h.id}`} className="mt-2 inline-flex items-center gap-1 font-medium text-brand hover:underline">Audit <ArrowRight size={13} /></Link>
              </li>
            ))}
          </ul>
        ) : run ? (
          <CurrentRun run={run} />
        ) : (
          <div className="rounded-[20px] bg-card p-4 text-sm text-muted">Type a goal in the bar above (Ctrl K). The plan and every step it runs will show up here.</div>
        )}
      </div>
    </aside>
  );
}
