// ประกอบแผ่นภาพ: พื้นหลัง → ภาพ → ข้อความ/โลโก้ → ของตกแต่ง — ใช้ตัวเดียวทั้งตัวอย่างบนจอและไฟล์จริง

import type { Layout } from "./layouts";
import { drawBackground, drawLights, drawSnowCap, type Theme } from "./themes";
import { STICKERS, stickerImage } from "./stickers";

type Ctx = CanvasRenderingContext2D;
type Placed = { id: string; x: number; y: number; /** ความสูง (หน่วยของแผ่นภาพ) */ size: number; rot: number };
export type StickerItem = Placed & { kind: "sticker"; sticker: string };
export type TextItem = Placed & { kind: "text"; text: string; color: string };
export type StrokeItem = { id: string; kind: "stroke"; neon: boolean; color: string; width: number; points: [number, number][] };
export type Decor = StickerItem | TextItem | StrokeItem;

export type Sheet = {
  layout: Layout;
  theme: Theme;
  /** ภาพที่ปรับโทนแล้ว ตามลำดับที่เลือก */
  shots: (HTMLCanvasElement | null)[];
  title: string;
  subtitle: string;
  date: string;
  logo: HTMLImageElement | null;
  /** font-family จริงที่ next/font ตั้งให้ */
  font: string;
};

function fitText(ctx: Ctx, text: string, cx: number, y: number, maxW: number, size: number, weight: number, color: string, font: string) {
  ctx.textBaseline = "middle";
  ctx.textAlign = "left"; // จัดกึ่งกลางเอง — Safari บางรุ่นวัด textAlign center กับภาษาไทยเพี้ยน
  ctx.fillStyle = color;
  let s = size;
  let w = 0;
  for (; s >= size * 0.4; s -= 1) {
    ctx.font = `${weight} ${s}px ${font}`;
    w = ctx.measureText(text).width;
    if (w <= maxW) break;
  }
  ctx.fillText(text, cx - w / 2, y);
}

export function drawSheet(ctx: Ctx, s: Sheet) {
  const { layout: l, theme: t } = s;
  drawBackground(ctx, t, l.w, l.h);

  for (const slot of l.slots) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(slot.x, slot.y, slot.w, slot.h, slot.w < 300 ? t.radius * 0.6 : t.radius);
    ctx.clip();
    const img = s.shots[slot.shot];
    if (img) {
      // ตัดกึ่งกลางเผื่อสัดส่วนภาพไม่ตรงช่อง (สลับแบบหลังถ่าย)
      const k = Math.max(slot.w / img.width, slot.h / img.height);
      const [w, h] = [slot.w / k, slot.h / k];
      ctx.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, slot.x, slot.y, slot.w, slot.h);
    } else {
      ctx.fillStyle = "#d5dbd8";
      ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
      fitText(ctx, String(slot.shot + 1), slot.x + slot.w / 2, slot.y + slot.h / 2, slot.w, slot.h * 0.35, 600, "#ffffff", s.font);
    }
    ctx.restore();
  }

  if (t.festive) {
    for (const slot of l.slots) drawSnowCap(ctx, slot.x, slot.y, slot.w);
    ctx.save();
    drawLights(ctx, l.w, 4);
    ctx.restore();
  }

  // ข้อความท้ายแผ่น — มีลายพื้นหลังให้รองแผ่นสีทึบ จะได้อ่านออก
  const top = l.footerY;
  const h = l.h - top;
  const cx = l.w / 2;
  const subtitle = s.subtitle || t.greeting;
  const compact = h < 120;
  const film = t.pattern === "film";
  const maxW = l.w - (film ? 120 : 96);
  if (t.pattern !== "none" && !film) {
    const pad = compact ? 14 : 24;
    ctx.fillStyle = t.bg;
    ctx.beginPath();
    ctx.roundRect(36, top + pad, l.w - 72, h - pad * 2, compact ? 20 : 26);
    ctx.fill();
  }
  ctx.save();
  if (compact) {
    fitText(ctx, [s.title, t.greeting ?? s.date].filter(Boolean).join("  •  "), cx, top + h / 2, maxW, 26, 600, t.ink, s.font);
  } else {
    const u = Math.min(h / 206, 1.5);
    const lines = [
      s.title && { text: s.title, size: 38 * u, weight: 600, color: t.ink },
      subtitle && { text: subtitle, size: 25 * u, weight: 500, color: t.accent },
      s.date && { text: s.date, size: 20 * u, weight: 400, color: t.ink },
    ].filter((x) => !!x);
    const logoH = s.logo && h >= 260 ? 72 * u * 0.9 : 0;
    const gap = 1.55;
    const total = lines.reduce((a, x) => a + x.size * gap, 0) + (logoH ? logoH + 10 : 0);
    let y = top + (h - total) / 2;
    if (s.logo && logoH) {
      const w = (s.logo.naturalWidth / s.logo.naturalHeight) * logoH;
      ctx.drawImage(s.logo, cx - w / 2, y, w, logoH);
      y += logoH + 10;
    }
    for (const x of lines) {
      fitText(ctx, x.text, cx, y + (x.size * gap) / 2, maxW, x.size, x.weight, x.color, s.font);
      y += x.size * gap;
    }
  }
  ctx.restore();
}

