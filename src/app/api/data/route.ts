import type { NextRequest } from "next/server";
import { db, inRange } from "@/lib/server/db";
import { llmConfigured, LLM_MODEL } from "@/lib/server/llm";

// Read-only data API used by the app's pages (the "normal", manual UI).

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const r = q.get("r");
  const id = q.get("id");
  const d = db();
  const cust = (cid: string) => d.customers.find((c) => c.id === cid);
  const range = q.get("dateRange") ?? undefined;

  switch (r) {
    case "status":
      return Response.json({ llm: llmConfigured(), model: LLM_MODEL, chaos: d.chaos, seededAt: d.seededAt });
    case "dashboard": {
      const today = d.payments.filter((p) => inRange(p.createdAt, "today"));
      const month = d.payments.filter((p) => inRange(p.createdAt, "this_month"));
      return Response.json({
        revenueMonth: month.filter((p) => p.status !== "failed" && p.status !== "pending").reduce((s, p) => s + p.amount, 0),
        paymentsToday: today.length,
        failedToday: today.filter((p) => p.status === "failed").length,
        failureRate30: (() => {
          const l = d.payments.filter((p) => inRange(p.createdAt, "last_30_days"));
          return Math.round((l.filter((p) => p.status === "failed").length / Math.max(1, l.length)) * 1000) / 10;
        })(),
        refundsMonth: d.refunds.filter((x) => inRange(x.createdAt, "this_month")).reduce((s, x) => s + x.amount, 0),
        recentFailed: d.payments.filter((p) => p.status === "failed").sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)
          .map((p) => ({ ...p, customerName: cust(p.customerId)?.name })),
        daily: (() => {
          const m = new Map<string, number>();
          for (const p of d.payments.filter((p) => inRange(p.createdAt, "last_30_days") && p.status !== "failed")) {
            const k = p.createdAt.slice(0, 10);
            m.set(k, (m.get(k) ?? 0) + p.amount);
          }
          return [...m.entries()].sort().map(([label, value]) => ({ label, value }));
        })(),
        recentRuns: d.audit.filter((e) => e.kind === "action").slice(0, 5),
      });
    }
    case "payments": {
      const f = (k: string) => q.get(k) || undefined;
      const rows = d.payments
        .filter((p) => (!f("status") || p.status === f("status")) && (!f("failureCode") || p.failureCode === f("failureCode")) &&
          (!f("customerId") || p.customerId === f("customerId")) && (!f("method") || p.method === f("method")) &&
          (!f("minAmount") || p.amount >= Number(f("minAmount"))) && inRange(p.createdAt, range) &&
          (!f("q") || p.id.includes(f("q")!) || (cust(p.customerId)?.name.toLowerCase().includes(f("q")!.toLowerCase()) ?? false)))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((p) => ({ ...p, customerName: cust(p.customerId)?.name }));
      return Response.json({ total: rows.length, rows: rows.slice(0, 200) });
    }
    case "payment": {
      const p = d.payments.find((x) => x.id === id);
      if (!p) return Response.json({ error: "not found" }, { status: 404 });
      const order = d.orders.find((o) => o.id === p.orderId)!;
      return Response.json({
        payment: p,
        order: { ...order, items: order.items.map((i) => ({ ...i, name: d.products.find((x) => x.id === i.productId)?.name })) },
        customer: cust(p.customerId),
        logs: d.gatewayLogs.filter((l) => l.paymentId === p.id),
        refunds: d.refunds.filter((x) => x.paymentId === p.id),
        audit: d.audit.filter((e) => JSON.stringify(e.params).includes(`"${p.id}"`)).slice(0, 20),
      });
    }
    case "orders": {
      const f = (k: string) => q.get(k) || undefined;
      const rows = d.orders
        .filter((o) => (!f("status") || o.status === f("status")) && (!f("customerId") || o.customerId === f("customerId")) &&
          (!f("productId") || o.items.some((i) => i.productId === f("productId"))) && inRange(o.createdAt, range))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((o) => ({ ...o, customerName: cust(o.customerId)?.name, itemNames: o.items.map((i) => d.products.find((x) => x.id === i.productId)?.name) }));
      return Response.json({ total: rows.length, rows: rows.slice(0, 200) });
    }
    case "customers": {
      const rows = d.customers.map((c) => {
        const pays = d.payments.filter((p) => p.customerId === c.id);
        return { ...c, orders: pays.length, failed: pays.filter((p) => p.status === "failed").length, spent: pays.filter((p) => p.status !== "failed").reduce((s, p) => s + p.amount - p.refundedAmount, 0) };
      });
      return Response.json({ total: rows.length, rows });
    }
    case "customer": {
      const c = cust(id ?? "");
      if (!c) return Response.json({ error: "not found" }, { status: 404 });
      return Response.json({ customer: c, payments: d.payments.filter((p) => p.customerId === c.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
    }
    case "refunds":
      return Response.json({ rows: [...d.refunds].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((x) => ({ ...x, productName: d.products.find((p) => p.id === x.productId)?.name })) });
    case "reports":
      return Response.json({ reports: d.reports, outbox: d.outbox });
    case "products":
      return Response.json({ rows: d.products });
    case "audit":
      return Response.json({ events: q.get("runId") ? d.audit.filter((e) => e.runId === q.get("runId")) : d.audit.slice(0, 500) });
    default:
      return Response.json({ error: "unknown resource" }, { status: 400 });
  }
}
