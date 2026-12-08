"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Select from "@/components/Select";
import { Badge, Card, PageTitle, Row, Td, Th, fmtDate, pretty, useData } from "@/components/ui";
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
          <Select
            key={k}
            label={`${label} filter`}
            prefix={`${label}:`}
            value={sp.get(k) ?? ""}
            active={!!sp.get(k)}
            onChange={(v) => set(k, v)}
            options={[{ value: "", label: "Any" }, ...opts.map((o) => ({ value: o, label: pretty(o) }))]}
          />
        ))}
        {sp.get("customerId") && <button onClick={() => set("customerId", "")} className="h-10 rounded-full bg-ink px-4 text-sm font-medium text-white">Customer {sp.get("customerId")} ✕</button>}
        <input placeholder="Search id or customer…" defaultValue={sp.get("q") ?? ""} onKeyDown={(e) => e.key === "Enter" && set("q", (e.target as HTMLInputElement).value)} className="h-10 min-w-48 flex-1 rounded-full bg-card px-4 text-sm text-ink-2 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/30 sm:flex-none" />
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
                <Td className="text-xs text-muted">{p.failureCode ?? ""}</Td>
                <Td className="text-xs text-muted">{fmtDate(p.createdAt)}</Td>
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
