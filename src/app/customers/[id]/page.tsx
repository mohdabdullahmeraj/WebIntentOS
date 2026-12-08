"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { Badge, Card, PageTitle, Row, Td, Th, fmtDate, useData } from "@/components/ui";
import { useManualAction } from "@/components/useManualAction";
import { inr } from "@/lib/store";

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useData(`r=customer&id=${id}`);
  const { run, msg } = useManualAction();
  const [note, setNote] = useState("");
  if (error) return <div className="text-rose-600">Customer {id}: {error}</div>;
  if (!data) return <div className="text-muted">Loading…</div>;
  const { customer: c, payments } = data;
  const spent = payments.filter((p: any) => p.status !== "failed").reduce((s: number, p: any) => s + p.amount - p.refundedAmount, 0);
  return (
    <div className="space-y-4">
      <PageTitle title={`${c.name}`} sub={`${c.id} · ${c.email} · ${c.city} · ${c.tier}`} right={c.flagged ? <Badge tone="failed">flagged: {c.flagReason}</Badge> : <Badge tone="captured">good standing</Badge>} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Lifetime">
          <div className="text-2xl font-semibold tabular-nums">{inr(spent)}</div>
          <div className="text-xs text-muted">{payments.length} payments · {payments.filter((p: any) => p.status === "failed").length} failed</div>
        </Card>
        <Card title="Manual actions" className="xl:col-span-2">
          <div className="flex flex-wrap gap-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Internal note…" className="h-9 min-w-40 flex-1 rounded-full bg-soft px-4 text-sm placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/30" />
            <button disabled={!note} onClick={() => { run("addNote", { entity: "customer", id: c.id, text: note }); setNote(""); }} className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-soft px-4 py-2 text-sm font-medium text-ink hover:bg-soft-2 disabled:opacity-40">Add note</button>
            <button disabled={c.flagged} onClick={() => run("flagCustomer", { customerId: c.id, reason: "Manual risk review" })} className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-rose-50 px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-100 disabled:opacity-40">Flag customer</button>
          </div>
          {msg && <div className={`mt-2 text-xs ${msg.ok ? "text-emerald-700" : "text-rose-600"}`}>{msg.text}</div>}
          {c.notes.length > 0 && <ul className="mt-3 space-y-1">{c.notes.map((n: any) => <li key={n.id} className="text-sm"><span className="text-muted">{fmtDate(n.at)} · {n.by}:</span> {n.text}</li>)}</ul>}
        </Card>
      </div>
      <Card title="Payments">
        <table className="w-full">
          <thead><tr><Th>ID</Th><Th>Amount</Th><Th>Status</Th><Th>Failure</Th><Th>Created</Th><Th /></tr></thead>
          <tbody>
            {payments.map((p: any) => (
              <Row key={p.id} id={p.id} href={`/payments/${p.id}`}>
                <Td className="font-mono">#{p.id}</Td>
                <Td className="tabular-nums">{inr(p.amount)}</Td>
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
