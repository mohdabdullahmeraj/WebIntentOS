import type {
  Customer, FailureCode, GatewayLog, Method, Order, Payment, Product, Refund,
} from "../types";

// Deterministic RNG so every reset produces the same demo world.
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PRODUCTS: [string, string, number][] = [
  ["Aurora Wireless Earbuds", "Electronics", 2499],
  ["Nimbus Smartwatch", "Electronics", 7499],
  ["Pulse Bluetooth Speaker", "Electronics", 3299],
  ["Volt 20K Power Bank", "Electronics", 1899],
  ["Lumen Desk Lamp", "Home", 1299],
  ["Terra Ceramic Mug Set", "Home", 899],
  ["Cove Cotton Bedsheet", "Home", 1599],
  ["Brew Pour-Over Kit", "Home", 2199],
  ["Haven Throw Blanket", "Home", 1799],
  ["Stride Running Shoes", "Fashion", 3999],
  ["Drift Denim Jacket", "Fashion", 2899],
  ["Loom Linen Shirt", "Fashion", 1499],
  ["Atlas Canvas Backpack", "Fashion", 2299],
  ["Shade Polarized Sunglasses", "Fashion", 1199],
  ["Ember Leather Wallet", "Fashion", 999],
  ["The Quiet Compiler (Book)", "Books", 499],
  ["Notes on Systems (Book)", "Books", 649],
  ["Field Guide to Focus (Book)", "Books", 399],
  ["Kitchen Science (Book)", "Books", 549],
  ["Core Yoga Mat", "Fitness", 1399],
  ["Flex Resistance Bands", "Fitness", 699],
  ["Iron Adjustable Dumbbells", "Fitness", 5499],
  ["Hydra Steel Bottle", "Fitness", 799],
  ["Peak Foam Roller", "Fitness", 899],
  ["Orbit Laptop Stand", "Electronics", 1999],
  ["Glide Wireless Mouse", "Electronics", 1299],
  ["Echo Mechanical Keyboard", "Electronics", 4599],
  ["Bloom Indoor Planter", "Home", 749],
  ["Sage Scented Candle", "Home", 599],
  ["Arc Travel Duffel", "Fashion", 3499],
];

const FIRST = ["Aarav", "Diya", "Kabir", "Ananya", "Vihaan", "Isha", "Arjun", "Meera", "Rohan", "Sara", "Aditya", "Nisha", "Karan", "Priya", "Dev", "Tara", "Neel", "Zoya", "Ishaan", "Riya", "Yash", "Kavya", "Farhan", "Aisha", "Vikram"];
const LAST = ["Sharma", "Iyer", "Khan", "Patel", "Reddy", "Das", "Mehta", "Nair", "Gupta", "Singh", "Joshi", "Bose", "Kapoor", "Rao", "Ali"];
const CITIES = ["Mumbai", "Delhi", "Bengaluru", "Hyderabad", "Chennai", "Pune", "Kolkata", "Jaipur", "Lucknow", "Ahmedabad"];
const METHODS: Method[] = ["card", "upi", "upi", "netbanking", "wallet", "card"];
const REFUND_REASONS = ["Damaged item", "Wrong size", "Late delivery", "Not as described", "Duplicate order"];

export const MERCHANT_SIDE: FailureCode[] = ["GATEWAY_TIMEOUT", "WEBHOOK_MISMATCH"];

