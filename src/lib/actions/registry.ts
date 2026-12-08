import { z } from "zod";

// The ACTION REGISTRY: the only things the AI is allowed to do.
// Shared by client (UI driving, plan rendering) and server (validation, policy, execution).

export type Risk = "low" | "medium" | "high";
export type Group = "read" | "analyze" | "write" | "output" | "ui";

export interface ActionDef<S extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  group: Group;
  label: string;
  description: string;
  params: S;
  paramsDoc: string; // compact signature for the LLM prompt
  permission: string;
  risk: Risk;
  reversible: boolean;
  clientOnly?: boolean;
  // Where the app should navigate while running this step (so the user sees it happen).
  uiRoute?: (p: z.infer<S>) => string | null;
}

const dateRange = z
  .string()
  .regex(/^(today|yesterday|last_7_days|last_30_days|this_month|last_month|all|\d{4}-\d{2})$/, "must be today|yesterday|last_7_days|last_30_days|this_month|last_month|all|YYYY-MM")
  .optional();

const id = z.union([z.string(), z.number()]).transform((v) => String(v).replace(/^#/, ""));

const qs = (o: Record<string, unknown>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : "";
};

function def<S extends z.ZodTypeAny>(d: ActionDef<S>): ActionDef<S> {
  return d;
}

export const ACTIONS = {
  searchPayments: def({
    name: "searchPayments", group: "read", label: "Search payments",
    description: "Find payments by status, failure code, customer, method, amount and date range. Output: {count, ids, payments: [{id, amount, status, failureCode, debited, refundable, customerId, customerName}]} (newest first).",
    params: z.object({
      status: z.enum(["captured", "failed", "refunded", "partially_refunded", "pending"]).optional(),
      failureCode: z.enum(["INSUFFICIENT_FUNDS", "CARD_DECLINED", "BANK_DOWN", "GATEWAY_TIMEOUT", "WEBHOOK_MISMATCH"]).optional(),
      side: z.enum(["customer", "bank", "merchant"]).optional(),
      debited: z.boolean().optional(),
      customerId: z.string().optional(),
      method: z.enum(["card", "upi", "netbanking", "wallet"]).optional(),
      minAmount: z.number().optional(),
      dateRange,
      limit: z.number().int().min(1).max(100).optional(),
    }),
    paramsDoc: "{status?: captured|failed|refunded|partially_refunded|pending, failureCode?: INSUFFICIENT_FUNDS|CARD_DECLINED|BANK_DOWN|GATEWAY_TIMEOUT|WEBHOOK_MISMATCH, side?: customer|bank|merchant (who caused the failure), debited?: boolean, customerId?: string, method?: card|upi|netbanking|wallet, minAmount?: number, dateRange?, limit?: number}",
    permission: "read", risk: "low", reversible: false,
    uiRoute: (p) => `/payments${qs({ status: p.status, failureCode: p.failureCode, customerId: p.customerId, method: p.method, dateRange: p.dateRange, minAmount: p.minAmount })}`,
  }),
  getPayment: def({
    name: "getPayment", group: "read", label: "Open payment",
    description: "Get one payment with its order, customer and refund info. Output fields: id, amount, status, failureCode, debited, refundedAmount, refundable, customerId, customerName, orderId.",
    params: z.object({ paymentId: id }),
    paramsDoc: "{paymentId: string}",
    permission: "read", risk: "low", reversible: false,
    uiRoute: (p) => `/payments/${p.paymentId}`,
  }),
  getGatewayLogs: def({
    name: "getGatewayLogs", group: "read", label: "Read gateway logs",
    description: "Fetch raw payment-gateway logs for a payment. Output: {logs: [...]}.",
    params: z.object({ paymentId: id }),
    paramsDoc: "{paymentId: string}",
    permission: "read", risk: "low", reversible: false,
    uiRoute: (p) => `/payments/${p.paymentId}?tab=logs`,
  }),
  searchOrders: def({
    name: "searchOrders", group: "read", label: "Search orders",
    description: "Find orders by status, customer, product and date range.",
    params: z.object({
      status: z.enum(["paid", "pending", "refunded", "partially_refunded", "cancelled"]).optional(),
      customerId: z.string().optional(),
      productId: z.string().optional(),
      dateRange,
      limit: z.number().int().min(1).max(100).optional(),
    }),
    paramsDoc: "{status?: paid|pending|refunded|partially_refunded|cancelled, customerId?: string, productId?: string, dateRange?, limit?: number}",
    permission: "read", risk: "low", reversible: false,
    uiRoute: (p) => `/orders${qs({ status: p.status, customerId: p.customerId, productId: p.productId, dateRange: p.dateRange })}`,
  }),
  getCustomer: def({
    name: "getCustomer", group: "read", label: "Open customer",
    description: "Get a customer by id (C001) or by (partial) name, with lifetime stats. Output fields: id, name, email, flagged, totalSpent, orders, failedPayments, refunds.",
    params: z.object({ customerId: z.string().optional(), name: z.string().optional() }),
    paramsDoc: "{customerId?: string, name?: string}",
    permission: "read", risk: "low", reversible: false,
    uiRoute: () => null, // resolved after run (name → id)
  }),
  queryMetrics: def({
    name: "queryMetrics", group: "analyze", label: "Query metrics",
    description: "Aggregate a metric grouped by a dimension. Output: {rows: [{label, value}], total}. Shown as a chart on the Reports page.",
    params: z.object({
      metric: z.enum(["revenue", "orders", "failed_payments", "failure_rate", "refunds"]),
      groupBy: z.enum(["day", "method", "failureCode", "product", "category", "gateway"]).optional(),
      dateRange,
    }),
    paramsDoc: "{metric: revenue|orders|failed_payments|failure_rate|refunds, groupBy?: day|method|failureCode|product|category|gateway, dateRange?}",
    permission: "read", risk: "low", reversible: false,
    uiRoute: () => "/reports",
  }),
  diagnoseFailure: def({
    name: "diagnoseFailure", group: "analyze", label: "Diagnose failure",
    description: "Analyse a failed payment's gateway logs and decide the root cause. Output: {cause, side: customer|bank|merchant|none, debited, refundable, explanation, recommendation}.",
    params: z.object({ paymentId: id }),
    paramsDoc: "{paymentId: string}",
    permission: "read", risk: "low", reversible: false,
    uiRoute: (p) => `/payments/${p.paymentId}?tab=logs`,
  }),
  compareProducts: def({
    name: "compareProducts", group: "analyze", label: "Compare products",
    description: "Rank or compare products by a metric. Give productIds/names to compare specific products, or 'top' to get the top N. Output: {rows: [{productId, name, value}]}. Shown as a chart.",
    params: z.object({
      metric: z.enum(["revenue", "refunds", "refund_count", "units", "orders"]),
      productIds: z.array(z.string()).optional(),
      names: z.array(z.string()).optional(),
      top: z.number().int().min(1).max(30).optional(),
      dateRange,
    }),
    paramsDoc: "{metric: revenue|refunds|refund_count|units|orders, productIds?: string[], names?: string[], top?: number, dateRange?}",
    permission: "read", risk: "low", reversible: false,
    uiRoute: () => "/reports",
  }),
  issueRefund: def({
    name: "issueRefund", group: "write", label: "Issue refund",
    description: "Refund a payment (full by default, or a partial amount). Allowed for captured payments, or failed payments where money was debited. IRREVERSIBLE.",
    params: z.object({ paymentId: id, amount: z.number().positive().optional(), reason: z.string().min(1) }),
    paramsDoc: "{paymentId: string, amount?: number (omit for full refund), reason: string}",
    permission: "refund:create", risk: "high", reversible: false,
    uiRoute: (p) => `/payments/${p.paymentId}`,
  }),
  retryPayment: def({
    name: "retryPayment", group: "write", label: "Retry payment",
    description: "Re-attempt a failed payment where no money was debited. Output: {success, status, reason}.",
    params: z.object({ paymentId: id }),
    paramsDoc: "{paymentId: string}",
    permission: "payment:retry", risk: "medium", reversible: false,
    uiRoute: (p) => `/payments/${p.paymentId}`,
  }),
  addNote: def({
    name: "addNote", group: "write", label: "Add note",
    description: "Attach an internal note to a payment, order or customer.",
    params: z.object({ entity: z.enum(["payment", "order", "customer"]), id, text: z.string().min(1) }),
    paramsDoc: "{entity: payment|order|customer, id: string, text: string}",
    permission: "note:create", risk: "low", reversible: true,
    uiRoute: (p) => (p.entity === "payment" ? `/payments/${p.id}` : p.entity === "customer" ? `/customers/${p.id}` : `/orders?highlight=${p.id}`),
  }),
  flagCustomer: def({
    name: "flagCustomer", group: "write", label: "Flag customer",
    description: "Flag a customer account for risk review.",
    params: z.object({ customerId: z.string(), reason: z.string().min(1) }),
    paramsDoc: "{customerId: string, reason: string}",
    permission: "customer:flag", risk: "medium", reversible: true,
    uiRoute: (p) => `/customers/${p.customerId}`,
  }),
  generateReport: def({
    name: "generateReport", group: "output", label: "Generate report",
    description: "Build a monthly business report (revenue, orders, failures, refunds, top products). Output: {reportId, title, ...}.",
    params: z.object({ month: z.string().describe("this_month | last_month | YYYY-MM") }),
    paramsDoc: "{month: this_month|last_month|YYYY-MM}",
    permission: "report:create", risk: "low", reversible: true,
    uiRoute: () => "/reports",
  }),
  exportCSV: def({
    name: "exportCSV", group: "output", label: "Export CSV",
    description: "Export payments, orders or refunds as CSV (optionally filtered). Output gives a download link.",
    params: z.object({
      source: z.enum(["payments", "orders", "refunds"]),
      status: z.string().optional(),
      dateRange,
    }),
    paramsDoc: "{source: payments|orders|refunds, status?: string, dateRange?}",
    permission: "export", risk: "low", reversible: false,
  }),
  emailReport: def({
    name: "emailReport", group: "output", label: "Email report",
    description: "Email a generated report. Internal recipients end with @payops.test. Cannot be unsent.",
    params: z.object({ reportId: z.string(), to: z.string().email() }),
    paramsDoc: "{reportId: string, to: email}",
    permission: "report:email", risk: "medium", reversible: false,
    uiRoute: () => "/reports",
  }),
  navigate: def({
    name: "navigate", group: "ui", label: "Navigate",
    description: "Open a page in the app for the user. Use as the final step when the user just wants to 'see' or 'open' something.",
    params: z.object({ page: z.enum(["dashboard", "payments", "orders", "customers", "refunds", "reports", "audit"]), id: z.string().optional() }),
    paramsDoc: "{page: dashboard|payments|orders|customers|refunds|reports|audit, id?: string}",
    permission: "read", risk: "low", reversible: false, clientOnly: true,
    uiRoute: (p) => (p.page === "dashboard" ? "/" : p.id && ["payments", "customers"].includes(p.page) ? `/${p.page}/${p.id}` : `/${p.page}`),
  }),
} as const;

export type ActionName = keyof typeof ACTIONS;
export const ACTION_NAMES = Object.keys(ACTIONS) as ActionName[];

export function getAction(name: string): ActionDef | undefined {
  return (ACTIONS as Record<string, ActionDef>)[name];
}
