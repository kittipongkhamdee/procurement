"use client";

// แผงหน้าแรก: แบบแผ่นภาพ (ซ้าย) โทนสี (ขวา) และหน้าต่างเลือกธีมงาน
import { useEffect, useRef, type RefObject } from "react";
import type { BoothEvent } from "@/lib/photobooth/cloud";
import { LAYOUTS, type Layout } from "@/lib/photobooth/layouts";
import { LOOKS } from "@/lib/photobooth/looks";
import { UI_THEMES, uiThemeById, type UiTheme } from "@/lib/photobooth/ui-themes";
import { stickerUrl } from "./theme-shell";

function LayoutIcon({ layout }: { layout: Layout }) {
  return (
    <svg viewBox={`0 0 ${layout.w} ${layout.h}`} className="h-14 drop-shadow-sm lg:h-[clamp(3.5rem,11dvh,7rem)]" aria-hidden>
      <rect width={layout.w} height={layout.h} rx={36} fill="#fff" />
      {layout.slots.map((s, i) => (
        <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={20} fill="var(--ink)" opacity={0.85} />
      ))}
      <rect x={layout.w * 0.25} y={layout.footerY + (layout.h - layout.footerY) * 0.4} width={layout.w * 0.5} height={(layout.h - layout.footerY) * 0.2} rx={16} fill="var(--pink)" />
    </svg>
  );
}

export function LayoutPanel({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <section className="booth-panel order-2 lg:order-none">
      <h2 className="mb-3 text-lg">แบบแผ่นภาพ</h2>
      <div className="grid grid-cols-3 gap-2 lg:grid-cols-2 xl:gap-3">
        {LAYOUTS.map((l) => (
          <button key={l.id} type="button" className="opt flex flex-col items-center justify-center gap-1.5 px-1 py-3 text-center" aria-pressed={l.id === value} onClick={() => onChange(l.id)}>
            <LayoutIcon layout={l} />
            <span className="display whitespace-nowrap text-xs leading-tight sm:text-sm lg:max-xl:text-xs">{l.name}</span>
            <span className="text-xs leading-tight">{l.desc}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function LookPanel({ value, onChange, smooth, setSmooth, thumbs }: { value: string; onChange: (id: string) => void; smooth: number; setSmooth: (n: number) => void; thumbs: RefObject<(HTMLCanvasElement | null)[]> }) {
  return (
    <section className="booth-panel order-3 lg:order-none">
      <h2 className="mb-3 text-lg">โทนสี</h2>
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-9 lg:grid-cols-2 xl:grid-cols-3">
        {LOOKS.map((l, i) => (
          <button key={l.id} type="button" className="opt p-1 text-center text-xs lg:text-sm" aria-pressed={l.id === value} onClick={() => onChange(l.id)}>
            <canvas
              ref={(el) => {
                thumbs.current[i] = el;
              }}
              width={160}
              height={160}
              className="aspect-square w-full rounded-[.65rem] bg-[var(--leaf)] lg:max-xl:aspect-[2/1] lg:max-xl:object-cover"
              aria-hidden
            />
            <span className="block truncate py-1">{l.name}</span>
          </button>
        ))}
      </div>
      <label className="mt-4 block">
        <span className="flex justify-between text-sm">
          ผิวเนียน <span className="tabular-nums">{Math.round(smooth * 10)}</span>
        </span>
        <input type="range" min={0} max={1} step={0.1} value={smooth} className="mt-2 w-full accent-[var(--pink)]" onChange={(e) => setSmooth(Number(e.target.value))} />
      </label>
    </section>
  );
}

function ThemePreview({ theme }: { theme: UiTheme }) {
  return (
    <span className="relative flex h-24 items-end justify-center gap-2 overflow-hidden rounded-xl pb-3" style={{ background: theme.page }}>
      {theme.stickers.slice(0, 3).map((s, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={stickerUrl(s)} alt="" className={i === 1 ? "mb-3 h-11" : "h-9"} style={{ order: i === 1 ? 1 : i * 2 }} />
      ))}
      <span className="absolute inset-x-0 bottom-0 h-1.5" style={{ background: theme.main }} />
    </span>
  );
}

export function ThemeDialog({ open, onClose, current, chosen, onChoose, event }: { open: boolean; onClose: () => void; current: UiTheme; chosen: string; onChoose: (id: string) => void; event: BoothEvent | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  const eventTheme = uiThemeById(event?.theme);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()} className="m-auto max-h-[90dvh] w-[min(44rem,calc(100vw-2rem))] max-w-none rounded-3xl bg-white p-5 backdrop:bg-black/60 md:p-7">
      <h2 className="text-2xl">เลือกธีมงาน</h2>
      <p className="mb-4 text-sm">เปลี่ยนหน้าตาทั้งระบบ จอรวมภาพ และกรอบภาพเริ่มต้นของเครื่องนี้</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {UI_THEMES.map((t) => (
          <button key={t.id} type="button" className="opt p-1.5" aria-pressed={current.id === t.id} onClick={() => onChoose(t.id)}>
            <ThemePreview theme={t} />
            <span className="display block py-1.5">{t.name}</span>
          </button>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {eventTheme && chosen && (
          <button type="button" className="bt bt-ghost" onClick={() => onChoose("")}>
            ใช้ธีมของงาน ({eventTheme.name})
          </button>
        )}
        <button type="button" className="bt bt-main" onClick={() => ref.current?.close()}>
          ใช้ธีมนี้
        </button>
      </div>
    </dialog>
  );
}