export function logsFor(p: Payment, nextId: () => string): GatewayLog[] {
  const t0 = new Date(p.createdAt).getTime();
  const at = (s: number) => new Date(t0 + s * 1000).toISOString();
  const L = (s: number, level: GatewayLog["level"], code: string, message: string): GatewayLog => ({
    id: nextId(), paymentId: p.id, ts: at(s), level, code, message,
  });
  const init = L(0, "info", "INIT", `Payment initiated via ${p.gateway} (${p.method.toUpperCase()}) for ₹${p.amount}`);
  if (p.status !== "failed") {
    return [init, L(2, "info", "AUTH_OK", "Issuer authorised transaction"), L(3, "info", "CAPTURED", "Funds captured and settled to merchant")];
  }
  switch (p.failureCode) {
    case "INSUFFICIENT_FUNDS":
      return [init, L(2, "error", "AUTH_DECLINED_51", "Issuer declined: insufficient funds in customer account")];
    case "CARD_DECLINED":
      return [init, L(2, "error", "AUTH_DECLINED_05", "Issuer declined: do not honor (card blocked or risk rule)")];
    case "BANK_DOWN":
      return [init, L(30, "error", "ISSUER_UNAVAILABLE", "Issuer bank unreachable; no debit performed")];
    case "GATEWAY_TIMEOUT":
      return [
        init,
        L(2, "info", "AUTH_OK", "Issuer authorised transaction"),
        L(3, "warn", "DEBIT_CONFIRMED", "Bank confirms customer account debited"),
        L(33, "error", "CAPTURE_CALLBACK_TIMEOUT", "Merchant server did not acknowledge capture callback within 30s"),
        L(34, "error", "ORDER_NOT_CONFIRMED", "Order left unconfirmed; payment marked failed while funds are held"),
      ];
    case "WEBHOOK_MISMATCH":
      return [
        init,
        L(2, "info", "AUTH_OK", "Issuer authorised transaction"),
        L(3, "warn", "DEBIT_CONFIRMED", "Bank confirms customer account debited"),
        L(4, "error", "WEBHOOK_SIGNATURE_INVALID", "Merchant webhook endpoint rejected callback: signature mismatch (stale secret)"),
      ];
    default:
      return [init];
  }
}

