"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";

export const SUGGESTIONS = [
  "Why did payment 4512 fail? Refund the customer if it was our fault",
  "Investigate today's failed transactions",
  "Compare the top 3 products by refunds",
  "Prepare last month's report and email it to finance@payops.test",
  "Retry payment 4533",
  "Export failed payments from this month as CSV",
];

export default function CommandBar() {
  const [goal, setGoal] = useState("");
  const [focus, setFocus] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const path = usePathname();
  const submitGoal = useStore((s) => s.submitGoal);
  const run = useStore((s) => s.run);
  const busy = !!run && ["planning", "running", "paused"].includes(run.status);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (g: string) => {
    if (!g.trim() || busy) return;
    const qs = typeof window !== "undefined" ? window.location.search : "";
    submitGoal(g.trim(), path + qs);
    setGoal("");
    ref.current?.blur();
  };

  const contextual = path.match(/^\/payments\/(\d+)/)
    ? ["Why did this payment fail?", "Refund this payment", "Add a note that the customer called"]
    : path.match(/^\/customers\/(C\d+)/)
      ? ["Show this customer's failed payments", "Flag this customer for risk review"]
      : [];

  return (
    <div className="relative min-w-0 flex-1">
      <form onSubmit={(e) => { e.preventDefault(); go(goal); }}>
        <div className={`flex items-center gap-2 rounded-xl border bg-slate-900 px-3 py-2 ${focus ? "border-violet-500/60 ring-2 ring-violet-500/20" : "border-slate-700"}`}>
          <span className="text-violet-400">✦</span>
          <input
            ref={ref}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            onFocus={() => setFocus(true)}
            onBlur={() => setTimeout(() => setFocus(false), 150)}
            placeholder={busy ? "Working on your last goal…" : "What do you want to do?"}
            className="min-w-0 flex-1 truncate bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            disabled={busy}
          />
          <kbd className="hidden shrink-0 whitespace-nowrap rounded border md:inline border-slate-700 px-1.5 text-[10px] text-slate-500">Ctrl K</kbd>
        </div>
      </form>
      {focus && !goal && (
        <div className="absolute z-40 mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-2xl">
          {contextual.length > 0 && (
            <>
              <div className="px-2 pb-1 pt-1 text-[10px] uppercase tracking-wide text-slate-500">On this page</div>
              {contextual.map((s) => (
                <button key={s} onMouseDown={() => go(s)} className="block w-full rounded-lg px-2 py-1.5 text-left text-sm text-slate-300 hover:bg-slate-800">{s}</button>
              ))}
            </>
          )}
          <div className="px-2 pb-1 pt-2 text-[10px] uppercase tracking-wide text-slate-500">Try</div>
          {SUGGESTIONS.map((s) => (
            <button key={s} onMouseDown={() => go(s)} className="block w-full rounded-lg px-2 py-1.5 text-left text-sm text-slate-300 hover:bg-slate-800">{s}</button>
          ))}
        </div>
      )}
    </div>
  );
}
