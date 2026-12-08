"use client";

import {
  ChartColumn, Eye, Headset, IndianRupee, LayoutGrid, ListChecks, Package,
  PanelRight, ReceiptText, Settings2, Sparkles, SquareTerminal, Star, Users, Zap,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import type { Chaos, Role } from "@/lib/types";
import CommandBar from "./CommandBar";
import RunPanel from "./RunPanel";
import Select from "./Select";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutGrid },
  { href: "/payments", label: "Payments", icon: IndianRupee },
  { href: "/orders", label: "Orders", icon: Package },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/refunds", label: "Refunds", icon: ReceiptText },
  { href: "/reports", label: "Reports", icon: ChartColumn },
  { href: "/audit", label: "Audit trail", icon: ListChecks },
  { href: "/actions", label: "Action console", icon: SquareTerminal },
];

function NavBridge() {
  const router = useRouter();
  const setNavigate = useStore((s) => s.setNavigate);
  useEffect(() => setNavigate((p) => router.push(p)), [router, setNavigate]);
  return null;
}

function useClickOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, close]);
  return ref;
}

function Settings() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<{ llm: boolean; model: string; chaos: Chaos } | null>(null);
  const refresh = useStore((s) => s.refresh);
  const speed = useStore((s) => s.speed);
  const setSpeed = useStore((s) => s.setSpeed);
  const ref = useClickOutside(open, () => setOpen(false));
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
    <div className="relative" ref={ref}>
      <button
        onClick={() => { setOpen(!open); load(); }}
        className={`flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm font-medium sm:px-4 ${anyChaos ? "bg-rose-50 text-rose-600" : "bg-card text-ink hover:bg-soft-2"}`}
        title="Demo settings"
      >
        {anyChaos ? <Zap size={16} /> : <Settings2 size={16} />}
        <span className="hidden sm:inline">{anyChaos ? "Chaos on" : "Demo"}</span>
      </button>
      {open && status && (
        <div className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl bg-card p-4 text-sm shadow-[0_12px_40px_rgba(0,0,0,0.12)]">
          <div className="flex items-center justify-between">
            <span className="text-muted">Planner</span>
            {status.llm ? <span className="font-medium text-emerald-700">Gemini · {status.model}</span> : <span className="font-medium text-amber-700">Offline (no API key)</span>}
          </div>
          <div className="mb-1 mt-4 font-medium">Chaos toggles (failure injection)</div>
          {([
            ["gatewayTimeout", "Payment gateway times out"],
            ["emailDown", "Email service down"],
            ["slowNetwork", "Slow network (+1.5s per call)"],
            ["lostWrite", "Customer-flag writes get lost (tests rollback)"],
          ] as [keyof Chaos, string][]).map(([k, label]) => (
            <label key={k} className="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-ink-2">
              {label}
              <input type="checkbox" checked={!!status.chaos[k]} onChange={() => toggle(k)} className="h-4 w-4 accent-brand" />
            </label>
          ))}
          <div className="mt-3 flex items-center justify-between text-ink-2">
            Animation speed
            <Select
              label="Animation speed"
              value={speed}
              onChange={(v) => setSpeed(v)}
              align="right"
              className="[&>button]:h-9 [&>button]:bg-soft"
              options={[{ value: 0.5, label: "Slow" }, { value: 1, label: "Normal" }, { value: 3, label: "Fast" }]}
            />
          </div>
          <button onClick={reset} className="mt-4 w-full rounded-full bg-soft py-2 font-medium hover:bg-soft-2">Reset demo data</button>
        </div>
      )}
    </div>
  );
}

const ROLES: { value: Role; label: string; icon: typeof Eye }[] = [
  { value: "viewer", label: "Viewer", icon: Eye },
  { value: "agent", label: "Support agent", icon: Headset },
  { value: "manager", label: "Manager", icon: Star },
];

