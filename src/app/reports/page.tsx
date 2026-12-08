"use client";

import { Badge, BarChart, Card, PageTitle, fmtDate, useData } from "@/components/ui";
import { useManualAction } from "@/components/useManualAction";
import { inr, useStore } from "@/lib/store";

export default function Reports() {
  const { data } = useData("r=reports");
  const chart = useStore((s) => s.chart);
  const { run, msg } = useManualAction();
  const money = chart && ["revenue", "refunds"].includes(chart.metric);
  return (
    <div className="space-y-4">
      <PageTitle
        title="Reports & analytics"
        sub="Charts from AI runs show up here, plus generated monthly reports and the email outbox."
        right={<button onClick={() => run("generateReport", { month: "last_month" })} className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-card px-4 py-2 text-sm font-medium text-ink hover:bg-soft-2">+ Generate last month&apos;s report</button>}
      />
      {msg && <div className={`text-xs ${msg.ok ? "text-emerald-700" : "text-rose-600"}`}>{msg.text}</div>}
      <Card title={chart ? chart.title : "Latest chart"} className={chart ? "border-brand/40" : ""}>
        {chart ? <BarChart rows={chart.rows} format={(v) => (money ? inr(v) : chart.metric === "failure_rate" ? `${v}%` : String(v))} /> : (
          <div className="text-sm text-muted">Ask something like “Compare the top 3 products by refunds” or “Show failed payments by failure code this month”.</div>
        )}
      </Card>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {data?.reports.length === 0 && <Card title="Reports"><div className="text-sm text-muted">No reports yet.</div></Card>}
          {data?.reports.map((r: any) => (
            <Card key={r.id} title={<span>{r.title} <span className="font-mono text-xs text-muted">{r.id}</span></span>} right={<span className="text-xs text-muted">{fmtDate(r.createdAt)} · by {r.createdBy}</span>}>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-3 text-sm">
                <div><div className="text-xs text-muted">Revenue</div><div className="tabular-nums">{inr(r.data.revenue)}</div></div>
                <div><div className="text-xs text-muted">Payments</div><div>{r.data.payments}</div></div>
                <div><div className="text-xs text-muted">Failed</div><div>{r.data.failed} ({r.data.failureRate}%)</div></div>
                <div><div className="text-xs text-muted">Refunds</div><div className="tabular-nums">{inr(r.data.refunds)} ({r.data.refundCount})</div></div>
              </div>
              <div className="mt-3 grid gap-4 2xl:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs text-muted">Top products</div>
                  <BarChart rows={r.data.topProducts.map((p: any) => ({ label: p.name, value: p.revenue }))} format={inr} />
                </div>
                <div>
                  <div className="mb-1 text-xs text-muted">Failure causes</div>
                  <BarChart rows={r.data.topFailureCodes.map((p: any) => ({ label: p.code, value: p.count }))} />
                </div>
              </div>
            </Card>
          ))}
        </div>
        <Card title="Email outbox">
          {data?.outbox.length === 0 ? <div className="text-sm text-muted">Nothing sent.</div> : (
            <ul className="space-y-2">
              {data?.outbox.map((e: any) => (
                <li key={e.id} className="text-xs">
                  <div className="flex items-center gap-2"><Badge tone="verified">sent</Badge><span className="text-ink">{e.to}</span></div>
                  <div className="text-muted">{e.subject} ({e.reportId})</div>
                  <div className="text-muted">{fmtDate(e.sentAt)} · by {e.sentBy}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
