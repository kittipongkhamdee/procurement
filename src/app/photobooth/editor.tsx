"use client";

// ขั้นตกแต่ง: กรอบ โทนสี สติ๊กเกอร์ ข้อความ ปากกา — ลาก/หมุน/ย่อขยายด้วยนิ้ว เมาส์ หรือคีย์บอร์ด
import { useEffect, useRef, useState } from "react";
import { decorBox, drawDecor, drawSheet, type Decor, type Sheet, type StickerItem, type TextItem } from "@/lib/photobooth/compose";
import { LOOKS } from "@/lib/photobooth/looks";
import { FESTIVE_PHRASES, FESTIVE_STICKERS, GENERAL_STICKERS, PHRASES, loadStickers } from "@/lib/photobooth/stickers";
import { FESTIVE_THEMES, PATTERNS, THEMES, customTheme, drawBackground, type Pattern, type Theme } from "@/lib/photobooth/themes";
import { CloseIcon, TrashIcon } from "@/components/icons";

type Tab = "frame" | "look" | "sticker" | "text" | "pen";
const TABS: { id: Tab; name: string }[] = [
  { id: "frame", name: "กรอบ" },
  { id: "sticker", name: "สติ๊กเกอร์" },
  { id: "text", name: "ข้อความ" },
  { id: "pen", name: "ปากกา" },
  { id: "look", name: "โทนสี" },
];
const COLORS = ["#ff3f74", "#ffcf33", "#2aa77a", "#3f8ef0", "#a26be8", "#ffffff", "#2b2233"];
type Movable = StickerItem | TextItem;
type Pt = { x: number; y: number };
const newId = () => Math.random().toString(36).slice(2);

function ThemeSwatch({ theme }: { theme: Theme }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    drawBackground(ctx, theme, 200, 200);
    ctx.fillStyle = "#c9d3cf";
    ctx.beginPath();
    ctx.roundRect(45, 40, 110, 80, theme.radius);
    ctx.fill();
  }, [theme]);
  return <canvas ref={ref} width={100} height={100} className="aspect-square w-full rounded-[.6rem]" aria-hidden />;
}

