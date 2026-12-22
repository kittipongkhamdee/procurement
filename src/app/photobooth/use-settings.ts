"use client";

import { useCallback, useSyncExternalStore } from "react";

export type BoothSettings = { countdown: 3 | 5 | 10; extra: boolean; flash: boolean; sound: boolean; mirror: boolean; kiosk: boolean; title: string; subtitle: string; /** ธีมที่เลือกในเครื่องนี้ (ว่าง = ตามงาน) */ uiTheme: string };
const DEFAULTS: BoothSettings = { countdown: 3, extra: true, flash: true, sound: true, mirror: true, kiosk: false, title: "", subtitle: "", uiTheme: "" };
const KEY = "booth-settings";
let current: BoothSettings | null = null;
const subs = new Set<() => void>();

function read(): BoothSettings {
  if (!current) {
    try {
      current = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<BoothSettings>) };
    } catch {
      current = DEFAULTS;
    }
  }
  return current;
}

/** การตั้งค่าเฉพาะเครื่องนี้ */
export function useBoothSettings() {
  const settings = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    read,
    () => DEFAULTS,
  );
  const update = useCallback((patch: Partial<BoothSettings>) => {
    current = { ...read(), ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      // โหมดส่วนตัว: ใช้ค่าในหน่วยความจำไปก่อน
    }
    subs.forEach((f) => f());
  }, []);
  return [settings, update] as const;
}
