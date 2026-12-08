"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useState } from "react";
import { Badge, Card, PageTitle, Td, Th, fmtDate, useData } from "@/components/ui";
import { useStore } from "@/lib/store";

function Audit() {
  const sp = useSearchParams();
  const runId = sp.get("runId");
  const { data } = useData(`r=audit${runId ? `&runId=${runId}` : ""}`);
  const role = useStore((s) => s.role);
  const refresh = useStore((s) => s.refresh);
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const undo = async (id: string) => {
    const r = await (await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "undo", auditId: id, role }) })).json();
    setMsg(`${r.status}: ${r.summary}`);
    refresh();
  };
  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data?.events ?? [], null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit${runId ? `-${runId}` : ""}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageTitle
        title="Audit trail"
        sub={runId ? `Run ${runId}` : "Every action, by AI or by hand: who, what, params, before/after, approvals."}
        right={<div className="flex gap-2">{runId && <Link href="/audit" className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs">All runs</Link>}<button onClick={exportJson} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs hover:bg-slate-800">Export JSON</button></div>}
      />
      {msg && <div className="mb-3 text-xs text-slate-300">{msg}</div>}
      <Card>
        {data?.events.length === 0 && <div className="text-sm text-slate-500">No events yet. Run a goal from the command bar.</div>}
        <table className="w-full">
          <thead><tr><Th>Event</Th><Th>When</Th><Th>Run</Th><Th>Action</Th><Th>Actor</Th><Th>Status</Th><Th>Summary</Th><Th /></tr></thead>
          <tbody>
            {data?.events.map((e: any) => (
              <Fragment key={e.id}>
                <tr className="cursor-pointer border-b border-slate-800/70 hover:bg-slate-800/40" onClick={() => setOpen(open === e.id ? null : e.id)}>
                  <Td className="font-mono text-xs">{e.id}</Td>
                  <Td className="text-xs text-slate-400">{fmtDate(e.ts)}</Td>
                  <Td className="font-mono text-[11px]"><Link onClick={(ev) => ev.stopPropagation()} href={`/audit?runId=${e.runId}`} className="text-violet-300">{e.runId}</Link> <span className="text-slate-500">{e.stepId}</span></Td>
                  <Td className="text-xs">{e.kind === "undo" ? `undo ${e.action}` : e.action}</Td>
                  <Td className="text-xs">{e.actor}{e.approvedBy ? <div className="text-[10px] text-amber-300">✓ {e.approvedBy}</div> : null}</Td>
                  <Td><Badge tone={e.status}>{e.undone ? "undone" : e.status}</Badge></Td>
                  <Td className="min-w-64 max-w-md whitespace-normal text-xs">{e.summary}</Td>
                  <Td>
                    {e.reversible && e.kind === "action" && e.status === "verified" && !e.undone && (
                      <button onClick={(ev) => { ev.stopPropagation(); undo(e.id); }} className="rounded border border-slate-600 px-2 py-0.5 text-[11px] hover:bg-slate-800">Undo</button>
                    )}
                  </Td>
                </tr>
                {open === e.id && (
                  <tr className="border-b border-slate-800/70 bg-slate-950">
                    <td colSpan={8} className="p-3">
                      <div className="grid gap-3 xl:grid-cols-3">
                        {(["params", "before", "after"] as const).map((k) => (
                          <div key={k}>
                            <div className="mb-1 text-[10px] uppercase text-slate-500">{k}</div>
                            <pre className="max-h-48 overflow-auto rounded bg-slate-900 p-2 text-[10px] text-slate-300">{JSON.stringify(e[k] ?? null, null, 2)}</pre>
                          </div>
                        ))}
                      </div>
                      {e.goal && <div className="mt-2 text-xs text-slate-400">Goal: “{e.goal}” · {e.durationMs} ms</div>}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export default function Page() {
  return <Suspense><Audit /></Suspense>;
}
