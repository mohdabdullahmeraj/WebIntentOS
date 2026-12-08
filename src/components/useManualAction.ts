"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";

// Manual actions go through the SAME /api/execute pipeline (policy → run → verify → audit) as AI steps.
export function useManualAction() {
  const role = useStore((s) => s.role);
  const refresh = useStore((s) => s.refresh);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const call = (action: string, params: Record<string, unknown>, approvedBy?: string) =>
    fetch("/api/execute", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ runId: "MANUAL", stepId: "m1", action, params, role, approvedBy }),
    }).then((r) => r.json());
  const run = async (action: string, params: Record<string, unknown>) => {
    let r = await call(action, params);
    if (r.status === "needs_approval" && confirm(`${r.summary}\n\nApprove as manager (demo)?`)) {
      r = await call(action, params, "manager (demo approval)");
    }
    setMsg({ ok: r.status === "verified", text: `${r.status}: ${r.summary}${r.error && r.status === "invalid" ? ` (${r.error})` : ""}` });
    refresh();
    return r;
  };
  return { run, msg };
}
