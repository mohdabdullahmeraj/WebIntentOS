"use client";

import Link from "next/link";
import { SUGGESTIONS } from "@/components/CommandBar";
import { Badge, BarChart, Card, PageTitle, Stat, fmtDate, useData } from "@/components/ui";
import { inr, useStore } from "@/lib/store";

export default function Dashboard() {
  const { data } = useData("r=dashboard");
  const submitGoal = useStore((s) => s.submitGoal);
  const run = useStore((s) => s.run);
  const busy = !!run && ["planning", "running", "paused"].includes(run.status);

  return (
    <div className="space-y-5">
      <PageTitle title="Dashboard" sub="Operations overview for the PayOps store" />
      <Card title="✦ Just say what you need" className="border-violet-500/30 bg-violet-500/[0.04]">
        <p className="mb-3 text-sm text-slate-400">No menus needed. Type a goal in the bar above or pick one. WebIntentOS plans the steps, checks permissions, drives the app and logs everything.</p>
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.slice(0, 4).map((s) => (
            <button key={s} disabled={busy} onClick={() => submitGoal(s, "/")} className="rounded-lg border border-violet-500/30 bg-slate-900 px-3 py-1.5 text-left text-xs text-violet-100 hover:bg-violet-500/15 disabled:opacity-40">{s}</button>
          ))}
        </div>
      </Card>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
        <Stat label="Revenue this month" value={data ? inr(data.revenueMonth) : "…"} />
        <Stat label="Payments today" value={data?.paymentsToday ?? "…"} sub={data ? `${data.failedToday} failed today` : ""} />
        <Stat label="Failure rate (30d)" value={data ? `${data.failureRate30}%` : "…"} />
        <Stat label="Refunds this month" value={data ? inr(data.refundsMonth) : "…"} />
      </div>
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Revenue, last 30 days" className="xl:col-span-3">
          <BarChart rows={data?.daily ?? []} format={inr} />
        </Card>
        <Card title="Recent failed payments" className="xl:col-span-2" right={<Link href="/payments?status=failed" className="text-xs text-violet-300">All →</Link>}>
          <ul className="space-y-2">
            {data?.recentFailed.map((p: any) => (
              <li key={p.id}>
                <Link href={`/payments/${p.id}`} className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-800/60">
                  <div>
                    <div className="text-sm text-slate-200">#{p.id} · {p.customerName}</div>
                    <div className="text-[11px] text-slate-500">{fmtDate(p.createdAt)} · {p.failureCode}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm tabular-nums">{inr(p.amount)}</div>
                    <Badge>{p.status}</Badge>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
