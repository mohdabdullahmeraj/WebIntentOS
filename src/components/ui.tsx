"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useStore } from "@/lib/store";

export function useData<T = any>(query: string | null) {
  const refreshKey = useStore((s) => s.refreshKey);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!query) return;
    let alive = true;
    fetch(`/api/data?${query}`)
      .then(async (r) => {
        const j = await r.json();
        if (!alive) return;
        if (!r.ok) setError(j.error ?? "Error");
        else { setData(j); setError(null); }
      })
      .catch((e) => alive && setError(String(e)));
    return () => { alive = false; };
  }, [query, refreshKey]);
  return { data, error };
}

export function Card({ title, children, right, className = "" }: { title?: ReactNode; children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-slate-800 bg-slate-900/60 ${className}`}>
      {(title || right) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5">
          <h2 className="text-sm font-semibold text-slate-200">{title}</h2>
          {right}
        </header>
      )}
      <div className="overflow-x-auto p-4">{children}</div>
    </section>
  );
}

const TONES: Record<string, string> = {
  captured: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  paid: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  verified: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  allow: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  failed: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  error: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  denied: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  deny: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  verify_failed: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  refunded: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  partially_refunded: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  cancelled: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  pending: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  awaiting_approval: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  needs_approval: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  running: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  skipped: "bg-slate-500/15 text-slate-400 border-slate-500/30",
};

export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const t = TONES[tone ?? String(children)] ?? "bg-slate-500/15 text-slate-300 border-slate-500/30";
  return <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${t}`}>{children}</span>;
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="truncate text-xs text-slate-400">{label}</div>
      <div className="mt-1 truncate text-2xl font-semibold tabular-nums text-slate-100">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function useIsHighlighted() {
  const hl = useStore((s) => s.highlight);
  return (id: string) => hl.includes(id);
}

export function Row({ id, children, href }: { id: string; children: ReactNode; href?: string }) {
  const on = useIsHighlighted()(id);
  return (
    <tr className={`border-b border-slate-800/70 transition-colors ${on ? "bg-amber-400/10 outline outline-1 outline-amber-400/60" : "hover:bg-slate-800/40"}`}>
      {children}
      {href && (
        <td className="px-3 py-2 text-right">
          <Link href={href} className="text-xs text-violet-300 hover:underline">Open →</Link>
        </td>
      )}
    </tr>
  );
}

export function Th({ children }: { children?: ReactNode }) {
  return <th className="whitespace-nowrap px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-slate-500">{children}</th>;
}
export function Td({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`whitespace-nowrap px-3 py-2 text-sm text-slate-300 ${className}`}>{children}</td>;
}

export function BarChart({ rows, format = (v: number) => String(v), height = 180 }: { rows: { label: string; value: number }[]; format?: (v: number) => string; height?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <div className="text-sm text-slate-500">No data</div>;
  const horizontal = rows.length <= 12;
  if (horizontal) {
    return (
      <div className="space-y-1.5">
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[minmax(0,12rem)_minmax(3rem,1fr)_auto] items-center gap-3 text-xs">
            <div className="truncate text-slate-300" title={r.label}>{r.label}</div>
            <div className="h-4 rounded bg-slate-800">
              <div className="h-4 rounded bg-violet-500/80 transition-all duration-700" style={{ width: `${(r.value / max) * 100}%` }} />
            </div>
            <div className="w-20 text-right tabular-nums text-slate-400">{format(r.value)}</div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex items-end gap-[2px]" style={{ height }}>
      {rows.map((r) => (
        <div key={r.label} className="group relative flex-1" style={{ height: "100%" }}>
          <div className="absolute bottom-0 w-full rounded-t bg-violet-500/70 group-hover:bg-violet-400" style={{ height: `${(r.value / max) * 100}%` }} />
          <div className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 group-hover:block">
            {r.label}: {format(r.value)}
          </div>
        </div>
      ))}
    </div>
  );
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function PageTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-slate-400">{sub}</p>}
      </div>
      {right}
    </div>
  );
}
