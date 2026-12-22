// รูปแบบแผ่นภาพของตู้ถ่ายสติ๊กเกอร์ — หน่วยเป็นพิกเซลที่ 300 dpi (แถบ 2×6 นิ้ว = 600×1800, การ์ด 4×6 นิ้ว = 1200×1800)
// เวลาส่งออกจริงคูณ exportScale ให้ละเอียดกว่า 300 dpi

export type Slot = { x: number; y: number; w: number; h: number; /** ลำดับภาพที่ใช้ในช่องนี้ */ shot: number };
export type Layout = {
  id: string;
  name: string;
  desc: string;
  w: number;
  h: number;
  /** จำนวนภาพที่ต้องใช้ */
  shots: number;
  slots: Slot[];
  /** จุดเริ่มของพื้นที่ข้อความด้านล่าง */
  footerY: number;
  exportScale: number;
};

function grid(w: number, cols: number, rows: number, cellH: number, margin: number, gap: number, top = margin, firstShot = 0): Slot[] {
  const cellW = (w - margin * 2 - gap * (cols - 1)) / cols;
  return Array.from({ length: cols * rows }, (_, i) => ({
    x: margin + (i % cols) * (cellW + gap),
    y: top + Math.floor(i / cols) * (cellH + gap),
    w: cellW,
    h: cellH,
    shot: firstShot + i,
  }));
}

// แผ่นสติ๊กเกอร์: ดวงใหญ่ 4 + ดวงเล็ก 8 (ภาพชุดเดียวกัน) ทุกดวงเป็นจัตุรัส
const sheetSmall = grid(1200, 4, 2, 258, 48, 24, 1176).map((s, i) => ({ ...s, shot: (i + Math.floor(i / 4)) % 4 }));

export const LAYOUTS: Layout[] = [
  { id: "strip4", name: "แถบ 4 ภาพ", desc: "2×6 นิ้ว", w: 600, h: 1800, shots: 4, slots: grid(600, 1, 4, 376, 36, 18), footerY: 1594, exportScale: 2 },
  { id: "strip3", name: "แถบ 3 ภาพ", desc: "2×6 นิ้ว", w: 600, h: 1800, shots: 3, slots: grid(600, 1, 3, 480, 36, 20), footerY: 1516, exportScale: 2 },
  { id: "grid4", name: "การ์ด 4 ช่อง", desc: "4×6 นิ้ว", w: 1200, h: 1800, shots: 4, slots: grid(1200, 2, 2, 720, 48, 24), footerY: 1512, exportScale: 1.5 },
  { id: "grid6", name: "การ์ด 6 ช่อง", desc: "4×6 นิ้ว", w: 1200, h: 1800, shots: 6, slots: grid(1200, 2, 3, 480, 48, 24), footerY: 1536, exportScale: 1.5 },
  { id: "sheet", name: "แผ่นสติ๊กเกอร์", desc: "12 ดวง 4×6 นิ้ว", w: 1200, h: 1800, shots: 4, slots: [...grid(1200, 2, 2, 540, 48, 24), ...sheetSmall], footerY: 1716, exportScale: 1.5 },
  { id: "polaroid", name: "โพลารอยด์", desc: "4×6 นิ้ว", w: 1200, h: 1800, shots: 1, slots: grid(1200, 1, 1, 1400, 60, 0), footerY: 1460, exportScale: 1.5 },
];

export const layoutById = (id: string) => LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0];
export const slotAspect = (l: Layout) => l.slots[0].w / l.slots[0].h;
/** ขนาดพิมพ์จริง (มม.) */
export const sizeMm = (l: Layout) => ({ w: (l.w / 300) * 25.4, h: (l.h / 300) * 25.4 });
