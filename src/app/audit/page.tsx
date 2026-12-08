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
        right={<div className="flex gap-2">{runId && <Link href="/audit" className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-card px-4 py-2 text-sm font-medium text-ink hover:bg-soft-2">All runs</Link>}<button onClick={exportJson} className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-card px-4 py-2 text-sm font-medium text-ink hover:bg-soft-2">Export JSON</button></div>}
      />
      {msg && <div className="mb-3 text-xs text-ink-2">{msg}</div>}
      <Card>
        {data?.events.length === 0 && <div className="text-sm text-muted">No events yet. Run a goal from the command bar.</div>}
        <table className="w-full">
          <thead><tr><Th>Event</Th><Th>When</Th><Th>Run</Th><Th>Action</Th><Th>Actor</Th><Th>Status</Th><Th>Summary</Th><Th /></tr></thead>
          <tbody>
            {data?.events.map((e: any) => (
              <Fragment key={e.id}>
                <tr className="cursor-pointer border-b border-line hover:bg-soft" onClick={() => setOpen(open === e.id ? null : e.id)}>
                  <Td className="font-mono text-xs">{e.id}</Td>
                  <Td className="text-xs text-muted">{fmtDate(e.ts)}</Td>
                  <Td className="font-mono text-[11px]"><Link onClick={(ev) => ev.stopPropagation()} href={`/audit?runId=${e.runId}`} className="text-brand">{e.runId}</Link> <span className="text-muted">{e.stepId}</span></Td>
                  <Td className="text-xs">{e.kind === "undo" ? `undo ${e.action}` : e.action}</Td>
                  <Td className="text-xs">{e.actor}{e.approvedBy ? <div className="text-[10px] text-amber-700">✓ {e.approvedBy}</div> : null}</Td>
                  <Td><Badge tone={e.status}>{e.undone ? "undone" : e.status}</Badge></Td>
                  <Td className="min-w-64 max-w-md whitespace-normal text-xs">{e.summary}</Td>
                  <Td>
                    {e.reversible && e.kind === "action" && e.status === "verified" && !e.undone && (
                      <button onClick={(ev) => { ev.stopPropagation(); undo(e.id); }} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-soft px-3 py-1 text-xs font-medium text-ink hover:bg-soft-2">Undo</button>
                    )}
                  </Td>
                </tr>
                {open === e.id && (
                  <tr className="border-b border-line bg-soft">
                    <td colSpan={8} className="p-3">
                      <div className="grid gap-3 xl:grid-cols-3">
                        {(["params", "before", "after"] as const).map((k) => (
                          <div key={k}>
                            <div className="mb-1 text-[10px] uppercase text-muted">{k}</div>
                            <pre className="max-h-48 overflow-auto rounded-xl bg-soft p-3 text-[11px] text-ink-2">{JSON.stringify(e[k] ?? null, null, 2)}</pre>
                          </div>
                        ))}
                      </div>
                      {e.goal && <div className="mt-2 text-xs text-muted">Goal: “{e.goal}” · {e.durationMs} ms</div>}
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