export function Editor({
  sheet,
  decor,
  setDecor,
  setTheme,
  look,
  smooth,
  setLook,
  setSmooth,
}: {
  sheet: Sheet;
  decor: Decor[];
  setDecor: (d: Decor[]) => void;
  setTheme: (t: Theme) => void;
  look: string;
  smooth: number;
  setLook: (id: string) => void;
  setSmooth: (n: number) => void;
}) {
  const [tab, setTab] = useState<Tab>("frame");
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Decor[] | null>(null); // ระหว่างลาก/วาด ยังไม่ลงประวัติ
  const [history, setHistory] = useState<Decor[][]>([]);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [pen, setPen] = useState({ neon: true, width: 12 });
  const [custom, setCustom] = useState<{ bg: string; pattern: Pattern }>({ bg: "#ffb8cc", pattern: "dots" });
  const view = useRef<HTMLCanvasElement>(null);
  const base = useRef<HTMLCanvasElement | null>(null);
  const [baseVersion, setBaseVersion] = useState(0);
  const pointers = useRef(new Map<number, Pt>());
  const drag = useRef<{ mode: "move" | "handle" | "pinch" | "pen"; item?: Movable; from: Pt; dist?: number; angle?: number; before: Decor[] } | null>(null);

  const { layout } = sheet;
  const scale = layout.w > 800 ? 0.75 : 1;
  const items = draft ?? decor;
  const selected = items.find((d): d is Movable => d.id === sel && d.kind !== "stroke");

  useEffect(() => {
    let on = true;
    void loadStickers().then(() => on && setReady(true));
    return () => {
      on = false;
    };
  }, []);

  // แผ่นภาพวาดเก็บไว้ครั้งเดียว ระหว่างลากวาดทับแค่ของตกแต่ง จึงลื่นบนแท็บเล็ต
  useEffect(() => {
    const c = (base.current ??= document.createElement("canvas"));
    c.width = layout.w * scale;
    c.height = layout.h * scale;
    const ctx = c.getContext("2d")!;
    ctx.scale(scale, scale);
    drawSheet(ctx, sheet);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBaseVersion((v) => v + 1);
  }, [sheet, layout, scale]);

  useEffect(() => {
    const ctx = view.current?.getContext("2d");
    if (!ctx || !base.current) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(base.current, 0, 0);
    ctx.scale(scale, scale);
    drawDecor(ctx, items, sheet.font);
    if (selected) {
      const { w, h } = decorBox(selected, sheet.font);
      ctx.translate(selected.x, selected.y);
      ctx.rotate(selected.rot);
      const u = layout.w / 600;
      ctx.lineWidth = 3 * u;
      ctx.setLineDash([10 * u, 7 * u]);
      ctx.strokeStyle = "#ff3f74";
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 16 * u, 0, 7);
      ctx.fillStyle = "#ff3f74";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.stroke();
    }
  }, [items, selected, baseVersion, ready, scale, sheet.font, layout]);

  function commit(next: Decor[], before = decor) {
    setHistory((h) => [...h.slice(-40), before]);
    setDecor(next);
    setDraft(null);
  }
  function undo() {
    const last = history.at(-1);
    if (!last) return;
    setHistory(history.slice(0, -1));
    setDecor(last);
    setSel(null);
  }
  function add(item: Movable) {
    commit([...decor, item]);
    setSel(item.id);
  }
  function place(size: number) {
    // วางเยื้องกันเล็กน้อย ไม่ซ้อนทับกันสนิท
    const n = decor.length;
    return { id: newId(), x: layout.w * (0.32 + ((n * 0.37) % 0.4)), y: layout.h * (0.12 + ((n * 0.23) % 0.6)), size: size * (layout.w / 600), rot: 0 };
  }
  function addText(t: string) {
    const v = t.trim();
    if (!v) return;
    const item: TextItem = { ...place(80), x: layout.w / 2, kind: "text", text: v, color };
    // ข้อความยาวย่อให้พอดีแผ่น
    const k = Math.min(1, (layout.w * 0.86) / decorBox(item, sheet.font).w);
    add({ ...item, size: item.size * k });
    setText("");
  }
  const patch = (list: Decor[], next: Movable) => list.map((d) => (d.id === next.id ? next : d));

  function toSheet(e: React.PointerEvent): Pt {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * layout.w, y: ((e.clientY - r.top) / r.height) * layout.h };
  }
  function local(d: Movable, p: Pt): Pt {
    const [dx, dy, c, s] = [p.x - d.x, p.y - d.y, Math.cos(-d.rot), Math.sin(-d.rot)];
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  function down(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toSheet(e);
    pointers.current.set(e.pointerId, p);
    const u = layout.w / 600;
    if (tab === "pen") {
      if (pointers.current.size > 1) return;
      drag.current = { mode: "pen", from: p, before: decor };
      setSel(null);
      setDraft([...decor, { id: newId(), kind: "stroke", neon: pen.neon, color, width: pen.width * u, points: [[p.x, p.y]] }]);
      return;
    }
    if (pointers.current.size === 2 && selected) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { mode: "pinch", item: selected, from: p, dist: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x), before: drag.current?.before ?? decor };
      return;
    }
    if (selected) {
      const { w, h } = decorBox(selected, sheet.font);
      const l = local(selected, p);
      if (Math.hypot(l.x - w / 2, l.y - h / 2) < 40 * u) {
        drag.current = { mode: "handle", item: selected, from: p, dist: Math.hypot(p.x - selected.x, p.y - selected.y), angle: Math.atan2(p.y - selected.y, p.x - selected.x), before: decor };
        return;
      }
    }
    const hit = [...decor].reverse().find((d): d is Movable => {
      if (d.kind === "stroke") return false;
      const { w, h } = decorBox(d, sheet.font);
      const l = local(d, p);
      return Math.abs(l.x) < w / 2 + 10 * u && Math.abs(l.y) < h / 2 + 10 * u;
    });
    setSel(hit?.id ?? null);
    drag.current = hit ? { mode: "move", item: hit, from: p, before: decor } : null;
  }

  function move(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    const p = toSheet(e);
    pointers.current.set(e.pointerId, p);
    const g = drag.current;
    if (!g) return;
    if (g.mode === "pen") {
      setDraft((d) => {
        const last = d?.at(-1);
        if (!d || last?.kind !== "stroke") return d;
        return [...d.slice(0, -1), { ...last, points: [...last.points, [p.x, p.y]] }];
      });
      return;
    }
    const it = g.item!;
    const clampSize = (k: number) => Math.max(30, Math.min(layout.w * 1.2, it.size * k));
    let next: Movable;
    if (g.mode === "move") next = { ...it, x: Math.max(0, Math.min(layout.w, it.x + p.x - g.from.x)), y: Math.max(0, Math.min(layout.h, it.y + p.y - g.from.y)) };
    else {
      const [a, b] = g.mode === "pinch" ? [...pointers.current.values()] : [it, p];
      if (!b) return;
      next = { ...it, size: clampSize(Math.hypot(b.x - a.x, b.y - a.y) / (g.dist || 1)), rot: it.rot + Math.atan2(b.y - a.y, b.x - a.x) - (g.angle ?? 0) };
    }
    setDraft((d) => patch(d ?? decor, next));
  }

  function up(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    const g = drag.current;
    if (!g) return;
    if (g.mode === "pinch" && pointers.current.size) {
      // ยกนิ้วหนึ่ง เหลืออีกนิ้ว — ลากต่อได้โดยไม่กระโดด
      drag.current = { mode: "move", item: selected, from: [...pointers.current.values()][0], before: g.before };
      return;
    }
    drag.current = null;
    if (draft) commit(draft, g.before);
  }

  function remove() {
    if (!sel) return;
    commit(decor.filter((d) => d.id !== sel));
    setSel(null);
  }
  function key(e: React.KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key === "z") return undo();
    if (!selected) return;
    const s = layout.w / 60;
    const m: Record<string, Partial<Movable>> = {
      ArrowLeft: { x: selected.x - s },
      ArrowRight: { x: selected.x + s },
      ArrowUp: { y: selected.y - s },
      ArrowDown: { y: selected.y + s },
      "+": { size: selected.size * 1.1 },
      "=": { size: selected.size * 1.1 },
      "-": { size: selected.size / 1.1 },
      "[": { rot: selected.rot - 0.1 },
      "]": { rot: selected.rot + 0.1 },
    };
    if (e.key === "Delete" || e.key === "Backspace") remove();
    else if (m[e.key]) commit(patch(decor, { ...selected, ...m[e.key] } as Movable));
    else return;
    e.preventDefault();
  }

  const colorRow = (
    <div className="flex flex-wrap gap-2">
      {COLORS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`สี ${c}`}
          aria-pressed={color === c}
          className="h-10 w-10 rounded-full border-4 border-white aria-pressed:border-[var(--ink)]"
          style={{ background: c, boxShadow: "0 0 0 1px rgb(20 48 42 / .2)" }}
          onClick={() => {
            setColor(c);
            if (selected?.kind === "text") commit(patch(decor, { ...selected, color: c }));
          }}
        />
      ))}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row md:gap-6">
      <div className="relative flex h-[42dvh] shrink-0 items-center justify-center md:h-auto md:min-h-0 md:flex-1">
        <canvas
          ref={view}
          width={layout.w * scale}
          height={layout.h * scale}
          tabIndex={0}
          role="application"
          aria-label="แผ่นภาพ ลากสติ๊กเกอร์เพื่อย้าย ปุ่มลูกศรย้าย เครื่องหมายบวกลบย่อขยาย วงเล็บเหลี่ยมหมุน Delete ลบ"
          className="h-full max-h-full max-w-full touch-none select-none rounded-md object-contain shadow-[0_12px_32px_rgb(20_48_42/.25)] outline-none md:max-h-[calc(100dvh-10.5rem)]"
          style={{ aspectRatio: `${layout.w}/${layout.h}`, width: "auto", cursor: tab === "pen" ? "crosshair" : "grab" }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={key}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 md:w-[24rem] md:flex-none">
        <div role="tablist" className="flex shrink-0 gap-1 overflow-x-auto rounded-2xl bg-white/60 p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className="display min-h-11 flex-1 whitespace-nowrap rounded-xl px-3 text-sm aria-selected:bg-[var(--ink)] aria-selected:text-white"
              onClick={() => setTab(t.id)}
            >
              {t.name}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="bt min-h-11 flex-1 px-3 text-sm" disabled={!history.length} onClick={undo}>
            ย้อนกลับ
          </button>
          <button type="button" className="bt min-h-11 flex-1 px-3 text-sm" disabled={!selected} onClick={remove}>
            <TrashIcon className="h-4 w-4" /> ลบชิ้นที่เลือก
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-2 pr-1">
          {tab === "frame" && (
            <div className="space-y-4">
              {[
                { name: "คริสต์มาสและปีใหม่", list: FESTIVE_THEMES },
                { name: "ทั่วไป", list: THEMES },
              ].map((g) => (
                <section key={g.name}>
                  <h2 className="mb-2 text-base">{g.name}</h2>
                  <div className="grid grid-cols-4 gap-2">
                    {g.list.map((t) => (
                      <button key={t.id} type="button" className="opt p-1 text-xs" aria-pressed={sheet.theme.id === t.id} onClick={() => setTheme(t)}>
                        <ThemeSwatch theme={t} />
                        <span className="block truncate py-1">{t.name}</span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
              <div className="rounded-2xl bg-white p-3">
                <label className="flex items-center justify-between gap-3">
                  <span className="display">ผสมกรอบเอง</span>
                  <input
                    type="color"
                    value={custom.bg}
                    className="h-11 w-16 cursor-pointer rounded-lg"
                    onChange={(e) => {
                      const c = { ...custom, bg: e.target.value };
                      setCustom(c);
                      setTheme(customTheme(c.bg, c.pattern));
                    }}
                  />
                </label>
                <div className="mt-3 flex flex-wrap gap-2">
                  {PATTERNS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={sheet.theme.id === "custom" && custom.pattern === p.id}
                      className="min-h-10 rounded-full bg-[var(--mint)] px-3 text-sm aria-pressed:bg-[var(--ink)] aria-pressed:text-white"
                      onClick={() => {
                        setCustom({ ...custom, pattern: p.id });
                        setTheme(customTheme(custom.bg, p.id));
                      }}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "sticker" && (
            <div className="space-y-4">
              {[
                { name: "คริสต์มาสและปีใหม่", list: FESTIVE_STICKERS },
                { name: "ทั่วไป", list: GENERAL_STICKERS },
              ].map((g) => (
                <section key={g.name}>
                  <h2 className="mb-2 text-base">{g.name}</h2>
                  <div className="grid grid-cols-5 gap-2 md:grid-cols-4">
                    {g.list.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-label={s.name}
                        disabled={!ready}
                        className="flex aspect-square items-center justify-center rounded-2xl bg-[var(--leaf)]/60 p-2 transition active:scale-90"
                        onClick={() => add({ ...place(s.aspect > 1.5 ? 110 : 140), kind: "sticker", sticker: s.id })}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={s.url} alt="" className="max-h-full max-w-full" draggable={false} />
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {tab === "text" && (
            <div className="space-y-4">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  addText(text);
                }}
              >
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={30}
                  placeholder="พิมพ์ข้อความ"
                  aria-label="ข้อความ"
                  className="min-h-12 min-w-0 flex-1 rounded-2xl bg-white px-4 text-base"
                />
                <button className="bt bt-ink" disabled={!text.trim()}>
                  ใส่
                </button>
              </form>
              {colorRow}
              <div className="flex flex-wrap gap-2">
                {[...FESTIVE_PHRASES, ...PHRASES].map((p) => (
                  <button key={p} type="button" className="display min-h-11 rounded-full bg-white px-4 text-sm" onClick={() => addText(p)}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === "pen" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="opt display min-h-12" aria-pressed={pen.neon} onClick={() => setPen({ ...pen, neon: true })}>
                  นีออน
                </button>
                <button type="button" className="opt display min-h-12" aria-pressed={!pen.neon} onClick={() => setPen({ ...pen, neon: false })}>
                  เมจิก
                </button>
              </div>
              {colorRow}
              <label className="block text-sm">
                ขนาดเส้น
                <input type="range" min={4} max={36} value={pen.width} className="mt-2 w-full accent-[var(--pink)]" onChange={(e) => setPen({ ...pen, width: Number(e.target.value) })} />
              </label>
              <p className="text-sm">วาดลงบนแผ่นภาพได้เลย</p>
            </div>
          )}

          {tab === "look" && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {LOOKS.map((l) => (
                  <button key={l.id} type="button" className="opt display min-h-12 text-sm" aria-pressed={look === l.id} onClick={() => setLook(l.id)}>
                    {l.name}
                  </button>
                ))}
              </div>
              <label className="block text-sm">
                ผิวเนียน
                <input type="range" min={0} max={1} step={0.1} value={smooth} className="mt-2 w-full accent-[var(--pink)]" onChange={(e) => setSmooth(Number(e.target.value))} />
              </label>
            </div>
          )}

          {tab !== "pen" && decor.length > 0 && (
            <button
              type="button"
              className="bt bt-ghost mt-3 text-sm"
              onClick={() => {
                commit([]);
                setSel(null);
              }}
            >
              <CloseIcon className="h-4 w-4" /> ล้างของตกแต่งทั้งหมด
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
