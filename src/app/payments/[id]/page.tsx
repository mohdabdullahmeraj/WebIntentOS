"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useManualAction } from "@/components/useManualAction";
import { Badge, Card, PageTitle, Td, Th, fmtDate, useData } from "@/components/ui";
import { inr } from "@/lib/store";

function PaymentDetail() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const { data, error } = useData(`r=payment&id=${id}`);
  const { run, msg } = useManualAction();
  const [note, setNote] = useState("");
  const logsFocused = sp.get("tab") === "logs";
  if (error) return <div className="text-rose-300">Payment {id}: {error}</div>;
  if (!data) return <div className="text-slate-500">Loading…</div>;
  const { payment: p, order, customer, logs, refunds, audit } = data;
  const refundable = p.status === "failed" ? (p.debited ? p.amount - p.refundedAmount : 0) : p.amount - p.refundedAmount;

  return (
    <div className="space-y-4">
      <PageTitle
        title={`Payment #${p.id}`}
        sub={`${inr(p.amount)} · ${p.method.toUpperCase()} via ${p.gateway} · ${fmtDate(p.createdAt)}`}
        right={<div className="flex gap-2"><Badge>{p.status}</Badge>{p.failureCode && <Badge tone="failed">{p.failureCode}</Badge>}</div>}
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Payment">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-slate-500">Amount</dt><dd className="tabular-nums">{inr(p.amount)}</dd>
            <dt className="text-slate-500">Customer debited</dt><dd>{p.debited ? <span className="text-amber-300">Yes</span> : "No"}</dd>
            <dt className="text-slate-500">Refunded</dt><dd className="tabular-nums">{inr(p.refundedAmount)}</dd>
            <dt className="text-slate-500">Refundable</dt><dd className="tabular-nums">{inr(refundable)}</dd>
            <dt className="text-slate-500">Retries</dt><dd>{p.retries}</dd>
            <dt className="text-slate-500">Order</dt><dd><Link className="text-violet-300" href={`/orders?highlight=${order.id}`}>{order.id}</Link> <Badge>{order.status}</Badge></dd>
          </dl>
        </Card>
        <Card title="Customer">
          <Link href={`/customers/${customer.id}`} className="text-sm text-violet-300 hover:underline">{customer.name} ({customer.id})</Link>
          <div className="text-xs text-slate-400">{customer.email} · {customer.city} · {customer.tier}</div>
          {customer.flagged && <div className="mt-1"><Badge tone="failed">flagged: {customer.flagReason}</Badge></div>}
          <div className="mt-3 text-xs text-slate-500">Items</div>
          <ul className="text-sm">{order.items.map((i: any, k: number) => <li key={k}>{i.qty}× {i.name} <span className="text-slate-500">{inr(i.price)}</span></li>)}</ul>
        </Card>
        <Card title="Manual actions">
          <div className="flex flex-wrap gap-2">
            <button disabled={refundable <= 0} onClick={() => run("issueRefund", { paymentId: p.id, reason: "Manual refund" })} className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-30">Refund {inr(refundable)}</button>
            <button disabled={p.status !== "failed" || p.debited} title={p.debited ? "Customer was already charged; refund instead" : undefined} onClick={() => run("retryPayment", { paymentId: p.id })} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs hover:bg-slate-800 disabled:opacity-30">Retry payment</button>
          </div>
          <div className="mt-3 flex gap-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Internal note…" className="min-w-40 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs" />
            <button disabled={!note} onClick={() => { run("addNote", { entity: "payment", id: p.id, text: note }); setNote(""); }} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs hover:bg-slate-800 disabled:opacity-30">Add</button>
          </div>
          {msg && <div className={`mt-2 text-xs ${msg.ok ? "text-emerald-300" : "text-rose-300"}`}>{msg.text}</div>}
          <div className="mt-2 text-[10px] text-slate-500">Manual clicks use the same policy, verify and audit pipeline as the AI.</div>
        </Card>
      </div>
      <Card title="Gateway logs" className={logsFocused ? "border-amber-400/60 ring-2 ring-amber-400/20" : ""}>
        <table className="w-full">
          <thead><tr><Th>Time</Th><Th>Level</Th><Th>Code</Th><Th>Message</Th></tr></thead>
          <tbody>
            {logs.map((l: any) => (
              <tr key={l.id} className={`border-b border-slate-800/70 ${l.level === "error" && logsFocused ? "bg-rose-500/10" : ""}`}>
                <Td className="font-mono text-xs">{new Date(l.ts).toLocaleTimeString("en-IN")}</Td>
                <Td><Badge tone={l.level === "error" ? "failed" : l.level === "warn" ? "pending" : "captured"}>{l.level}</Badge></Td>
                <Td className="font-mono text-xs">{l.code}</Td>
                <Td className="min-w-64 whitespace-normal text-xs">{l.message}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={`Notes (${p.notes.length})`}>
          {p.notes.length === 0 ? <div className="text-sm text-slate-500">No notes.</div> : (
            <ul className="space-y-2">{p.notes.map((n: any) => <li key={n.id} className="text-sm"><span className="text-slate-500">{fmtDate(n.at)} · {n.by}:</span> {n.text}</li>)}</ul>
          )}
          {refunds.length > 0 && (
            <>
              <div className="mt-3 text-xs text-slate-500">Refunds</div>
              <ul>{refunds.map((r: any) => <li key={r.id} className="text-sm">{r.id}: {inr(r.amount)} · {r.reason} · by {r.createdBy}{r.approvedBy ? ` (approved: ${r.approvedBy})` : ""}</li>)}</ul>
            </>
          )}
        </Card>
        <Card title="Activity on this payment" right={<Link href="/audit" className="text-xs text-violet-300">Audit →</Link>}>
          {audit.length === 0 ? <div className="text-sm text-slate-500">No actions yet.</div> : (
            <ul className="space-y-1.5">{audit.map((e: any) => <li key={e.id} className="text-xs"><Badge tone={e.status}>{e.status}</Badge> <span className="text-slate-300">{e.action}</span> <span className="text-slate-500">· {e.actor} · {fmtDate(e.ts)}</span><div className="text-slate-400">{e.summary}</div></li>)}</ul>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense><PaymentDetail /></Suspense>;
}

