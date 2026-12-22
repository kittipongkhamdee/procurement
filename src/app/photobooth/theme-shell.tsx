"use client";

// ครอบทุกหน้าของตู้: ใส่สี/ลาย/ของประดับตามธีมงาน — ลำดับ: ที่เลือกในเครื่องนี้ > ธีมของงานที่เปิดอยู่ > มิ้นท์
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { BoothEvent } from "@/lib/photobooth/cloud";
import { STICKERS } from "@/lib/photobooth/stickers";
import { drawBackground, drawLights } from "@/lib/photobooth/themes";
import { UI_THEMES, uiThemeById, type UiTheme } from "@/lib/photobooth/ui-themes";
import { useBoothSettings } from "./use-settings";

export function useUiTheme(event: BoothEvent | null | undefined): UiTheme {
  const [settings] = useBoothSettings();
  return uiThemeById(settings.uiTheme) ?? uiThemeById(event?.theme) ?? UI_THEMES[0];
}

export const stickerUrl = (id: string) => STICKERS.find((s) => s.id === id)?.url;

function Backdrop({ theme, calm }: { theme: UiTheme; calm: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const draw = () => {
      const k = Math.min(2, devicePixelRatio);
      const [w, h] = [innerWidth, innerHeight];
      c.width = w * k;
      c.height = h * k;
      const ctx = c.getContext("2d")!;
      ctx.scale(k, k);
      ctx.fillStyle = theme.page;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = theme.patternOpacity;
      drawBackground(ctx, { id: "", name: "", bg: theme.page, alt: theme.patternColor, pattern: theme.pattern, ink: "", accent: "", radius: 0 }, w, h);
      ctx.globalAlpha = 1;
      if (theme.lights) drawLights(ctx, w, -8);
    };
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [theme]);
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <canvas ref={ref} className="h-full w-full" />
      {!calm &&
        Array.from({ length: 14 }, (_, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${theme.id}-${i}`}
            src={stickerUrl(theme.stickers[i % theme.stickers.length])}
            alt=""
            className={`booth-float ${theme.rise ? "booth-rise" : ""}`}
            style={{ left: `${(i * 61 + 4) % 97}%`, width: 26 + ((i * 13) % 26), animationDuration: `${16 + ((i * 7) % 14)}s`, animationDelay: `${-((i * 37) % 30)}s` }}
          />
        ))}
    </div>
  );
}

export function ThemeShell({ theme, calm = false, children }: { theme: UiTheme; /** งดของลอย (หลังหน้าแรก: ไม่บังข้อความและไม่กินเครื่องตอนถ่าย) */ calm?: boolean; children: ReactNode }) {
  const vars = { "--page": theme.page, "--on": theme.on, "--ink": theme.ink, "--mint": theme.tint, "--leaf": theme.leaf, "--pink": theme.main, "--sun": theme.sun, background: theme.page, color: theme.on } as CSSProperties;
  return (
    <div className="relative isolate flex flex-1 flex-col" style={vars}>
      <Backdrop theme={theme} calm={calm} />
      {children}
    </div>
  );
}
