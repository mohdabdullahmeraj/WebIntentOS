"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import type { Chaos, Role } from "@/lib/types";
import CommandBar from "./CommandBar";
import RunPanel from "./RunPanel";

const NAV = [
  { href: "/", label: "Dashboard", icon: "◧" },
  { href: "/payments", label: "Payments", icon: "₹" },
  { href: "/orders", label: "Orders", icon: "▤" },
  { href: "/customers", label: "Customers", icon: "☺" },
  { href: "/refunds", label: "Refunds", icon: "↺" },
  { href: "/reports", label: "Reports", icon: "▦" },
  { href: "/audit", label: "Audit trail", icon: "≡" },
  { href: "/actions", label: "Action console", icon: "⚙" },
];

function NavBridge() {
  const router = useRouter();
  const setNavigate = useStore((s) => s.setNavigate);
  useEffect(() => setNavigate((p) => router.push(p)), [router, setNavigate]);
  return null;
}

function Settings() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<{ llm: boolean; model: string; chaos: Chaos } | null>(null);
  const refresh = useStore((s) => s.refresh);
  const speed = useStore((s) => s.speed);
  const setSpeed = useStore((s) => s.setSpeed);
  const load = () => fetch("/api/data?r=status").then((r) => r.json()).then(setStatus);
  useEffect(() => { load(); }, []);
  const toggle = async (k: keyof Chaos) => {
    if (!status) return;
    await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "chaos", chaos: { [k]: !status.chaos[k] } }) });
    load();
  };
  const reset = async () => {
    if (!confirm("Reset all demo data, reports and audit trail?")) return;
    await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "reset" }) });
    load();
    refresh();
  };
  const anyChaos = status && Object.values(status.chaos).some(Boolean);
  return (
    <div className="relative">
      <button onClick={() => { setOpen(!open); load(); }} className={`whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs ${anyChaos ? "border-rose-500/50 text-rose-300" : "border-slate-700 text-slate-300"} hover:bg-slate-800`}>
        {anyChaos ? "⚡ Chaos on" : "⚙ Demo"}
      </button>
      {open && status && (
        <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-slate-400">Planner</span>
            {status.llm ? <span className="text-emerald-300">Gemini · {status.model}</span> : <span className="text-amber-300">Offline (no API key)</span>}
          </div>
          <div className="mb-1 mt-3 font-semibold text-slate-300">Chaos toggles (failure injection)</div>
          {([
            ["gatewayTimeout", "Payment gateway times out"],
            ["emailDown", "Email service down"],
            ["slowNetwork", "Slow network (+1.5s per call)"],
            ["lostWrite", "Customer-flag writes get lost (tests rollback)"],
          ] as [keyof Chaos, string][]).map(([k, label]) => (
            <label key={k} className="flex cursor-pointer items-center justify-between py-1 text-slate-300">
              {label}
              <input type="checkbox" checked={!!status.chaos[k]} onChange={() => toggle(k)} className="accent-rose-500" />
            </label>
          ))}
          <div className="mt-3 flex items-center justify-between text-slate-300">
            Animation speed
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="rounded bg-slate-800 px-1 py-0.5">
              <option value={0.5}>Slow</option>
              <option value={1}>Normal</option>
              <option value={3}>Fast</option>
            </select>
          </div>
          <button onClick={reset} className="mt-3 w-full rounded-lg border border-slate-700 py-1.5 text-slate-300 hover:bg-slate-800">Reset demo data</button>
        </div>
      )}
    </div>
  );
}

function RoleSwitcher() {
  const role = useStore((s) => s.role);
  const setRole = useStore((s) => s.setRole);
  useEffect(() => {
    const r = localStorage.getItem("role") as Role | null;
    if (r) setRole(r);
  }, [setRole]);
  return (
    <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-200" title="Acting role">
      <option value="viewer">👁 Viewer</option>
      <option value="agent">🎧 Support agent</option>
      <option value="manager">★ Manager</option>
    </select>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const panelOpen = useStore((s) => s.panelOpen);
  return (
    <div className="flex h-screen overflow-hidden bg-slate-950 text-slate-200">
      <NavBridge />
      <aside className="flex w-14 shrink-0 flex-col border-r border-slate-800 bg-slate-950 lg:w-52">
        <div className="px-3 py-4 lg:px-4">
          <div className="text-sm font-bold tracking-tight text-slate-100"><span className="hidden lg:inline">WebIntent</span><span className="lg:hidden">W</span><span className="text-violet-400">OS</span></div>
          <div className="hidden text-[11px] text-slate-500 lg:block">PayOps · intent-native ops</div>
        </div>
        <nav className="flex-1 space-y-0.5 px-2">
          {NAV.map((n) => {
            const on = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} title={n.label} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${on ? "bg-violet-500/15 text-violet-200" : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"}`}>
                <span className="w-4 shrink-0 text-center opacity-80">{n.icon}</span>
                <span className="hidden truncate lg:inline">{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="hidden p-3 text-[10px] leading-relaxed text-slate-600 lg:block">All data is synthetic demo data.</div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-slate-800 px-3 py-3 md:gap-3 md:px-5 [&>*:not(:first-child)]:shrink-0">
          <CommandBar />
          <RoleSwitcher />
          <Settings />
          <PanelToggle />
        </header>
        <div className="relative flex min-h-0 flex-1">
          <main className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
          {panelOpen && <RunPanel />}
        </div>
      </div>
    </div>
  );
}

function PanelToggle() {
  const open = useStore((s) => s.panelOpen);
  const setPanel = useStore((s) => s.setPanel);
  const run = useStore((s) => s.run);
  const busy = run && ["planning", "running", "paused"].includes(run.status);
  return (
    <button onClick={() => setPanel(!open)} className="relative whitespace-nowrap rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800">
      Run panel
      {busy && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-violet-400" />}
    </button>
  );
}
