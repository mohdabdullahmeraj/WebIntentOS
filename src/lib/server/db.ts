import fs from "node:fs";
import path from "node:path";
import { seedWorld } from "./seed";
import type {
  AuditEvent, Chaos, Customer, GatewayLog, Order, OutboxEmail, Payment, Product, Refund, Report,
} from "../types";

// A tiny JSON-file database. Good enough for a hackathon demo, zero setup.
// State lives in memory and is flushed to data/db.json after every write.

export interface DB {
  version: number;
  seededAt: string;
  products: Product[];
  customers: Customer[];
  orders: Order[];
  payments: Payment[];
  refunds: Refund[];
  gatewayLogs: GatewayLog[];
  reports: Report[];
  outbox: OutboxEmail[];
  audit: AuditEvent[];
  chaos: Chaos;
  planCache: Record<string, unknown>;
  counters: Record<string, number>;
}

const DB_VERSION = 1;
const FILE = path.join(process.cwd(), "data", "db.json");

function fresh(): DB {
  const w = seedWorld();
  return {
    version: DB_VERSION,
    seededAt: new Date().toISOString(),
    products: w.products,
    customers: w.customers,
    orders: w.orders,
    payments: w.payments,
    refunds: w.refunds,
    gatewayLogs: w.gatewayLogs,
    reports: [],
    outbox: [],
    audit: [],
    chaos: { gatewayTimeout: false, emailDown: false, slowNetwork: false, lostWrite: false },
    planCache: {},
    counters: { refund: w.refunds.length + 1, report: 1, email: 1, audit: 1, note: 1, log: w.nextLogId },
  };
}

const g = globalThis as unknown as { __payopsDb?: DB };

function load(): DB {
  try {
    if (fs.existsSync(FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FILE, "utf8")) as DB;
      // Keep "today" demo data fresh: reseed on a new day if nobody has used the data yet.
      const stale = new Date(parsed.seededAt).toDateString() !== new Date().toDateString() && parsed.audit.length === 0;
      if (parsed.version === DB_VERSION && !stale) return parsed;
    }
  } catch {
    // corrupted file → reseed
  }
  const db = fresh();
  persist(db);
  return db;
}

export function db(): DB {
  if (!g.__payopsDb) g.__payopsDb = load();
  return g.__payopsDb;
}

export function persist(d: DB = db()) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(d));
  } catch {
    // read-only filesystem (e.g. serverless) → memory only
  }
}

export function resetDb() {
  const keepCache = g.__payopsDb?.planCache ?? {};
  g.__payopsDb = fresh();
  g.__payopsDb.planCache = keepCache; // keep warmed-up plans for the demo
  persist(g.__payopsDb);
  return g.__payopsDb;
}

export function nextId(kind: string, prefix: string, pad = 3) {
  const d = db();
  const n = d.counters[kind] ?? 1;
  d.counters[kind] = n + 1;
  return `${prefix}${String(n).padStart(pad, "0")}`;
}

// ---------- date helpers ----------
export type DateRange = "today" | "yesterday" | "last_7_days" | "last_30_days" | "this_month" | "last_month" | "all";

export function rangeBounds(range: DateRange | string | undefined, now = new Date()): [number, number] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const DAY = 86400000;
  switch (range) {
    case "today": return [start.getTime(), Infinity];
    case "yesterday": return [start.getTime() - DAY, start.getTime()];
    case "last_7_days": return [now.getTime() - 7 * DAY, Infinity];
    case "last_30_days": return [now.getTime() - 30 * DAY, Infinity];
    case "this_month": return [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), Infinity];
    case "last_month": return [
      new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(),
      new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
    ];
    default:
      if (typeof range === "string" && /^\d{4}-\d{2}$/.test(range)) {
        const [y, m] = range.split("-").map(Number);
        return [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()];
      }
      return [0, Infinity];
  }
}

export function inRange(iso: string, range?: string) {
  const [a, b] = rangeBounds(range);
  const t = new Date(iso).getTime();
  return t >= a && t < b;
}

export function monthKey(range: string, now = new Date()) {
  if (/^\d{4}-\d{2}$/.test(range)) return range;
  const d = range === "this_month" ? now : new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
