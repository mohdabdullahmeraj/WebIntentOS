"use client";

import Link from "next/link";
import { Card, PageTitle, Row, Td, Th, fmtDate, useData } from "@/components/ui";
import { inr } from "@/lib/store";

export default function Refunds() {
  const { data } = useData("r=refunds");
  const total = data?.rows.reduce((s: number, r: any) => s + r.amount, 0) ?? 0;
  return (
    <div>
      <PageTitle title="Refunds" sub={data ? `${data.rows.length} refunds · ${inr(total)} total` : "Loading…"} />
      <Card>
        <table className="w-full">
          <thead><tr><Th>ID</Th><Th>Payment</Th><Th>Product</Th><Th>Amount</Th><Th>Reason</Th><Th>By</Th><Th>Approved by</Th><Th>When</Th></tr></thead>
          <tbody>
            {data?.rows.map((r: any) => (
              <Row key={r.id} id={r.id}>
                <Td className="font-mono">{r.id}</Td>
                <Td><Link className="font-mono text-violet-300 hover:underline" href={`/payments/${r.paymentId}`}>#{r.paymentId}</Link></Td>
                <Td className="text-xs">{r.productName}</Td>
                <Td className="tabular-nums">{inr(r.amount)}</Td>
                <Td className="text-xs">{r.reason}</Td>
                <Td>{r.createdBy}</Td>
                <Td className="text-xs text-amber-300">{r.approvedBy ?? ""}</Td>
                <Td className="text-xs text-slate-400">{fmtDate(r.createdAt)}</Td>
              </Row>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
