"use client";

import { ArrowRight, Sparkles } from "lucide-react";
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
    <div className="space-y-4">
      <PageTitle title="Dashboard" sub="Operations overview for the PayOps store" />
      <Card title={<span className="flex items-center gap-2"><Sparkles size={16} className="text-brand" />Just say what you need</span>}>
        <p className="-mt-1 mb-4 text-sm text-muted">No menus needed. Type a goal in the bar above or pick one. WebIntentOS plans the steps, checks permissions, drives the app and logs everything.</p>
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.slice(0, 4).map((s) => (
            <button
              key={s}
              disabled={busy}
              onClick={() => submitGoal(s, "/")}
              className="rounded-full bg-soft px-4 py-2 text-left text-sm font-medium text-ink hover:bg-soft-2 disabled:opacity-40"
            >
              {s}
            </button>
          ))}
        </div>
      </Card>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat highlight label="Revenue this month" value={data ? inr(data.revenueMonth) : "…"} />
        <Stat label="Payments today" value={data?.paymentsToday ?? "…"} sub={data ? <Badge tone="failed">{data.failedToday} failed today</Badge> : null} />
        <Stat label="Failure rate (30d)" value={data ? `${data.failureRate30}%` : "…"} />
        <Stat label="Refunds this month" value={data ? inr(data.refundsMonth) : "…"} />
      </div>
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Revenue, last 30 days" className="xl:col-span-3">
          <BarChart rows={data?.daily ?? []} format={inr} />
        </Card>
        <Card
          title="Recent failed payments"
          className="xl:col-span-2"
          right={<Link href="/payments?status=failed" className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">All <ArrowRight size={14} /></Link>}
        >
          <ul className="-mx-2 divide-y divide-line">
            {data?.recentFailed.map((p: any) => (
              <li key={p.id}>
                <Link href={`/payments/${p.id}`} className="flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-soft">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-ink">#{p.id} · {p.customerName}</div>
                    <div className="truncate text-xs text-muted">{fmtDate(p.createdAt)} · {p.failureCode}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm tabular-nums">{inr(p.amount)}</div>
                    <div className="mt-0.5"><Badge>{p.status}</Badge></div>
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
