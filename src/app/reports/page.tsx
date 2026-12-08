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
        right={<button onClick={() => run("generateReport", { month: "last_month" })} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs hover:bg-slate-800">+ Generate last month&apos;s report</button>}
      />
      {msg && <div className={`text-xs ${msg.ok ? "text-emerald-300" : "text-rose-300"}`}>{msg.text}</div>}
      <Card title={chart ? chart.title : "Latest chart"} className={chart ? "border-violet-500/40" : ""}>
        {chart ? <BarChart rows={chart.rows} format={(v) => (money ? inr(v) : chart.metric === "failure_rate" ? `${v}%` : String(v))} /> : (
          <div className="text-sm text-slate-500">Ask something like “Compare the top 3 products by refunds” or “Show failed payments by failure code this month”.</div>
        )}
      </Card>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {data?.reports.length === 0 && <Card title="Reports"><div className="text-sm text-slate-500">No reports yet.</div></Card>}
          {data?.reports.map((r: any) => (
            <Card key={r.id} title={<span>{r.title} <span className="font-mono text-xs text-slate-500">{r.id}</span></span>} right={<span className="text-xs text-slate-500">{fmtDate(r.createdAt)} · by {r.createdBy}</span>}>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-3 text-sm">
                <div><div className="text-xs text-slate-500">Revenue</div><div className="tabular-nums">{inr(r.data.revenue)}</div></div>
                <div><div className="text-xs text-slate-500">Payments</div><div>{r.data.payments}</div></div>
                <div><div className="text-xs text-slate-500">Failed</div><div>{r.data.failed} ({r.data.failureRate}%)</div></div>
                <div><div className="text-xs text-slate-500">Refunds</div><div className="tabular-nums">{inr(r.data.refunds)} ({r.data.refundCount})</div></div>
              </div>
              <div className="mt-3 grid gap-4 2xl:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs text-slate-500">Top products</div>
                  <BarChart rows={r.data.topProducts.map((p: any) => ({ label: p.name, value: p.revenue }))} format={inr} />
                </div>
                <div>
                  <div className="mb-1 text-xs text-slate-500">Failure causes</div>
                  <BarChart rows={r.data.topFailureCodes.map((p: any) => ({ label: p.code, value: p.count }))} />
                </div>
              </div>
            </Card>
          ))}
        </div>
        <Card title="Email outbox">
          {data?.outbox.length === 0 ? <div className="text-sm text-slate-500">Nothing sent.</div> : (
            <ul className="space-y-2">
              {data?.outbox.map((e: any) => (
                <li key={e.id} className="text-xs">
                  <div className="flex items-center gap-2"><Badge tone="verified">sent</Badge><span className="text-slate-200">{e.to}</span></div>
                  <div className="text-slate-400">{e.subject} ({e.reportId})</div>
                  <div className="text-slate-500">{fmtDate(e.sentAt)} · by {e.sentBy}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