let measure: Ctx | null = null;
export function decorBox(d: StickerItem | TextItem, font: string): { w: number; h: number } {
  if (d.kind === "sticker") return { w: d.size * (STICKERS.find((s) => s.id === d.sticker)?.aspect ?? 1), h: d.size };
  measure ??= document.createElement("canvas").getContext("2d")!;
  measure.font = `600 ${d.size * 0.62}px ${font}`;
  return { w: measure.measureText(d.text).width + d.size * 0.35, h: d.size };
}

function strokePath(ctx: Ctx, pts: [number, number][]) {
  ctx.beginPath();
  ctx.moveTo(...pts[0]);
  if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  }
  ctx.stroke();
}

export function drawDecor(ctx: Ctx, items: Decor[], font: string) {
  for (const d of items) {
    ctx.save();
    ctx.lineCap = ctx.lineJoin = "round";
    if (d.kind === "stroke") {
      // ปากกานีออน = เส้นสีฟุ้งซ้อนกัน + แกนขาว (ไม่ใช้ shadowBlur เพราะค่าไม่ยืดตามสเกลส่งออก)
      ctx.strokeStyle = d.color;
      if (d.neon) {
        for (const [k, a] of [
          [2.6, 0.14],
          [1.9, 0.25],
          [1.35, 0.75],
        ]) {
          ctx.globalAlpha = a;
          ctx.lineWidth = d.width * k;
          strokePath(ctx, d.points);
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = d.width * 0.55;
      } else ctx.lineWidth = d.width;
      strokePath(ctx, d.points);
    } else {
      const { w, h } = decorBox(d, font);
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      if (d.kind === "sticker") {
        const img = stickerImage(d.sticker);
        if (img) ctx.drawImage(img, -w / 2, -h / 2, w, h);
      } else {
        ctx.font = `600 ${d.size * 0.62}px ${font}`;
        ctx.textBaseline = "middle";
        const x = -w / 2 + d.size * 0.175;
        ctx.strokeStyle = d.color.toLowerCase() === "#ffffff" ? "#2b2233" : "#ffffff";
        ctx.lineWidth = d.size * 0.2;
        ctx.strokeText(d.text, x, 0);
        ctx.fillStyle = d.color;
        ctx.fillText(d.text, x, 0);
      }
    }
    ctx.restore();
  }
}

export async function exportJpeg(s: Sheet, decor: Decor[]): Promise<Blob> {
  const k = s.layout.exportScale;
  const c = document.createElement("canvas");
  c.width = s.layout.w * k;
  c.height = s.layout.h * k;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.scale(k, k);
  drawSheet(ctx, s);
  drawDecor(ctx, decor, s.font);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("สร้างไฟล์ภาพไม่สำเร็จ"))), "image/jpeg", 0.92));
}
