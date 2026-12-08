"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Select from "@/components/Select";
import { Badge, Card, PageTitle, Row, Td, Th, fmtDate, pretty, useData } from "@/components/ui";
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
        <Select
          label="Status filter"
          prefix="Status:"
          value={sp.get("status") ?? ""}
          active={!!sp.get("status")}
          onChange={(v) => set("status", v)}
          options={[{ value: "", label: "Any" }, ...["paid", "pending", "refunded", "partially_refunded", "cancelled"].map((o) => ({ value: o, label: pretty(o) }))]}
        />
        <Select
          label="Date filter"
          prefix="Date:"
          value={sp.get("dateRange") ?? ""}
          active={!!sp.get("dateRange")}
          onChange={(v) => set("dateRange", v)}
          options={[{ value: "", label: "Any" }, ...["today", "last_7_days", "this_month", "last_month"].map((o) => ({ value: o, label: pretty(o) }))]}
        />
      </div>
      <Card>
        <table className="w-full">
          <thead><tr><Th>Order</Th><Th>Customer</Th><Th>Items</Th><Th>Total</Th><Th>Status</Th><Th>Payment</Th><Th>Created</Th></tr></thead>
          <tbody>
            {sorted.map((o: any) => (
              <Row key={o.id} id={hl === o.id ? o.id : `x-${o.id}`}>
                <Td className="font-mono">{o.id}</Td>
                <Td>{o.customerName}</Td>
                <Td className="max-w-xs truncate text-xs text-muted">{o.itemNames.join(", ")}</Td>
                <Td className="tabular-nums">{inr(o.total)}</Td>
                <Td><Badge>{o.status}</Badge></Td>
                <Td><Link className="font-mono text-brand hover:underline" href={`/payments/${o.paymentId}`}>#{o.paymentId}</Link></Td>
                <Td className="text-xs text-muted">{fmtDate(o.createdAt)}</Td>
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
