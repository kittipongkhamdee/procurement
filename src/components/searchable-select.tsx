"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type SearchableOption = { value: string; label: string; disabled?: boolean };

/**
 * ช่องเลือกที่พิมพ์ค้นหาได้ (แทน <select> เมื่อรายการยาว เช่น รายชื่อร้านค้า)
 * - ถ้าส่ง `name` จะ render hidden input ค่า value ให้อ่านใน FormData ได้เหมือน select ธรรมดา
 * - ใช้แบบ controlled (`value` + `onChange`) หรือ uncontrolled (`defaultValue`) ก็ได้
 */
export function SearchableSelect({
  options,
  value,
  defaultValue,
  onChange,
  name,
  placeholder = "-- เลือก --",
  searchPlaceholder = "พิมพ์ค้นหา...",
  className = "",
  addNew,
}: {
  options: SearchableOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  name?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  className?: string;
  /** ปุ่มท้ายรายการ "+ เพิ่ม…ใหม่" — ส่งคำที่พิมพ์ค้นหาไว้ให้ (เช่น เปิดฟอร์มเพิ่มร้านค้าโดยเติมชื่อให้) */
  addNew?: { label: string; onClick: (query: string) => void };
}) {
  const [inner, setInner] = useState(defaultValue ?? "");
  const current = value ?? inner;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === current);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function pick(v: string) {
    setInner(v);
    onChange?.(v);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.min(active + 1, filtered.length - 1);
      setActive(next);
      listRef.current?.children[next + 1]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(active - 1, 0);
      setActive(next);
      listRef.current?.children[next + 1]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const o = filtered[active];
      if (o && !o.disabled) pick(o.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={current} />}
      <button
        type="button"
        className="input flex w-full items-center justify-between gap-2 text-left"
        onClick={() => {
          setOpen((o) => !o);
          setActive(0);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={`truncate ${selected ? "" : "text-slate-400"}`}>{selected?.label ?? placeholder}</span>
        <span aria-hidden className="text-xs text-slate-400">
          ▾
        </span>
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg">
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={searchPlaceholder}
            className="input w-full rounded-b-none border-0 border-b border-slate-200"
          />
          <ul ref={listRef} role="listbox" className="max-h-60 overflow-y-auto py-1">
            <li>
              <button type="button" onClick={() => pick("")} className="w-full px-3 py-1.5 text-left text-sm text-slate-400 hover:bg-slate-50">
                {placeholder}
              </button>
            </li>
            {filtered.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">ไม่พบรายการที่ค้นหา</li>}
            {filtered.map((o, i) => (
              <li key={o.value}>
                <button
                  type="button"
                  disabled={o.disabled}
                  onClick={() => pick(o.value)}
                  onMouseEnter={() => setActive(i)}
                  className={`w-full px-3 py-1.5 text-left text-sm disabled:cursor-not-allowed disabled:text-slate-300 ${
                    i === active ? "bg-slate-100" : ""
                  } ${o.value === current ? "font-semibold text-navy-800" : ""}`}
                >
                  {o.label}
                </button>
              </li>
            ))}
          </ul>
          {addNew && (
            <div className="border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  addNew.onClick(query.trim());
                  setOpen(false);
                  setQuery("");
                }}
                className="w-full px-3 py-2 text-left text-sm font-medium text-navy-800 hover:bg-slate-50"
              >
                + {addNew.label}
                {query.trim() ? ` “${query.trim()}”` : ""}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
