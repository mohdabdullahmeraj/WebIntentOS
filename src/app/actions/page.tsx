"use client";

import { useState } from "react";
import { ACTIONS, ACTION_NAMES } from "@/lib/actions/registry";
import { Badge, Card, PageTitle } from "@/components/ui";
import { useStore } from "@/lib/store";

// Action console: every capability the AI has, callable by hand. Shows judges the AI
// can't do anything outside this typed registry.
export default function ActionsPage() {
  const role = useStore((s) => s.role);
  const refresh = useStore((s) => s.refresh);
  const [sel, setSel] = useState<string>("getPayment");
  const [params, setParams] = useState('{\n  "paymentId": "4512"\n}');
  const [out, setOut] = useState<string>("");
  const def = ACTIONS[sel as keyof typeof ACTIONS];

  const run = async () => {
    let p: unknown;
    try { p = JSON.parse(params); } catch { setOut("Params must be valid JSON"); return; }
    const r = await (await fetch("/api/execute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ runId: "CONSOLE", stepId: "c1", action: sel, params: p, role }) })).json();
    setOut(JSON.stringify(r, (k, v) => (k === "csv" ? "[csv omitted]" : v), 2));
    refresh();
  };

  return (
    <div>
      <PageTitle title="Action console" sub="The typed action registry: the only things the AI is allowed to do. Run any of them by hand (same policy + verify + audit)." />
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title={`Registry (${ACTION_NAMES.length} actions)`} className="xl:col-span-2">
          <ul className="space-y-1">
            {ACTION_NAMES.map((n) => {
              const a = ACTIONS[n];
              return (
                <li key={n}>
                  <button onClick={() => { setSel(n); setParams(JSON.stringify(Object.fromEntries(Object.keys((a.params as any).shape).map((k) => [k, ""])), null, 2)); setOut(""); }} className={`w-full rounded-lg px-2 py-1.5 text-left ${sel === n ? "bg-violet-500/15" : "hover:bg-slate-800/60"}`}>
                    <div className="flex items-center gap-2 text-sm"><span className="font-mono text-slate-100">{n}</span><Badge tone={a.risk === "high" ? "failed" : a.risk === "medium" ? "pending" : "skipped"}>{a.group} · {a.risk}</Badge>{a.reversible && <Badge tone="refunded">undoable</Badge>}</div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card title={<span className="font-mono">{sel}</span>} className="xl:col-span-3">
          <p className="text-sm text-slate-300">{def.description}</p>
          <div className="mt-2 font-mono text-[11px] text-slate-400">{def.paramsDoc}</div>
          <div className="mt-1 text-xs text-slate-500">Permission: <span className="font-mono">{def.permission}</span>{def.clientOnly ? " · client-only (UI)" : ""}</div>
          <textarea value={params} onChange={(e) => setParams(e.target.value)} rows={6} className="mt-3 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs" />
          <button disabled={def.clientOnly} onClick={run} className="mt-2 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-30">Run as {role}</button>
          {out && <pre className="mt-3 max-h-96 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-slate-300">{out}</pre>}
        </Card>
      </div>
    </div>
  );
}
