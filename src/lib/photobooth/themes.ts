// กรอบ/ลวดลายของแผ่นภาพ — วาดเป็นเวกเตอร์ทั้งหมด (ไม่ใช้อีโมจิ) จึงเหมือนกันทุกเครื่องและคมเมื่อพิมพ์

export type Pattern = "none" | "dots" | "gingham" | "hearts" | "stars" | "stripes" | "film" | "checker" | "confetti" | "grid" | "clouds";
export type Theme = { id: string; name: string; bg: string; alt: string; pattern: Pattern; ink: string; accent: string; radius: number };

export const THEMES: Theme[] = [
  { id: "studio", name: "ขาวสตูดิโอ", bg: "#ffffff", alt: "#eeeeee", pattern: "none", ink: "#1c1c1c", accent: "#777777", radius: 0 },
  { id: "noir", name: "ดำมินิมอล", bg: "#151515", alt: "#2a2a2a", pattern: "none", ink: "#ffffff", accent: "#b9b9b9", radius: 0 },
  { id: "film", name: "ฟิล์ม", bg: "#1b1714", alt: "#f3ead7", pattern: "film", ink: "#f7dfa5", accent: "#e88a3c", radius: 6 },
  { id: "school", name: "กรมท่า-ทอง", bg: "#0c2447", alt: "#c19a2e", pattern: "stars", ink: "#ffffff", accent: "#e3c56c", radius: 10 },
  { id: "gingham", name: "ปิกนิกชมพู", bg: "#fff5f7", alt: "#f9a8bf", pattern: "gingham", ink: "#a3224d", accent: "#d9436f", radius: 22 },
  { id: "butter", name: "จุดเนย", bg: "#ffe99a", alt: "#ffffff", pattern: "dots", ink: "#5b3a12", accent: "#a8610a", radius: 22 },
  { id: "cherry", name: "หัวใจเชอร์รี่", bg: "#e4274a", alt: "#ff7f95", pattern: "hearts", ink: "#ffffff", accent: "#ffe0a3", radius: 22 },
  { id: "mint", name: "สมุดกราฟมิ้นท์", bg: "#e4f6ec", alt: "#a9dcc0", pattern: "grid", ink: "#17523a", accent: "#2b7d5b", radius: 14 },
  { id: "sky", name: "ก้อนเมฆ", bg: "#8fd0f5", alt: "#ffffff", pattern: "clouds", ink: "#0b3b5c", accent: "#0b5688", radius: 28 },
  { id: "lilac", name: "ดาวลาเวนเดอร์", bg: "#dccff7", alt: "#ffffff", pattern: "stars", ink: "#42297a", accent: "#6a44b5", radius: 22 },
  { id: "checker", name: "หมากรุก", bg: "#ffffff", alt: "#20242b", pattern: "checker", ink: "#20242b", accent: "#e4274a", radius: 8 },
  { id: "party", name: "งานเลี้ยง", bg: "#fffaf0", alt: "#ffffff", pattern: "confetti", ink: "#2a2350", accent: "#e4274a", radius: 18 },
];

export const PATTERNS: { id: Pattern; name: string }[] = [
  { id: "none", name: "เรียบ" },
  { id: "dots", name: "จุด" },
  { id: "gingham", name: "ผ้าปิกนิก" },
  { id: "hearts", name: "หัวใจ" },
  { id: "stars", name: "ดาว" },
  { id: "stripes", name: "ริ้ว" },
  { id: "checker", name: "หมากรุก" },
  { id: "grid", name: "กราฟ" },
  { id: "clouds", name: "เมฆ" },
  { id: "confetti", name: "คอนเฟตตี" },
  { id: "film", name: "ฟิล์ม" },
];

function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
}

/** กรอบที่ผู้ใช้เลือกสี/ลายเอง — คำนวณสีตัวหนังสือให้อ่านออกเสมอ */
export function customTheme(bg: string, pattern: Pattern): Theme {
  const dark = luminance(bg) < 145;
  const alt = pattern === "film" ? (dark ? "#f3ead7" : "#20242b") : dark ? "rgba(255,255,255,0.28)" : pattern === "clouds" ? "#ffffff" : "rgba(30,30,40,0.14)";
  return { id: "custom", name: "สีของฉัน", bg, alt, pattern, ink: dark ? "#ffffff" : "#22242c", accent: dark ? "#ffe9a8" : "#55586a", radius: 18 };
}

