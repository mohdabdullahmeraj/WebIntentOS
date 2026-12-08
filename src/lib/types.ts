// Core domain types for PayOps (the app WebIntentOS drives).

export type Role = "viewer" | "agent" | "manager";

export type FailureCode =
  | "INSUFFICIENT_FUNDS"
  | "CARD_DECLINED"
  | "BANK_DOWN"
  | "GATEWAY_TIMEOUT"
  | "WEBHOOK_MISMATCH";

export type PaymentStatus = "captured" | "failed" | "refunded" | "partially_refunded" | "pending";
export type OrderStatus = "paid" | "pending" | "refunded" | "partially_refunded" | "cancelled";
export type Method = "card" | "upi" | "netbanking" | "wallet";

export interface Note {
  id: string;
  by: string;
  text: string;
  at: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  city: string;
  tier: "standard" | "gold" | "platinum";
  flagged: boolean;
  flagReason?: string;
  notes: Note[];
  joinedAt: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
}

export interface OrderItem {
  productId: string;
  qty: number;
  price: number;
}

export interface Order {
  id: string;
  customerId: string;
  items: OrderItem[];
  total: number;
  status: OrderStatus;
  paymentId: string;
  createdAt: string;
  notes: Note[];
}

export interface Payment {
  id: string;
  orderId: string;
  customerId: string;
  amount: number;
  method: Method;
  gateway: "PayGate" | "SwiftPay";
  status: PaymentStatus;
  failureCode?: FailureCode;
  debited: boolean; // money left the customer's account
  refundedAmount: number;
  retries: number;
  createdAt: string;
  notes: Note[];
}

export interface GatewayLog {
  id: string;
  paymentId: string;
  ts: string;
  level: "info" | "warn" | "error";
  code: string;
  message: string;
}

export interface Refund {
  id: string;
  paymentId: string;
  orderId: string;
  productId: string;
  amount: number;
  reason: string;
  createdBy: string;
  approvedBy?: string;
  createdAt: string;
}

export interface Report {
  id: string;
  title: string;
  month: string; // YYYY-MM
  createdAt: string;
  createdBy: string;
  data: {
    revenue: number;
    orders: number;
    payments: number;
    failed: number;
    failureRate: number;
    refunds: number;
    refundCount: number;
    topProducts: { name: string; revenue: number }[];
    topFailureCodes: { code: string; count: number }[];
  };
}

export interface OutboxEmail {
  id: string;
  to: string;
  subject: string;
  reportId: string;
  sentAt: string;
  sentBy: string;
}

export interface AuditEvent {
  id: string;
  runId: string;
  stepId: string;
  goal?: string;
  kind: "action" | "undo" | "denied" | "approval_required" | "error" | "precondition_failed";
  action: string;
  params: Record<string, unknown>;
  actor: Role;
  approvedBy?: string;
  status: string;
  summary: string;
  error?: string;
  before?: unknown;
  after?: unknown;
  output?: unknown;
  durationMs: number;
  ts: string;
  reversible: boolean;
  undone: boolean;
}

export interface Chaos {
  gatewayTimeout: boolean;
  emailDown: boolean;
  slowNetwork: boolean;
  lostWrite?: boolean;
}
