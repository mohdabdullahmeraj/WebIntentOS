import type { Customer, Note, Payment, Role } from "../types";
import { db, inRange, monthKey, nextId, rangeBounds } from "./db";
import { MERCHANT_SIDE } from "./seed";

// Server-side implementations of every registry action:
// precondition → snapshot(before) → run → snapshot(after) → verify. Optional undo.

export class ActionError extends Error {
  constructor(message: string, public retryable = false, public code = "ERROR") {
    super(message);
  }
}

export interface Ctx {
  role: Role;
  approvedBy?: string;
}

type P = Record<string, any>; // params already validated by zod
interface Impl {
  precondition?: (p: P) => string | null;
  snapshot?: (p: P) => unknown;
  run: (p: P, ctx: Ctx) => { output: unknown; summary: string };
  verify?: (p: P, output: any) => boolean;
  undo?: (p: P, output: any) => string;
}

const SIDE: Record<string, string> = {
  INSUFFICIENT_FUNDS: "customer", CARD_DECLINED: "customer", BANK_DOWN: "bank", GATEWAY_TIMEOUT: "merchant", WEBHOOK_MISMATCH: "merchant",
};
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

function payment(id: string): Payment {
  const p = db().payments.find((x) => x.id === String(id));
  if (!p) throw new ActionError(`Payment ${id} not found`, false, "NOT_FOUND");
  return p;
}
function customerBy(p: P): Customer {
  const d = db();
  if (p.customerId) {
    const c = d.customers.find((x) => x.id.toLowerCase() === String(p.customerId).toLowerCase());
    if (c) return c;
  }
  if (p.name) {
    const q = String(p.name).toLowerCase();
    const c = d.customers.find((x) => x.name.toLowerCase().includes(q));
    if (c) return c;
  }
  throw new ActionError(`Customer ${p.customerId ?? p.name} not found`, false, "NOT_FOUND");
}
const custName = (id: string) => db().customers.find((c) => c.id === id)?.name ?? id;
const refundable = (p: Payment) => (p.status === "failed" ? (p.debited ? p.amount - p.refundedAmount : 0) : p.amount - p.refundedAmount);

function paymentView(p: Payment) {
  return {
    id: p.id, amount: p.amount, status: p.status, failureCode: p.failureCode ?? null, debited: p.debited,
    refundedAmount: p.refundedAmount, refundable: refundable(p), method: p.method, gateway: p.gateway,
    customerId: p.customerId, customerName: custName(p.customerId), orderId: p.orderId, createdAt: p.createdAt, retries: p.retries,
  };
}

function productRevenue(range?: string) {
  const d = db();
  const map = new Map<string, { revenue: number; units: number; orders: number; refunds: number; refund_count: number }>();
  for (const pr of d.products) map.set(pr.id, { revenue: 0, units: 0, orders: 0, refunds: 0, refund_count: 0 });
  for (const o of d.orders) {
    if (!inRange(o.createdAt, range)) continue;
    const pay = d.payments.find((x) => x.id === o.paymentId);
    if (!pay || pay.status === "failed" || pay.status === "pending") continue;
    for (const it of o.items) {
      const m = map.get(it.productId)!;
      m.revenue += it.price * it.qty;
      m.units += it.qty;
      m.orders += 1;
    }
  }
  for (const r of d.refunds) {
    if (!inRange(r.createdAt, range)) continue;
    const m = map.get(r.productId);
    if (m) { m.refunds += r.amount; m.refund_count += 1; }
  }
  return map;
}

function addNoteTo(list: Note[], text: string, by: string) {
  const n: Note = { id: nextId("note", "N"), by, text, at: new Date().toISOString() };
  list.push(n);
  return n;
}

function entityNotes(entity: string, id: string): Note[] {
  const d = db();
  const e = entity === "payment" ? d.payments.find((x) => x.id === id)
    : entity === "order" ? d.orders.find((x) => x.id === id)
    : d.customers.find((x) => x.id === id);
  if (!e) throw new ActionError(`${entity} ${id} not found`, false, "NOT_FOUND");
  return e.notes;
}

function chaosGateway() {
  if (db().chaos.gatewayTimeout) throw new ActionError("Payment gateway timed out (HTTP 504)", true, "GATEWAY_TIMEOUT");
}

