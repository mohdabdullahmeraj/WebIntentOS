"use client";

import { Background, ReactFlow, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useMemo } from "react";
import { getAction } from "@/lib/actions/registry";
import type { StepState } from "@/lib/store";

const COLORS: Record<string, string> = {
  pending: "#334155",
  running: "#8b5cf6",
  verified: "#10b981",
  skipped: "#64748b",
  failed: "#f43f5e",
  denied: "#f43f5e",
  awaiting_approval: "#f59e0b",
};

export default function PlanGraph({ steps, policy }: { steps: StepState[]; policy: Record<string, { decision: string }> }) {
  const { nodes, edges } = useMemo(() => {
    const nodes: Node[] = steps.map((s, i) => {
      const def = getAction(s.action);
      const pol = policy[s.id]?.decision;
      return {
        id: s.id,
        position: { x: 0, y: i * 78 },
        draggable: false,
        data: {
          label: (
            <div className="text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] text-slate-400">{s.id}</span>
                <span className="text-[9px] uppercase text-slate-400">
                  {def?.group}
                  {pol === "needs_approval" ? " · 🔒 approval" : pol === "deny" ? " · ⛔ denied" : ""}
                </span>
              </div>
              <div className="text-[12px] font-semibold text-slate-100">{def?.label ?? s.action}</div>
              {s.if && <div className="truncate text-[9px] text-amber-300">if {s.if.replace(/\$(s\d+)\.output\./g, "$1.")}</div>}
            </div>
          ),
        },
        style: {
          width: 250,
          padding: 8,
          borderRadius: 10,
          background: "#0f172a",
          color: "#e2e8f0",
          border: `2px solid ${COLORS[s.status] ?? "#334155"}`,
          boxShadow: s.status === "running" ? "0 0 0 4px rgba(139,92,246,.25)" : undefined,
        },
      };
    });
    const edges: Edge[] = [];
    steps.forEach((s, i) => {
      const deps = s.dependsOn?.length ? s.dependsOn : i > 0 ? [steps[i - 1].id] : [];
      for (const d of deps) {
        edges.push({
          id: `${d}-${s.id}`, source: d, target: s.id, animated: s.status === "running",
          style: { stroke: s.dependsOn?.length ? "#8b5cf6" : "#475569", strokeDasharray: s.dependsOn?.length ? undefined : "4 4" },
        });
      }
    });
    return { nodes, edges };
  }, [steps, policy]);

  return (
    <div style={{ height: Math.min(420, steps.length * 78 + 40) }} className="rounded-lg border border-slate-800 bg-slate-950">
      <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.15 }} proOptions={{ hideAttribution: true }} nodesConnectable={false} zoomOnScroll={false} panOnScroll>
        <Background gap={16} color="#1e293b" />
      </ReactFlow>
    </div>
  );
}
