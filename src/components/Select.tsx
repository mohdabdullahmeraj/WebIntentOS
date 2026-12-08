"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export interface Option<V extends string | number = string> {
  value: V;
  label: string;
  icon?: ReactNode;
}

// Styled replacement for <select>: pill trigger + rounded popover list.
// Keyboard: Enter/Space/ArrowDown opens, arrows move, Enter picks, Esc closes.
export default function Select<V extends string | number>({
  value, options, onChange, label, prefix, active = false, align = "left", compactLabel = false, className = "",
}: {
  value: V;
  options: Option<V>[];
  onChange: (v: V) => void;
  label: string;            // accessible name
  prefix?: string;          // e.g. "Status:" shown before the value
  active?: boolean;         // filled dark style (e.g. a filter is set)
  align?: "left" | "right";
  compactLabel?: boolean;   // hide the text below sm, show icon only
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const openList = () => {
    setHi(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (v: V) => {
    onChange(v);
    setOpen(false);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); openList(); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(options.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(options[hi].value); }
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div ref={root} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKey}
        className={`flex h-10 max-w-[12.5rem] items-center gap-2 whitespace-nowrap rounded-full pl-3.5 pr-3 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${active ? "bg-ink text-white" : "bg-card text-ink hover:bg-soft-2"}`}
      >
        {current?.icon}
        <span className={`min-w-0 truncate ${compactLabel ? "hidden sm:inline" : ""}`}>
          {prefix && <span className={active ? "text-white/70" : "text-muted"}>{prefix} </span>}
          {current?.label}
        </span>
        <ChevronDown size={15} className={`ml-auto shrink-0 transition-transform ${open ? "rotate-180" : ""} ${active ? "text-white/70" : "text-muted"}`} />
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className={`absolute z-50 mt-2 max-h-72 overflow-y-auto rounded-2xl bg-card p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.14)] ${compactLabel ? `w-44 sm:w-full ${align === "right" ? "right-0" : "left-0"}` : "inset-x-0"}`}
        >
          {options.map((o, i) => {
            const selected = o.value === value;
            return (
              <li
                key={String(o.value)}
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => { e.preventDefault(); pick(o.value); }}
                className={`flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-sm leading-snug ${i === hi ? "bg-soft" : ""} ${selected ? "font-medium text-ink" : "text-ink-2"}`}
              >
                {o.icon}
                <span className="min-w-0 flex-1">{o.label}</span>
                {selected && <Check size={15} className="shrink-0 text-brand" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