export const IMPL: Record<string, Impl> = {
  searchPayments: {
    run: (p) => {
      const d = db();
      let rows = d.payments.filter((x) =>
        (!p.status || x.status === p.status) &&
        (!p.failureCode || x.failureCode === p.failureCode) &&
        (!p.side || (x.status === "failed" && SIDE[x.failureCode ?? ""] === p.side)) &&
        (p.debited === undefined || x.debited === p.debited) &&
        (!p.customerId || x.customerId === p.customerId) &&
        (!p.method || x.method === p.method) &&
        (!p.minAmount || x.amount >= p.minAmount) &&
        inRange(x.createdAt, p.dateRange));
      rows = rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const count = rows.length;
      const total = rows.reduce((s, x) => s + x.amount, 0);
      const list = rows.slice(0, p.limit ?? 50).map(paymentView);
      return { output: { count, totalAmount: total, ids: list.map((x) => x.id), payments: list }, summary: `Found ${count} payment(s) worth ${inr(total)}` };
    },
  },
  getPayment: {
    run: (p) => {
      const x = payment(p.paymentId);
      return { output: paymentView(x), summary: `Payment #${x.id}: ${inr(x.amount)}, ${x.status}${x.failureCode ? ` (${x.failureCode})` : ""}, ${custName(x.customerId)}` };
    },
  },
  getGatewayLogs: {
    run: (p) => {
      payment(p.paymentId);
      chaosGateway();
      const logs = db().gatewayLogs.filter((l) => l.paymentId === String(p.paymentId));
      return { output: { count: logs.length, logs }, summary: `${logs.length} gateway log line(s); last: ${logs.at(-1)?.code ?? "n/a"}` };
    },
  },
  searchOrders: {
    run: (p) => {
      const d = db();
      let rows = d.orders.filter((o) =>
        (!p.status || o.status === p.status) &&
        (!p.customerId || o.customerId === p.customerId) &&
        (!p.productId || o.items.some((i) => i.productId === p.productId)) &&
        inRange(o.createdAt, p.dateRange));
      rows = rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { output: { count: rows.length, ids: rows.slice(0, p.limit ?? 50).map((o) => o.id), orders: rows.slice(0, p.limit ?? 50) }, summary: `Found ${rows.length} order(s)` };
    },
  },
  getCustomer: {
    run: (p) => {
      const c = customerBy(p);
      const d = db();
      const pays = d.payments.filter((x) => x.customerId === c.id);
      const out = {
        id: c.id, name: c.name, email: c.email, city: c.city, tier: c.tier, flagged: c.flagged,
        orders: pays.length, failedPayments: pays.filter((x) => x.status === "failed").length,
        totalSpent: pays.filter((x) => x.status !== "failed").reduce((s, x) => s + x.amount - x.refundedAmount, 0),
        refunds: d.refunds.filter((r) => pays.some((x) => x.id === r.paymentId)).length,
      };
      return { output: out, summary: `${c.name} (${c.id}): ${out.orders} orders, ${out.failedPayments} failed, spent ${inr(out.totalSpent)}` };
    },
  },
  queryMetrics: {
    run: (p) => {
      const d = db();
      const pays = d.payments.filter((x) => inRange(x.createdAt, p.dateRange));
      const groupBy: string = p.groupBy ?? "day";
      const key = (x: Payment): string[] => {
        switch (groupBy) {
          case "method": return [x.method];
          case "gateway": return [x.gateway];
          case "failureCode": return [x.failureCode ?? "none"];
          case "product":
          case "category": {
            const o = d.orders.find((o) => o.id === x.orderId)!;
            return o.items.map((i) => {
              const pr = d.products.find((q) => q.id === i.productId)!;
              return groupBy === "product" ? pr.name : pr.category;
            });
          }
          default: return [x.createdAt.slice(0, 10)];
        }
      };
      const acc = new Map<string, { n: number; v: number; fail: number }>();
      const bump = (k: string, v: number, fail: boolean) => {
        const a = acc.get(k) ?? { n: 0, v: 0, fail: 0 };
        a.n++; a.v += v; if (fail) a.fail++;
        acc.set(k, a);
      };
      if (p.metric === "refunds") {
        for (const r of d.refunds.filter((r) => inRange(r.createdAt, p.dateRange))) {
          const x = d.payments.find((q) => q.id === r.paymentId)!;
          const pr = d.products.find((q) => q.id === r.productId)!;
          const k = groupBy === "product" ? pr.name : groupBy === "category" ? pr.category : groupBy === "day" ? r.createdAt.slice(0, 10) : key(x)[0];
          bump(k, r.amount, false);
        }
      } else {
        for (const x of pays) for (const k of key(x)) bump(k, x.status === "failed" ? 0 : x.amount, x.status === "failed");
      }
      let rows = [...acc.entries()].map(([label, a]) => ({
        label,
        value: p.metric === "revenue" || p.metric === "refunds" ? a.v
          : p.metric === "orders" ? a.n
          : p.metric === "failed_payments" ? a.fail
          : Math.round((a.fail / Math.max(1, a.n)) * 1000) / 10,
      }));
      if (p.metric === "failed_payments") rows = rows.filter((r) => r.value > 0);
      rows.sort((a, b) => (groupBy === "day" ? a.label.localeCompare(b.label) : b.value - a.value));
      const total = p.metric === "failure_rate"
        ? Math.round((pays.filter((x) => x.status === "failed").length / Math.max(1, pays.length)) * 1000) / 10
        : rows.reduce((s, r) => s + r.value, 0);
      const title = `${p.metric.replace("_", " ")} by ${groupBy} (${p.dateRange ?? "all time"})`;
      return { output: { title, metric: p.metric, groupBy, rows, total, chart: true }, summary: `${title}: total ${p.metric === "revenue" || p.metric === "refunds" ? inr(total) : total}${p.metric === "failure_rate" ? "%" : ""}` };
    },
  },
  diagnoseFailure: {
    run: (p) => {
      const x = payment(p.paymentId);
      const logs = db().gatewayLogs.filter((l) => l.paymentId === x.id);
      const errLog = logs.find((l) => l.level === "error");
      if (x.status !== "failed" || !x.failureCode) {
        return { output: { cause: "NO_FAILURE", side: "none", debited: x.debited, refundable: refundable(x) > 0, explanation: `Payment is ${x.status}; nothing failed.`, recommendation: "No action needed." }, summary: `#${x.id} did not fail (status ${x.status})` };
      }
      const table: Record<string, { side: string; explanation: string; recommendation: string }> = {
        INSUFFICIENT_FUNDS: { side: "customer", explanation: "Issuer declined: the customer's account had insufficient funds. No money was taken.", recommendation: "Ask the customer to retry with another method. No refund needed." },
        CARD_DECLINED: { side: "customer", explanation: "Issuer declined the card (blocked or risk rule). No money was taken.", recommendation: "Ask the customer to contact their bank or use another method." },
        BANK_DOWN: { side: "bank", explanation: "The issuer bank was unreachable; no debit happened.", recommendation: "Retry the payment." },
        GATEWAY_TIMEOUT: { side: "merchant", explanation: "Bank debited the customer, but OUR server did not acknowledge the capture callback within 30s, so the order was never confirmed.", recommendation: "Refund the customer (money is held) or manually confirm the order; fix callback latency." },
        WEBHOOK_MISMATCH: { side: "merchant", explanation: "Bank debited the customer, but OUR webhook rejected the callback due to a stale signing secret.", recommendation: "Refund the customer and rotate the webhook secret." },
      };
      const t = table[x.failureCode];
      const out = {
        cause: x.failureCode, side: t.side, debited: x.debited, refundable: refundable(x) > 0, refundableAmount: refundable(x),
        evidence: errLog ? `${errLog.code}: ${errLog.message}` : null, explanation: t.explanation, recommendation: t.recommendation,
      };
      return { output: out, summary: `Root cause ${x.failureCode} → ${t.side}-side${x.debited ? `, customer debited ${inr(x.amount)}` : ", no debit"}` };
    },
  },
  compareProducts: {
    run: (p) => {
      const d = db();
      const stats = productRevenue(p.dateRange);
      let prods = d.products;
      if (p.productIds?.length) prods = prods.filter((x) => p.productIds.includes(x.id));
      else if (p.names?.length) prods = prods.filter((x) => p.names.some((n: string) => x.name.toLowerCase().includes(n.toLowerCase())));
      let rows = prods.map((x) => ({ productId: x.id, name: x.name, value: (stats.get(x.id) as any)[p.metric] as number }));
      rows.sort((a, b) => b.value - a.value);
      if (p.top) rows = rows.slice(0, p.top);
      else if (!p.productIds?.length && !p.names?.length) rows = rows.slice(0, 10);
      const title = `${p.top ? `Top ${p.top} products` : "Products"} by ${p.metric.replace("_", " ")} (${p.dateRange ?? "all time"})`;
      return {
        output: { title, metric: p.metric, rows, chart: true },
        summary: `${title}: ${rows.slice(0, 3).map((r) => `${r.name} ${p.metric.includes("count") || p.metric === "units" || p.metric === "orders" ? r.value : inr(r.value)}`).join(", ")}`,
      };
    },
  },
  issueRefund: {
    precondition: (p) => {
      const x = payment(p.paymentId);
      const max = refundable(x);
      if (x.status === "failed" && !x.debited) return `Payment #${x.id} failed without debiting the customer; nothing to refund`;
      if (max <= 0) return `Payment #${x.id} is already fully refunded`;
      if (p.amount && p.amount > max) return `Refund ${inr(p.amount)} exceeds refundable ${inr(max)}`;
      return null;
    },
    snapshot: (p) => {
      const x = payment(p.paymentId);
      const o = db().orders.find((o) => o.id === x.orderId);
      return { payment: { status: x.status, refundedAmount: x.refundedAmount }, order: { status: o?.status } };
    },
    run: (p, ctx) => {
      chaosGateway();
      const d = db();
      const x = payment(p.paymentId);
      const amount = p.amount ?? refundable(x);
      const o = d.orders.find((o) => o.id === x.orderId)!;
      x.refundedAmount += amount;
      const full = x.refundedAmount >= x.amount;
      x.status = full ? "refunded" : "partially_refunded";
      o.status = full ? (o.status === "pending" ? "cancelled" : "refunded") : "partially_refunded";
      const r = {
        id: nextId("refund", "R"), paymentId: x.id, orderId: o.id, productId: o.items[0].productId, amount,
        reason: p.reason, createdBy: ctx.role, approvedBy: ctx.approvedBy, createdAt: new Date().toISOString(),
      };
      d.refunds.push(r);
      return { output: { refundId: r.id, amount, paymentStatus: x.status }, summary: `Refunded ${inr(amount)} on #${x.id} (${r.id})` };
    },
    verify: (p, out) => {
      const x = payment(p.paymentId);
      return ["refunded", "partially_refunded"].includes(x.status) && db().refunds.some((r) => r.id === out.refundId);
    },
  },
  retryPayment: {
    precondition: (p) => {
      const x = payment(p.paymentId);
      if (x.status !== "failed") return `Payment #${x.id} is ${x.status}, not failed`;
      if (x.debited) return `Customer was already debited for #${x.id}; retrying would double-charge. Refund instead.`;
      return null;
    },
    snapshot: (p) => { const x = payment(p.paymentId); return { status: x.status, retries: x.retries }; },
    run: (p) => {
      chaosGateway();
      const x = payment(p.paymentId);
      x.retries++;
      if (x.failureCode === "BANK_DOWN") {
        x.status = "captured"; x.debited = true; x.failureCode = undefined;
        const o = db().orders.find((o) => o.id === x.orderId)!;
        o.status = "paid";
        db().gatewayLogs.push({ id: nextId("log", "L"), paymentId: x.id, ts: new Date().toISOString(), level: "info", code: "RETRY_CAPTURED", message: "Retry succeeded; funds captured" });
        return { output: { success: true, status: x.status }, summary: `Retry succeeded: #${x.id} captured` };
      }
      db().gatewayLogs.push({ id: nextId("log", "L"), paymentId: x.id, ts: new Date().toISOString(), level: "error", code: "RETRY_DECLINED", message: `Retry declined: ${x.failureCode}` });
      return { output: { success: false, status: x.status, reason: x.failureCode }, summary: `Retry declined again (${x.failureCode})` };
    },
    verify: (p, out) => { const x = payment(p.paymentId); return out.success ? x.status === "captured" : x.retries > 0; },
  },
  addNote: {
    snapshot: (p) => ({ notes: entityNotes(p.entity, p.id).length }),
    run: (p, ctx) => {
      const n = addNoteTo(entityNotes(p.entity, p.id), p.text, ctx.role);
      return { output: { noteId: n.id }, summary: `Note added to ${p.entity} ${p.id}` };
    },
    verify: (p, out) => entityNotes(p.entity, p.id).some((n) => n.id === out.noteId),
    undo: (p, out) => {
      const list = entityNotes(p.entity, p.id);
      const i = list.findIndex((n) => n.id === out.noteId);
      if (i >= 0) list.splice(i, 1);
      return `Removed note ${out.noteId}`;
    },
  },
  flagCustomer: {
    precondition: (p) => (customerBy(p).flagged ? `${p.customerId} is already flagged` : null),
    snapshot: (p) => { const c = customerBy(p); return { flagged: c.flagged }; },
    run: (p) => {
      const c = customerBy(p);
      c.flagged = true; c.flagReason = p.reason;
      return { output: { customerId: c.id, flagged: true }, summary: `Flagged ${c.name} (${c.id})` };
    },
    verify: (p) => customerBy(p).flagged,
    undo: (p) => { const c = customerBy(p); c.flagged = false; c.flagReason = undefined; return `Unflagged ${c.id}`; },
  },
  generateReport: {
    run: (p, ctx) => {
      const d = db();
      const month = monthKey(p.month);
      const pays = d.payments.filter((x) => inRange(x.createdAt, month));
      const ok = pays.filter((x) => x.status !== "failed" && x.status !== "pending");
      const failed = pays.filter((x) => x.status === "failed");
      const refunds = d.refunds.filter((r) => inRange(r.createdAt, month));
      const stats = productRevenue(month);
      const topProducts = d.products.map((x) => ({ name: x.name, revenue: stats.get(x.id)!.revenue })).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
      const codes = new Map<string, number>();
      failed.forEach((x) => codes.set(x.failureCode!, (codes.get(x.failureCode!) ?? 0) + 1));
      const [a] = rangeBounds(month);
      const title = `Monthly report: ${new Date(a).toLocaleString("en-US", { month: "long", year: "numeric" })}`;
      const report = {
        id: nextId("report", "RPT-"), title, month, createdAt: new Date().toISOString(), createdBy: ctx.role,
        data: {
          revenue: ok.reduce((s, x) => s + x.amount, 0), orders: pays.length, payments: pays.length, failed: failed.length,
          failureRate: Math.round((failed.length / Math.max(1, pays.length)) * 1000) / 10,
          refunds: refunds.reduce((s, r) => s + r.amount, 0), refundCount: refunds.length, topProducts,
          topFailureCodes: [...codes.entries()].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count),
        },
      };
      d.reports.unshift(report);
      return { output: { reportId: report.id, title, ...report.data }, summary: `${report.id} created: revenue ${inr(report.data.revenue)}, ${report.data.failed} failed, refunds ${inr(report.data.refunds)}` };
    },
    verify: (_p, out) => db().reports.some((r) => r.id === out.reportId),
    undo: (_p, out) => {
      const d = db();
      d.reports = d.reports.filter((r) => r.id !== out.reportId);
      return `Deleted ${out.reportId}`;
    },
  },
  exportCSV: {
    run: (p) => {
      const d = db();
      let rows: Record<string, unknown>[];
      if (p.source === "payments") rows = d.payments.filter((x) => (!p.status || x.status === p.status) && inRange(x.createdAt, p.dateRange)).map((x) => ({ id: x.id, orderId: x.orderId, customer: custName(x.customerId), amount: x.amount, method: x.method, status: x.status, failureCode: x.failureCode ?? "", createdAt: x.createdAt }));
      else if (p.source === "orders") rows = d.orders.filter((x) => (!p.status || x.status === p.status) && inRange(x.createdAt, p.dateRange)).map((x) => ({ id: x.id, customer: custName(x.customerId), total: x.total, status: x.status, items: x.items.length, createdAt: x.createdAt }));
      else rows = d.refunds.filter((x) => inRange(x.createdAt, p.dateRange)).map((x) => ({ id: x.id, paymentId: x.paymentId, amount: x.amount, reason: x.reason, createdBy: x.createdBy, createdAt: x.createdAt }));
      const cols = rows[0] ? Object.keys(rows[0]) : ["empty"];
      const esc = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
      const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
      const filename = `${p.source}${p.status ? `-${p.status}` : ""}${p.dateRange ? `-${p.dateRange}` : ""}.csv`;
      return { output: { filename, rowCount: rows.length, csv }, summary: `Exported ${rows.length} ${p.source} row(s) to ${filename}` };
    },
  },
  emailReport: {
    precondition: (p) => (db().reports.some((r) => r.id === p.reportId) ? null : `Report ${p.reportId} not found`),
    run: (p, ctx) => {
      const d = db();
      if (d.chaos.emailDown) throw new ActionError("Email service unavailable (SMTP 421)", true, "EMAIL_DOWN");
      const r = d.reports.find((r) => r.id === p.reportId)!;
      const e = { id: nextId("email", "EM-"), to: p.to, subject: r.title, reportId: r.id, sentAt: new Date().toISOString(), sentBy: ctx.role };
      d.outbox.unshift(e);
      return { output: { emailId: e.id, to: p.to }, summary: `Emailed ${r.id} to ${p.to}` };
    },
    verify: (_p, out) => db().outbox.some((e) => e.id === out.emailId),
  },
};

export { MERCHANT_SIDE };
