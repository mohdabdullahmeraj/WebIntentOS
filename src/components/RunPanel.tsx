"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
  return <span className="ml-auto tabular-nums text-xs text-slate-500">{Math.max(0, Math.floor((now - since) / 1000))}s</span>;
}

function download(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function StepRow({ s, policy }: { s: StepState; policy?: { decision: string; reason: string } }) {
  const def = getAction(s.action);
  const icon = { pending: "○", running: "◌", verified: "✓", skipped: "↷", failed: "✕", denied: "⛔", awaiting_approval: "🔒" }[s.status];
  return (
    <li className={`rounded-lg border px-3 py-2 ${s.status === "running" ? "border-violet-500/50 bg-violet-500/5" : "border-slate-800 bg-slate-900/50"}`}>
      <div className="flex items-start gap-2">
        <span className={`mt-0.5 w-4 text-center text-sm ${s.status === "running" ? "animate-spin" : ""} ${s.status === "verified" ? "text-emerald-400" : s.status === "failed" || s.status === "denied" ? "text-rose-400" : "text-slate-400"}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-100">{def?.label ?? s.action}</span>
            <span className="font-mono text-[10px] text-slate-500">{s.id}</span>
            {def && def.risk !== "low" && <Badge tone={def.risk === "high" ? "failed" : "pending"}>{def.risk} risk</Badge>}
            {policy?.decision === "needs_approval" && s.status === "pending" && <Badge tone="pending">needs approval</Badge>}
            {policy?.decision === "deny" && s.status === "pending" && <Badge tone="denied">will be denied</Badge>}
          </div>
          {s.why && <div className="text-xs text-slate-400">{s.why}</div>}
          {s.if && <div className="font-mono text-[10px] text-amber-300/80">if {s.if.replace(/\$(s\d+)\.output\./g, "$1.")}</div>}
          {s.summary && <div className={`mt-1 text-xs ${s.status === "failed" || s.status === "denied" ? "text-rose-300" : "text-slate-300"}`}>{s.summary}</div>}
          {s.approvedBy && <div className="text-[10px] text-amber-300">Approved by {s.approvedBy}</div>}
          {s.attempts > 1 && <div className="text-[10px] text-slate-500">Attempts: {s.attempts}</div>}
          <details className="mt-1">
            <summary className="cursor-pointer text-[10px] text-slate-500 hover:text-slate-300">params{s.output ? " / output" : ""}</summary>
            <pre className="mt-1 max-h-40 overflow-auto rounded bg-slate-950 p-2 text-[10px] text-slate-400">{JSON.stringify({ params: s.resolved ?? s.params, output: s.output && typeof s.output === "object" && "csv" in (s.output as object) ? { ...(s.output as object), csv: "…" } : s.output }, null, 2)}</pre>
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
  if (p.kind === "approval") {
    return (
      <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3">
        <div className="text-sm font-semibold text-amber-200">🔒 Approval required</div>
        <div className="mt-1 text-xs text-amber-100/90">{getAction(step?.action ?? "")?.label}: {p.reason}</div>
        <pre className="mt-2 rounded bg-slate-950/70 p-2 text-[10px] text-slate-300">{JSON.stringify(step?.resolved, null, 2)}</pre>
        <div className="mt-2 flex gap-2">
          <button onClick={() => decide("approve")} className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400">Approve as manager</button>
          <button onClick={() => decide("reject")} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800">Reject</button>
        </div>
        <div className="mt-2 text-[10px] text-amber-200/60">Demo: a real deployment would route this to a manager&apos;s queue.</div>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-3">
      <div className="text-sm font-semibold text-rose-200">⚠ Step failed: what should I do?</div>
      <div className="mt-1 text-xs text-rose-100/90">{getAction(step?.action ?? "")?.label}: {p.reason}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button onClick={() => decide("retry")} className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-400">Retry</button>
        <button onClick={() => decide("skip")} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800">Skip &amp; continue</button>
        <button onClick={() => decide("stop")} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800">Stop run</button>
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
      <div>
        <div className="text-[10px] uppercase tracking-wide text-slate-500">Goal</div>
        <div className="text-sm text-slate-100">“{run.goal}”</div>
      </div>
      {run.status === "planning" && (
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 p-3 text-sm text-slate-300">
          <span className="animate-spin">◌</span> Understanding intent and building a plan… <Elapsed since={run.startedAt} />
        </div>
      )}
      {plan && (
        <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3">
          <div className="flex items-center justify-between">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">Understood as</div>
            <span className="text-[10px] text-slate-500">planner: {plan.source}{plan.model ? ` · ${plan.model}` : ""}</span>
          </div>
          <div className="text-sm text-violet-200">{plan.intent.summary}</div>
          {plan.warnings.map((w) => <div key={w} className="mt-1 text-[10px] text-amber-300/80">{w}</div>)}
        </div>
      )}
      {run.status === "clarify" && plan?.clarification && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3">
          <div className="text-sm font-semibold text-sky-200">? I need one detail</div>
          <div className="mt-1 text-xs text-sky-100">{plan.clarification.question}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {plan.clarification.options?.map((o) => (
              <button key={o} onClick={() => submitGoal(o.includes(" ") ? o : `${run.goal} (${o})`, run.path)} className="rounded-lg border border-sky-500/40 px-2 py-1 text-xs text-sky-100 hover:bg-sky-500/20">{o}</button>
            ))}
          </div>
        </div>
      )}
      {run.steps.length > 0 && (
        <>
          <div className="flex gap-1 rounded-lg bg-slate-900 p-1 text-xs">
            {(["plan", "live"] as const).map((t) => (
              <button key={t} onClick={() => setPanel(true, t)} className={`flex-1 rounded-md py-1 ${tab === t ? "bg-slate-700 text-slate-100" : "text-slate-400"}`}>{t === "plan" ? "Flowchart" : "Steps"}</button>
            ))}
          </div>
          {tab === "plan" ? <PlanGraph steps={run.steps} policy={plan?.policyPreview ?? {}} /> : (
            <ol className="space-y-2">{run.steps.map((s) => <StepRow key={s.id} s={s} policy={plan?.policyPreview[s.id]} />)}</ol>
          )}
        </>
      )}
      {run.pause && <PauseCard run={run} />}
      {run.status === "review" && (
        <div className="rounded-xl border border-violet-500/40 bg-violet-500/10 p-3">
          <div className="text-xs text-violet-100">This plan changes data. Review it, then run.</div>
          <div className="mt-2 flex gap-2">
            <button onClick={() => startRun()} className="rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-400">▶ Run plan</button>
            <button onClick={() => cancel()} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800">Cancel</button>
          </div>
        </div>
      )}
      {(run.status === "running" || run.status === "paused") && !run.pause && (
        <button onClick={() => cancel()} className="text-xs text-slate-400 hover:text-rose-300">■ Stop run</button>
      )}
      {run.downloads.map((d) => (
        <button key={d.filename} onClick={() => download(d.filename, d.csv)} className="w-full rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-left text-xs text-emerald-200 hover:bg-emerald-500/20">⬇ Download {d.filename}</button>
      ))}
      {run.outcome && (() => {
        const problems = run.steps.some((s) => s.status === "failed" || s.status === "denied");
        const clean = run.status === "done" && !problems;
        return (
        <div className={`rounded-lg border p-3 text-xs ${clean ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-100" : run.status === "cancelled" ? "border-slate-700 text-slate-300" : "border-amber-500/40 bg-amber-500/10 text-amber-100"}`}>
          <div className="font-semibold">{clean ? "✓ Done" : run.status === "cancelled" ? "Cancelled" : "⚠ Finished with problems"}</div>
          <div>{run.outcome}</div>
          <Link href={`/audit?runId=${run.id}`} className="mt-1 inline-block text-violet-300 hover:underline">View audit trail for {run.id} →</Link>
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
    <aside className="absolute inset-y-0 right-0 z-30 flex w-[min(400px,100vw)] shrink-0 flex-col border-l border-slate-800 bg-slate-950 shadow-2xl shadow-black/60 2xl:static 2xl:z-auto 2xl:w-[400px] 2xl:shadow-none">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
        <div className="flex gap-3 text-sm">
          <button onClick={() => setPanel(true, "live")} className={tab !== "history" ? "font-semibold text-slate-100" : "text-slate-500"}>Current run</button>
          <button onClick={() => setPanel(true, "history")} className={tab === "history" ? "font-semibold text-slate-100" : "text-slate-500"}>History ({history.length})</button>
        </div>
        <button onClick={() => setPanel(false)} className="text-slate-500 hover:text-slate-200">✕</button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {tab === "history" ? (
          <ul className="space-y-2">
            {history.length === 0 && <li className="text-sm text-slate-500">No earlier runs in this session.</li>}
            {history.map((h) => (
              <li key={h.id} className="rounded-lg border border-slate-800 p-2 text-xs">
                <div className="text-slate-200">“{h.goal}”</div>
                <div className="mt-1 flex items-center gap-2 text-slate-500">
                  <Badge tone={h.status === "done" ? "verified" : h.status}>{h.status}</Badge>
                  {h.outcome}
                </div>
                <Link href={`/audit?runId=${h.id}`} className="text-violet-300 hover:underline">Audit →</Link>
              </li>
            ))}
          </ul>
        ) : run ? (
          <CurrentRun run={run} />
        ) : (
          <div className="text-sm text-slate-500">Type a goal in the bar above (Ctrl K). The plan and every step it runs will show up here.</div>
        )}
      </div>
    </aside>
  );
}
