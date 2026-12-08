"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Badge, Card, PageTitle, Row, Td, Th, fmtDate, useData } from "@/components/ui";
import { inr } from "@/lib/store";

const FILTERS: [string, string, string[]][] = [
  ["status", "Status", ["captured", "failed", "refunded", "partially_refunded"]],
  ["failureCode", "Failure", ["INSUFFICIENT_FUNDS", "CARD_DECLINED", "BANK_DOWN", "GATEWAY_TIMEOUT", "WEBHOOK_MISMATCH"]],
  ["method", "Method", ["card", "upi", "netbanking", "wallet"]],
  ["dateRange", "Date", ["today", "yesterday", "last_7_days", "this_month", "last_month"]],
];

function Payments() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const qs = new URLSearchParams(sp.toString());
  qs.delete("tab");
  const { data } = useData(`r=payments&${qs.toString()}`);
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v); else n.delete(k);
    router.push(`${path}?${n.toString()}`);
  };
  return (
    <div>
      <PageTitle title="Payments" sub={data ? `${data.total} payment(s)` : "Loading…"} />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([k, label, opts]) => (
          <select key={k} value={sp.get(k) ?? ""} onChange={(e) => set(k, e.target.value)} className={`rounded-lg border bg-slate-900 px-2 py-1.5 text-xs ${sp.get(k) ? "border-violet-500/60 text-violet-200" : "border-slate-700 text-slate-300"}`}>
            <option value="">{label}: any</option>
            {opts.map((o) => <option key={o} value={o}>{label}: {o}</option>)}
          </select>
        ))}
        {sp.get("customerId") && <button onClick={() => set("customerId", "")} className="rounded-lg border border-violet-500/60 px-2 py-1 text-xs text-violet-200">Customer {sp.get("customerId")} ✕</button>}
        <input placeholder="Search id or customer…" defaultValue={sp.get("q") ?? ""} onKeyDown={(e) => e.key === "Enter" && set("q", (e.target as HTMLInputElement).value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs" />
      </div>
      <Card>
        <table className="w-full">
          <thead><tr><Th>ID</Th><Th>Customer</Th><Th>Amount</Th><Th>Method</Th><Th>Status</Th><Th>Failure</Th><Th>Created</Th><Th /></tr></thead>
          <tbody>
            {data?.rows.map((p: any) => (
              <Row key={p.id} id={p.id} href={`/payments/${p.id}`}>
                <Td className="font-mono">#{p.id}</Td>
                <Td>{p.customerName}</Td>
                <Td className="tabular-nums">{inr(p.amount)}</Td>
                <Td>{p.method}</Td>
                <Td><Badge>{p.status}</Badge></Td>
                <Td className="text-xs text-slate-400">{p.failureCode ?? ""}</Td>
                <Td className="text-xs text-slate-400">{fmtDate(p.createdAt)}</Td>
              </Row>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export default function Page() {
  return <Suspense><Payments /></Suspense>;
}
