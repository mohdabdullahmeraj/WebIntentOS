"use client";

import { Background, ReactFlow, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useMemo } from "react";
import { getAction } from "@/lib/actions/registry";
import type { StepState } from "@/lib/store";

const COLORS: Record<string, string> = {
  pending: "#d6d6d2",
  running: "#f2602d",
  verified: "#1f9d55",
  skipped: "#b4b2a9",
  failed: "#e5484d",
  denied: "#e5484d",
  awaiting_approval: "#e9a23b",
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
                <span className="font-mono text-[10px] text-[#7a7a76]">{s.id}</span>
                <span className="text-[9px] uppercase text-[#7a7a76]">
                  {def?.group}
                  {pol === "needs_approval" ? " · 🔒 approval" : pol === "deny" ? " · ⛔ denied" : ""}
                </span>
              </div>
              <div className="text-[12px] font-semibold text-[#161616]">{def?.label ?? s.action}</div>
              {s.if && <div className="truncate text-[9px] text-amber-700">if {s.if.replace(/\$(s\d+)\.output\./g, "$1.")}</div>}
            </div>
          ),
        },
        style: {
          width: 250,
          padding: 8,
          borderRadius: 14,
          background: "#ffffff",
          color: "#161616",
          border: `2px solid ${COLORS[s.status] ?? "#334155"}`,
          boxShadow: s.status === "running" ? "0 0 0 4px rgba(242,96,45,.22)" : undefined,
        },
      };
    });
    const edges: Edge[] = [];
    steps.forEach((s, i) => {
      const deps = s.dependsOn?.length ? s.dependsOn : i > 0 ? [steps[i - 1].id] : [];
      for (const d of deps) {
        edges.push({
          id: `${d}-${s.id}`, source: d, target: s.id, animated: s.status === "running",
          style: { stroke: s.dependsOn?.length ? "#161616" : "#b4b2a9", strokeDasharray: s.dependsOn?.length ? undefined : "4 4" },
        });
      }
    });
    return { nodes, edges };
  }, [steps, policy]);

  return (
    <div style={{ height: Math.min(420, steps.length * 78 + 40) }} className="rounded-[20px] bg-card">
      <ReactFlow style={{ background: "#ffffff" }} nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.15 }} proOptions={{ hideAttribution: true }} nodesConnectable={false} zoomOnScroll={false} panOnScroll>
        <Background gap={16} color="#e4e4e0" bgColor="#ffffff" />
      </ReactFlow>
    </div>
  );
}