export function seedWorld(now = Date.now()) {
  const rand = mulberry32(42);
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const DAY = 86400000;

  const products: Product[] = PRODUCTS.map(([name, category, price], i) => ({
    id: `P${String(i + 1).padStart(2, "0")}`, name, category, price,
  }));

  const customers: Customer[] = Array.from({ length: 50 }, (_, i) => {
    const first = FIRST[i % FIRST.length];
    const last = LAST[(i * 7) % LAST.length];
    return {
      id: `C${String(i + 1).padStart(3, "0")}`,
      name: `${first} ${last}`,
      email: `${first}.${last}${i + 1}@example.com`.toLowerCase(),
      city: pick(CITIES),
      tier: rand() < 0.1 ? "platinum" : rand() < 0.3 ? "gold" : "standard",
      flagged: false,
      notes: [],
      joinedAt: new Date(now - (200 + Math.floor(rand() * 400)) * DAY).toISOString(),
    };
  });

  const orders: Order[] = [];
  const payments: Payment[] = [];
  const refunds: Refund[] = [];
  let logId = 1;
  const nextLogId = () => `L${logId++}`;
  const gatewayLogs: GatewayLog[] = [];

  const codes: FailureCode[] = [
    "INSUFFICIENT_FUNDS", "INSUFFICIENT_FUNDS", "INSUFFICIENT_FUNDS",
    "CARD_DECLINED", "CARD_DECLINED", "BANK_DOWN", "BANK_DOWN",
    "GATEWAY_TIMEOUT", "GATEWAY_TIMEOUT", "WEBHOOK_MISMATCH",
  ];

  for (let i = 0; i < 300; i++) {
    const pid = String(4301 + i);
    const oid = `O${1001 + i}`;
    // Spread over the last ~100 days, newest last.
    const created = new Date(now - (100 - (i / 300) * 100) * DAY - rand() * DAY * 0.5);
    const customer = customers[Math.floor(rand() * customers.length)];
    const nItems = 1 + Math.floor(rand() * 3);
    const items = Array.from({ length: nItems }, () => {
      const p = pick(products);
      return { productId: p.id, qty: 1 + (rand() < 0.2 ? 1 : 0), price: p.price };
    });
    const total = items.reduce((s, it) => s + it.qty * it.price, 0);
    const failed = rand() < 0.15;
    const code = failed ? pick(codes) : undefined;
    const payment: Payment = {
      id: pid, orderId: oid, customerId: customer.id, amount: total,
      method: pick(METHODS), gateway: rand() < 0.6 ? "PayGate" : "SwiftPay",
      status: failed ? "failed" : "captured", failureCode: code,
      debited: !failed || (code ? MERCHANT_SIDE.includes(code) : false),
      refundedAmount: 0, retries: 0, createdAt: created.toISOString(), notes: [],
    };
    const order: Order = {
      id: oid, customerId: customer.id, items, total,
      status: failed ? "pending" : "paid", paymentId: pid, createdAt: created.toISOString(), notes: [],
    };
    payments.push(payment);
    orders.push(order);
  }

  // Hand-crafted demo payments, all "today".
  // Always inside today's local date, even if seeded just after midnight.
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const sod = startOfDay.getTime();
  const today = (hoursAgo: number) =>
    new Date(Math.max(now - hoursAgo * 3600000, sod + (now - sod) * (1 - hoursAgo / 10))).toISOString();
  const force = (id: string, f: Partial<Payment>, customerId?: string, productId?: string) => {
    const p = payments.find((x) => x.id === id)!;
    const o = orders.find((x) => x.id === p.orderId)!;
    if (productId) {
      const prod = products.find((x) => x.id === productId)!;
      o.items = [{ productId, qty: 1, price: prod.price }];
      o.total = prod.price;
      p.amount = prod.price;
    }
    if (customerId) { p.customerId = customerId; o.customerId = customerId; }
    Object.assign(p, f);
    if (p.status !== "failed") p.failureCode = undefined;
    p.debited = p.status !== "failed" || (p.failureCode ? MERCHANT_SIDE.includes(p.failureCode) : false);
    o.status = p.status === "failed" ? "pending" : "paid";
    o.createdAt = p.createdAt;
  };
  force("4512", { status: "failed", failureCode: "GATEWAY_TIMEOUT", createdAt: today(2), method: "card", gateway: "PayGate" }, "C007", "P02");
  force("4519", { status: "failed", failureCode: "INSUFFICIENT_FUNDS", createdAt: today(3), method: "upi" }, "C012", "P08");
  force("4527", { status: "failed", failureCode: "WEBHOOK_MISMATCH", createdAt: today(4), method: "wallet", gateway: "SwiftPay" }, "C021", "P03");
  force("4533", { status: "failed", failureCode: "BANK_DOWN", createdAt: today(5), method: "netbanking" }, "C030", "P05");
  force("4541", { status: "failed", failureCode: "GATEWAY_TIMEOUT", createdAt: today(1), method: "upi", gateway: "PayGate" }, "C003", "P01");
  force("4548", { status: "captured", createdAt: today(6), method: "card" }, "C007", "P10");

  // Refunds on ~25 captured payments, biased toward a few products.
  const captured = payments.filter((p) => p.status === "captured" && !["4548"].includes(p.id));
  let rid = 1;
  for (let k = 0; k < 26; k++) {
    const p = captured[Math.floor(rand() * captured.length)];
    if (p.refundedAmount > 0) continue;
    const o = orders.find((x) => x.id === p.orderId)!;
    const item = o.items[0];
    const full = rand() < 0.5;
    const amount = full ? p.amount : item.price;
    p.refundedAmount = amount;
    p.status = amount >= p.amount ? "refunded" : "partially_refunded";
    o.status = amount >= p.amount ? "refunded" : "partially_refunded";
    refunds.push({
      id: `R${String(rid++).padStart(3, "0")}`, paymentId: p.id, orderId: o.id, productId: item.productId,
      amount, reason: pick(REFUND_REASONS), createdBy: "agent", createdAt: new Date(Math.min(now - 3600000, new Date(p.createdAt).getTime() + 3 * DAY)).toISOString(),
    });
  }

  for (const p of payments) gatewayLogs.push(...logsFor(p, nextLogId));

  return { products, customers, orders, payments, refunds, gatewayLogs, nextLogId: logId };
}
