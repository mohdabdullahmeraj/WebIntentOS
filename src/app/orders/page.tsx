"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Badge, Card, PageTitle, Row, Td, Th, fmtDate, useData } from "@/components/ui";
import { inr } from "@/lib/store";

function Orders() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const qs = new URLSearchParams(sp.toString());
  const hl = qs.get("highlight");
  qs.delete("highlight");
  const { data } = useData(`r=orders&${qs.toString()}`);
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v); else n.delete(k);
    router.push(`${path}?${n.toString()}`);
  };
  const rows = data?.rows ?? [];
  const sorted = hl ? [...rows.filter((o: any) => o.id === hl), ...rows.filter((o: any) => o.id !== hl)] : rows;
  return (
    <div>
      <PageTitle title="Orders" sub={data ? `${data.total} order(s)` : "Loading…"} />
      <div className="mb-4 flex flex-wrap gap-2">
        <select value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs">
          <option value="">Status: any</option>
          {["paid", "pending", "refunded", "partially_refunded", "cancelled"].map((o) => <option key={o} value={o}>Status: {o}</option>)}
        </select>
        <select value={sp.get("dateRange") ?? ""} onChange={(e) => set("dateRange", e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs">
          <option value="">Date: any</option>
          {["today", "last_7_days", "this_month", "last_month"].map((o) => <option key={o} value={o}>Date: {o}</option>)}
        </select>
      </div>
      <Card>
        <table className="w-full">
          <thead><tr><Th>Order</Th><Th>Customer</Th><Th>Items</Th><Th>Total</Th><Th>Status</Th><Th>Payment</Th><Th>Created</Th></tr></thead>
          <tbody>
            {sorted.map((o: any) => (
              <Row key={o.id} id={hl === o.id ? o.id : `x-${o.id}`}>
                <Td className="font-mono">{o.id}</Td>
                <Td>{o.customerName}</Td>
                <Td className="max-w-xs truncate text-xs text-slate-400">{o.itemNames.join(", ")}</Td>
                <Td className="tabular-nums">{inr(o.total)}</Td>
                <Td><Badge>{o.status}</Badge></Td>
                <Td><Link className="font-mono text-violet-300 hover:underline" href={`/payments/${o.paymentId}`}>#{o.paymentId}</Link></Td>
                <Td className="text-xs text-slate-400">{fmtDate(o.createdAt)}</Td>
              </Row>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export default function Page() {
  return <Suspense><Orders /></Suspense>;
}
