// End-to-end API smoke test. Run with the dev server up:  node scripts/smoke-test.mjs
// WARNING: resets the demo data at the start and the end.
const BASE = process.env.BASE_URL || "http://localhost:3000";
let pass = 0, fail = 0;
const failures = [];

async function post(path, body) {
  const r = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { http: r.status, ...(await r.json()) };
}
async function get(q) {
  const r = await fetch(`${BASE}/api/data?${q}`);
  return { http: r.status, ...(await r.json()) };
}
const ex = (action, params, role = "manager", extra = {}) => post("/api/execute", { runId: "SMOKE", stepId: "t", action, params, role, ...extra });
const admin = (body) => post("/api/admin", body);
function check(name, cond, info) {
  if (cond) pass++;
  else { fail++; failures.push(`${name}${info !== undefined ? ` → ${JSON.stringify(info).slice(0, 220)}` : ""}`); }
}

async function main() {
  await admin({ op: "reset" });
  await admin({ op: "chaos", chaos: { gatewayTimeout: false, emailDown: false, slowNetwork: false, lostWrite: false } });

  // ---------- read APIs used by the pages ----------
  const st = await get("r=status");
  check("status ok", st.http === 200 && typeof st.llm === "boolean", st);
  const dash = await get("r=dashboard");
  check("dashboard failedToday >= 5", dash.failedToday >= 5, dash.failedToday);
  const pays = await get("r=payments&status=failed&dateRange=today");
  check("payments filter: 5 failed today", pays.total === 5, pays.total);
  const p = await get("r=payment&id=4512");
  check("payment detail has logs/order/customer", p.logs?.length === 5 && p.order && p.customer?.id === "C007", { logs: p.logs?.length });
  check("payment 404", (await get("r=payment&id=9999")).http === 404);
  for (const r of ["orders", "customers", "refunds", "reports", "products", "audit"]) check(`data ${r}`, (await get(`r=${r}`)).http === 200);
  check("customer C007", (await get("r=customer&id=C007")).customer?.name !== undefined);
  check("unknown resource 400", (await get("r=nope")).http === 400);

  // ---------- every action, happy path ----------
  let r = await ex("searchPayments", { side: "merchant", debited: true, dateRange: "today" });
  check("searchPayments side=merchant debited today = 3", r.status === "verified" && r.output.count === 3, r.output?.ids);
  r = await ex("searchPayments", { dateRange: "2026-12-07" });
  check("searchPayments rejects full date", r.status === "invalid", r.status);
  check("getPayment", (await ex("getPayment", { paymentId: "#4512" })).output?.id === "4512");
  check("getGatewayLogs", (await ex("getGatewayLogs", { paymentId: 4512 })).output?.count === 5);
  check("searchOrders", (await ex("searchOrders", { status: "pending" })).output?.count > 0);
  check("getCustomer by name", (await ex("getCustomer", { name: "arjun" })).status === "verified");
  check("getCustomer not found", (await ex("getCustomer", { customerId: "C999" })).status === "error");
  for (const metric of ["revenue", "orders", "failed_payments", "failure_rate", "refunds"]) {
    for (const groupBy of ["day", "method", "failureCode", "product", "category", "gateway"]) {
      r = await ex("queryMetrics", { metric, groupBy, dateRange: "last_30_days" });
      check(`queryMetrics ${metric}/${groupBy}`, r.status === "verified" && Array.isArray(r.output.rows), r.summary);
    }
  }
  const sides = { 4512: "merchant", 4527: "merchant", 4519: "customer", 4533: "bank", 4548: "none" };
  for (const [id, side] of Object.entries(sides)) {
    r = await ex("diagnoseFailure", { paymentId: id });
    check(`diagnose ${id} → ${side}`, r.output?.side === side, r.output);
  }
  r = await ex("compareProducts", { metric: "refunds", top: 3 });
  check("compareProducts top 3", r.output?.rows?.length === 3, r.summary);
  r = await ex("compareProducts", { metric: "revenue", names: ["earbuds", "smartwatch"] });
  check("compareProducts by names", r.output?.rows?.length === 2, r.output?.rows);

  // ---------- policy ----------
  check("viewer refund denied", (await ex("issueRefund", { paymentId: "4527", reason: "x" }, "viewer")).status === "denied");
  check("viewer note denied", (await ex("addNote", { entity: "payment", id: "4512", text: "x" }, "viewer")).status === "denied");
  check("viewer export allowed", (await ex("exportCSV", { source: "refunds" }, "viewer")).status === "verified");
  r = await ex("issueRefund", { paymentId: "4512", reason: "x" }, "agent");
  check("agent refund 7,499 needs approval", r.status === "needs_approval", r.summary);
  check("agent flag needs approval", (await ex("flagCustomer", { customerId: "C012", reason: "x" }, "agent")).status === "needs_approval");

  // ---------- writes + verification ----------
  r = await ex("issueRefund", { paymentId: "4527", reason: "smoke" }, "agent");
  check("agent refund 3,299 allowed + verified", r.status === "verified" && r.output.paymentStatus === "refunded", r);
  check("payment 4527 now refunded", (await get("r=payment&id=4527")).payment.status === "refunded");
  check("refund again blocked", (await ex("issueRefund", { paymentId: "4527", reason: "x" })).status === "precondition_failed");
  check("refund undebited blocked", (await ex("issueRefund", { paymentId: "4519", reason: "x" })).status === "precondition_failed");
  r = await ex("issueRefund", { paymentId: "4548", amount: 999999, reason: "x" });
  check("refund over amount blocked", r.status === "precondition_failed", r.summary);
  r = await ex("issueRefund", { paymentId: "4548", amount: 500, reason: "partial" });
  check("partial refund", r.status === "verified" && r.output.paymentStatus === "partially_refunded", r.output);
  r = await ex("issueRefund", { paymentId: "4512", reason: "approved" }, "agent", { approvedBy: "manager (demo approval)" });
  check("agent refund with approval", r.status === "verified", r.summary);
  check("refund records approver", (await get("r=payment&id=4512")).refunds.some((x) => x.approvedBy), null);

  r = await ex("retryPayment", { paymentId: "4533" }, "agent");
  check("retry BANK_DOWN succeeds", r.status === "verified" && r.output.success === true, r.output);
  r = await ex("retryPayment", { paymentId: "4519" }, "agent");
  check("retry INSUFFICIENT_FUNDS declines (verified attempt)", r.status === "verified" && r.output.success === false, r.output);
  check("retry debited payment blocked", (await ex("retryPayment", { paymentId: "4541" })).status === "precondition_failed");

  r = await ex("addNote", { entity: "customer", id: "C007", text: "smoke note" }, "agent");
  check("addNote verified", r.status === "verified");
  const noteAudit = r.auditId;
  r = await ex("flagCustomer", { customerId: "C012", reason: "risk" }, "agent", { approvedBy: "manager (demo approval)" });
  check("flag with approval", r.status === "verified");
  const flagAudit = r.auditId;
  check("flag twice blocked", (await ex("flagCustomer", { customerId: "C012", reason: "x" })).status === "precondition_failed");

  r = await ex("generateReport", { month: "last_month" }, "agent");
  check("generateReport", r.status === "verified" && /^RPT-/.test(r.output.reportId), r.output?.reportId);
  const rpt = r.output.reportId;
  const rptAudit = r.auditId;
  r = await ex("exportCSV", { source: "payments", status: "failed", dateRange: "this_month" }, "agent");
  check("exportCSV has header + rows", r.output?.rowCount > 0 && r.output.csv.startsWith("id,orderId"), r.output?.rowCount);
  check("emailReport internal", (await ex("emailReport", { reportId: rpt, to: "finance@payops.test" }, "agent")).status === "verified");
  check("emailReport external needs approval", (await ex("emailReport", { reportId: rpt, to: "boss@gmail.com" }, "agent")).status === "needs_approval");
  check("emailReport missing report", (await ex("emailReport", { reportId: "RPT-999", to: "finance@payops.test" })).status === "precondition_failed");

  // ---------- validation ----------
  check("invalid params", (await ex("issueRefund", { paymentId: "4512" })).status === "invalid");
  check("unknown action", (await ex("deleteEverything", {})).status === "invalid");
  check("client-only action rejected on server", (await ex("navigate", { page: "payments" })).status === "invalid");

  // ---------- undo ----------
  check("viewer cannot undo", (await admin({ op: "undo", auditId: noteAudit, role: "viewer" })).status === "denied");
  r = await admin({ op: "undo", auditId: noteAudit, role: "agent" });
  check("undo note", r.status === "verified", r.summary);
  check("note removed", (await get("r=customer&id=C007")).customer.notes.length === 0);
  check("undo twice refused", (await admin({ op: "undo", auditId: noteAudit, role: "agent" })).status === "invalid");
  check("undo flag", (await admin({ op: "undo", auditId: flagAudit, role: "manager" })).status === "verified");
  check("customer unflagged", (await get("r=customer&id=C012")).customer.flagged === false);
  check("undo report", (await admin({ op: "undo", auditId: rptAudit, role: "manager" })).status === "verified");
  check("report deleted", !(await get("r=reports")).reports.some((x) => x.id === rpt));
  const refundEv = (await get("r=audit")).events.find((e) => e.action === "issueRefund" && e.status === "verified");
  check("refund not undoable", (await admin({ op: "undo", auditId: refundEv.id, role: "manager" })).status === "invalid");
  check("audit has before/after", refundEv.before && refundEv.after, refundEv);

  // ---------- chaos ----------
  await admin({ op: "chaos", chaos: { gatewayTimeout: true } });
  r = await ex("getGatewayLogs", { paymentId: "4512" });
  check("gateway timeout is retryable error", r.status === "error" && r.retryable === true, r);
  await admin({ op: "chaos", chaos: { gatewayTimeout: false, emailDown: true } });
  r = await ex("generateReport", { month: "this_month" });
  r = await ex("emailReport", { reportId: r.output.reportId, to: "finance@payops.test" });
  check("email down is retryable error", r.status === "error" && r.retryable === true, r);
  await admin({ op: "chaos", chaos: { emailDown: false, lostWrite: true } });
  r = await ex("flagCustomer", { customerId: "C030", reason: "will be lost" });
  check("lost write → verify_failed", r.status === "verify_failed", r);
  check("lost flag not present", (await get("r=customer&id=C030")).customer.flagged === false);
  check("notes unaffected by lost-write", (await ex("addNote", { entity: "payment", id: "4512", text: "kept" })).status === "verified");
  await admin({ op: "chaos", chaos: { lostWrite: false } });

  // ---------- planner endpoint ----------
  check("plan rejects empty goal", (await post("/api/plan", { goal: "", role: "agent" })).http === 400);
  check("plan rejects long goal", (await post("/api/plan", { goal: "x".repeat(600), role: "agent" })).http === 400);

  await admin({ op: "reset" });
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log("FAILURES:\n- " + failures.join("\n- "));
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("Smoke test crashed:", e);
  process.exit(2);
});