function RoleSwitcher() {
  const role = useStore((s) => s.role);
  const setRole = useStore((s) => s.setRole);
  useEffect(() => {
    const r = localStorage.getItem("role") as Role | null;
    if (r) setRole(r);
  }, [setRole]);
  return (
    <Select
      label="Acting role"
      value={role}
      onChange={(v) => setRole(v)}
      align="right"
      compactLabel
      options={ROLES.map((r) => ({ value: r.value, label: r.label, icon: <r.icon size={16} className="shrink-0" /> }))}
    />
  );
}

function PanelToggle() {
  const open = useStore((s) => s.panelOpen);
  const setPanel = useStore((s) => s.setPanel);
  const run = useStore((s) => s.run);
  const busy = run && ["planning", "running", "paused"].includes(run.status);
  return (
    <button
      onClick={() => setPanel(!open)}
      className={`relative flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm font-medium sm:px-4 ${open ? "bg-ink text-white" : "bg-ink text-white hover:bg-ink-2"}`}
      title="Run panel"
    >
      <PanelRight size={16} />
      <span className="hidden sm:inline">Run panel</span>
      {busy && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 animate-pulse rounded-full border-2 border-shell bg-brand" />}
    </button>
  );
}

function NavLinks({ compact }: { compact?: boolean }) {
  const path = usePathname();
  return (
    <>
      {NAV.map((n) => {
        const on = n.href === "/" ? path === "/" : path.startsWith(n.href);
        const Icon = n.icon;
        return (
          <Link
            key={n.href}
            href={n.href}
            title={n.label}
            className={`flex shrink-0 items-center gap-3 rounded-full text-sm font-medium transition-colors ${compact ? "px-3.5 py-2" : "px-3 py-2.5 lg:px-3.5"} ${on ? "bg-ink text-white" : "text-ink-2 hover:bg-soft"}`}
          >
            <Icon size={17} className="shrink-0" />
            <span className={compact ? "" : "hidden lg:inline"}>{n.label}</span>
          </Link>
        );
      })}
    </>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const panelOpen = useStore((s) => s.panelOpen);
  return (
    <div className="h-dvh bg-canvas p-0 sm:p-3 lg:p-4">
      <NavBridge />
      <div className="flex h-full flex-col overflow-hidden bg-shell sm:rounded-[28px]">
        {/* Top bar */}
        <header className="flex flex-wrap items-center gap-2 px-3 pt-3 sm:gap-2.5 sm:px-5 sm:pt-4">
          <Link href="/" className="flex h-10 shrink-0 items-center gap-2.5 rounded-full bg-card pl-1 pr-4">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-brand text-white"><Sparkles size={16} /></span>
            <span className="text-sm font-semibold">WebIntentOS</span>
            <span className="hidden text-xs text-muted xl:inline">PayOps</span>
          </Link>
          <div className="order-last w-full md:order-none md:w-auto md:flex-1">
            <CommandBar />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <RoleSwitcher />
            <Settings />
            <PanelToggle />
          </div>
        </header>

        {/* Mobile nav */}
        <nav className="flex gap-1 overflow-x-auto px-3 pt-3 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden">
          <NavLinks compact />
        </nav>

        <div className="flex min-h-0 flex-1 gap-4 px-3 pb-3 pt-3 sm:px-5 sm:pb-5 md:pt-4">
          {/* Sidebar */}
          <aside className="hidden shrink-0 md:block">
            <div className="flex flex-col gap-1 rounded-[22px] bg-card p-2 lg:w-52">
              <NavLinks />
              <p className="hidden px-3.5 pb-1 pt-3 text-[11px] leading-snug text-muted lg:block">All data is synthetic demo data.</p>
            </div>
          </aside>

          <div className="relative flex min-h-0 min-w-0 flex-1 gap-4">
            <main className="min-w-0 flex-1 overflow-y-auto rounded-[22px] pb-6">{children}</main>
            {panelOpen && <RunPanel />}
          </div>
        </div>
      </div>
    </div>
  );
}