type Ctx = CanvasRenderingContext2D;

export function heartPath(ctx: Ctx, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.45);
  ctx.bezierCurveTo(x - s * 0.95, y - s * 0.15, x - s * 0.45, y - s * 0.75, x, y - s * 0.25);
  ctx.bezierCurveTo(x + s * 0.45, y - s * 0.75, x + s * 0.95, y - s * 0.15, x, y + s * 0.45);
  ctx.closePath();
}

export function starPath(ctx: Ctx, x: number, y: number, r: number, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot - Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * 0.48 : r;
    ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
}

/** ตัวเลขสุ่มแบบคงที่ — ลายต้องเหมือนเดิมทุกครั้งที่วาดใหม่ */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** วาดพื้นหลัง + ลาย เต็มแผ่น w×h */
export function drawBackground(ctx: Ctx, t: Theme, w: number, h: number) {
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.fillStyle = t.alt;
  ctx.strokeStyle = t.alt;
  /** วางตามตารางสลับฟันปลา */
  const scatter = (step: number, draw: (x: number, y: number, i: number) => void) => {
    let i = 0;
    for (let r = 0, y = step / 2; y < h + step; y += step * 0.86, r++) for (let x = r % 2 ? step : step / 2; x < w + step; x += step) draw(x, y, i++);
  };
  switch (t.pattern) {
    case "dots":
      scatter(48, (x, y) => {
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, 7);
        ctx.fill();
      });
      break;
    case "hearts":
      scatter(62, (x, y, i) => {
        heartPath(ctx, x, y, i % 3 ? 14 : 20);
        ctx.fill();
      });
      break;
    case "stars":
      scatter(70, (x, y, i) => {
        starPath(ctx, x, y, i % 3 ? 9 : 17, i);
        ctx.fill();
      });
      break;
    case "gingham":
      ctx.globalAlpha *= 0.45;
      for (let x = 0; x < w; x += 60) ctx.fillRect(x, 0, 30, h);
      for (let y = 0; y < h; y += 60) ctx.fillRect(0, y, w, 30);
      break;
    case "stripes":
      for (let x = -h; x < w; x += 56) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 24, 0);
        ctx.lineTo(x + 24 + h, h);
        ctx.lineTo(x + h, h);
        ctx.fill();
      }
      break;
    case "checker":
      for (let y = 0, r = 0; y < h; y += 30, r++) for (let x = r % 2 ? 30 : 0; x < w; x += 60) ctx.fillRect(x, y, 30, 30);
      break;
    case "grid":
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 15; x < w; x += 30) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 15; y < h; y += 30) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
      break;
    case "clouds":
      scatter(150, (x, y, i) => {
        const s = i % 2 ? 0.7 : 1;
        ctx.beginPath();
        ctx.arc(x - 26 * s, y, 18 * s, 0, 7);
        ctx.arc(x, y - 12 * s, 26 * s, 0, 7);
        ctx.arc(x + 28 * s, y, 18 * s, 0, 7);
        ctx.rect(x - 26 * s, y, 54 * s, 18 * s);
        ctx.fill();
      });
      break;
    case "confetti": {
      const rand = rng(42);
      const colors = ["#e4274a", "#ffc531", "#2aa77a", "#3f8ef0", "#a26be8"];
      for (let i = 0; i < (w * h) / 2600; i++) {
        ctx.save();
        ctx.fillStyle = colors[i % 5];
        ctx.translate(rand() * w, rand() * h);
        ctx.rotate(rand() * 7);
        if (i % 3) ctx.fillRect(-9, -4, 18, 8);
        else {
          ctx.beginPath();
          ctx.arc(0, 0, 6, 0, 7);
          ctx.fill();
        }
        ctx.restore();
      }
      break;
    }
    case "film":
      for (let y = 16; y < h - 10; y += 40) {
        for (const x of [8, w - 26]) {
          ctx.beginPath();
          ctx.roundRect(x, y, 18, 24, 4);
          ctx.fill();
        }
      }
      break;
  }
  ctx.restore();
}
