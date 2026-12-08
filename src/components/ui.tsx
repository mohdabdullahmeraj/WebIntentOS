"use client";

import { ArrowRight } from "lucide-react";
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

export function Card({ title, children, right, className = "", flush = false }: { title?: ReactNode; children: ReactNode; right?: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={`min-w-0 rounded-[20px] bg-card ${className}`}>
      {(title || right) && (
        <header className="flex flex-wrap items-center justify-between gap-2 px-5 pb-1 pt-4">
          <h2 className="text-[15px] font-medium text-ink">{title}</h2>
          {right}
        </header>
      )}
      <div className={flush ? "overflow-x-auto px-2 pb-2 pt-2" : "overflow-x-auto px-5 pb-5 pt-3"}>{children}</div>
    </section>
  );
}

const TONES: Record<string, string> = {
  captured: "bg-emerald-50 text-emerald-700",
  paid: "bg-emerald-50 text-emerald-700",
  verified: "bg-emerald-50 text-emerald-700",
  allow: "bg-emerald-50 text-emerald-700",
  failed: "bg-rose-50 text-rose-600",
  error: "bg-rose-50 text-rose-600",
  denied: "bg-rose-50 text-rose-600",
  deny: "bg-rose-50 text-rose-600",
  verify_failed: "bg-rose-50 text-rose-600",
  refunded: "bg-sky-50 text-sky-700",
  partially_refunded: "bg-sky-50 text-sky-700",
  cancelled: "bg-soft text-muted",
  pending: "bg-amber-50 text-amber-700",
  awaiting_approval: "bg-amber-50 text-amber-700",
  needs_approval: "bg-amber-50 text-amber-700",
  running: "bg-brand-soft text-brand",
  skipped: "bg-soft text-muted",
  undone: "bg-soft text-muted",
};

export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const t = TONES[tone ?? String(children)] ?? "bg-soft text-ink-2";
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${t}`}>{children}</span>;
}

export function Stat({ label, value, sub, highlight = false }: { label: string; value: ReactNode; sub?: ReactNode; highlight?: boolean }) {
  return (
    <div className={`min-w-0 rounded-[20px] p-4 sm:p-5 ${highlight ? "bg-gradient-to-br from-brand-2 to-brand text-white" : "bg-card"}`}>
      <div className={`text-[13px] leading-snug sm:text-sm ${highlight ? "text-white/90" : "text-muted"}`}>{label}</div>
      <div className="mt-3 text-[22px] font-medium leading-none tabular-nums sm:mt-4 sm:text-[28px]">{value}</div>
      {sub && <div className="mt-3 text-xs">{sub}</div>}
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
    <tr className={`border-b border-line transition-colors last:border-0 ${on ? "bg-brand-soft" : "hover:bg-soft/70"}`}>
      {children}
      {href && (
        <td className="px-3 py-3 text-right">
          <Link href={href} className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-brand hover:underline">Open <ArrowRight size={13} /></Link>
        </td>
      )}
    </tr>
  );
}

export function Th({ children }: { children?: ReactNode }) {
  return <th className="whitespace-nowrap bg-soft px-3 py-2.5 text-left text-xs font-normal text-muted first:rounded-l-xl last:rounded-r-xl">{children}</th>;
}
export function Td({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`whitespace-nowrap px-3 py-3 text-sm text-ink-2 ${className}`}>{children}</td>;
}

export function BarChart({ rows, format = (v: number) => String(v), height = 190 }: { rows: { label: string; value: number }[]; format?: (v: number) => string; height?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <div className="text-sm text-muted">No data</div>;
  const horizontal = rows.length <= 12;
  if (horizontal) {
    return (
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[minmax(0,11rem)_minmax(3rem,1fr)_auto] items-center gap-3 text-xs">
            <div className="truncate text-ink-2" title={r.label}>{r.label}</div>
            <div className="h-3 rounded-full bg-soft">
              <div className="h-3 rounded-full bg-ink transition-all duration-700" style={{ width: `${(r.value / max) * 100}%` }} />
            </div>
            <div className="w-20 text-right tabular-nums text-muted">{format(r.value)}</div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex items-end gap-[3px] rounded-2xl bg-soft p-4" style={{ height: height + 32 }}>
      {rows.map((r) => (
        <div key={r.label} className="group relative flex-1" style={{ height: "100%" }}>
          <div className="absolute bottom-0 w-full rounded-md bg-ink transition-colors group-hover:bg-brand" style={{ height: `${Math.max(3, (r.value / max) * 100)}%` }} />
          <div className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] text-white group-hover:block">
            {r.label}: {format(r.value)}
          </div>
        </div>
      ))}
    </div>
  );
}

export function pretty(v: string) {
  const s = v.replace(/_/g, " ").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function PageTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 pt-1">
      <div className="min-w-0">
        <h1 className="text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[32px]">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted sm:text-[15px]">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

// Shared control styles so every page's buttons/inputs look the same.
export const btn = {
  primary: "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-2 disabled:opacity-30",
  secondary: "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-soft px-4 py-2 text-sm font-medium text-ink hover:bg-soft-2 disabled:opacity-40",
  danger: "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-rose-50 px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-100 disabled:opacity-40",
  small: "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-full bg-soft px-3 py-1 text-xs font-medium text-ink hover:bg-soft-2 disabled:opacity-40",
};
export const field = "h-9 rounded-full bg-soft px-4 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/30";
