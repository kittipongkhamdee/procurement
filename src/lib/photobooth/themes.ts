// กรอบ/ลวดลายของแผ่นภาพ — วาดเป็นเวกเตอร์ทั้งหมด (ไม่ใช้อีโมจิ) จึงเหมือนกันทุกเครื่องและคมเมื่อพิมพ์

export type Pattern = "none" | "dots" | "gingham" | "hearts" | "stars" | "stripes" | "film" | "checker" | "confetti" | "grid" | "clouds" | "snow" | "pines" | "candy" | "fireworks";
export type Theme = { id: string; name: string; bg: string; alt: string; pattern: Pattern; ink: string; accent: string; radius: number; /** ตกแต่งเทศกาล: หิมะเกาะขอบภาพ + ไฟประดับ */ festive?: boolean; /** ข้อความบรรทัดสองเมื่องานไม่ได้ตั้งไว้ */ greeting?: string };

const XMAS = "Merry Christmas & Happy New Year";
export const FESTIVE_THEMES: Theme[] = [
  { id: "xmas-red", name: "แดงซานต้า", bg: "#b3122b", alt: "rgba(255,255,255,0.75)", pattern: "snow", ink: "#ffffff", accent: "#ffdf8c", radius: 20, festive: true, greeting: XMAS },
  { id: "xmas-pine", name: "ป่าสน", bg: "#0f4a35", alt: "#2b7a56", pattern: "pines", ink: "#ffffff", accent: "#ffdf8c", radius: 20, festive: true, greeting: XMAS },
  { id: "xmas-candy", name: "ลูกกวาด", bg: "#fffaf5", alt: "#d61f3a", pattern: "candy", ink: "#a50f28", accent: "#14603f", radius: 20, festive: true, greeting: XMAS },
  { id: "newyear", name: "คืนปีใหม่", bg: "#0b1a3d", alt: "#f0c95a", pattern: "fireworks", ink: "#ffffff", accent: "#f7d77a", radius: 20, festive: true, greeting: XMAS },
];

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
  { id: "snow", name: "หิมะ" },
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

function snowflake(ctx: Ctx, x: number, y: number, r: number) {
  ctx.lineWidth = r * 0.16;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const at = (q: number, da: number): [number, number] => [x + Math.cos(a + da) * r * q, y + Math.sin(a + da) * r * q];
    ctx.moveTo(x, y);
    ctx.lineTo(...at(1, 0));
    ctx.moveTo(...at(0.88, 0.32));
    ctx.lineTo(...at(0.58, 0));
    ctx.lineTo(...at(0.88, -0.32));
  }
  ctx.stroke();
}

/** หิมะเกาะขอบบนของภาพ — วาดทับหลังวางภาพ */
export function drawSnowCap(ctx: Ctx, x: number, y: number, w: number) {
  const rand = rng(Math.round(x * 7 + y * 13) + 5);
  const s = w / 528;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(x - 6 * s, y + 10 * s);
  ctx.quadraticCurveTo(x - 4 * s, y - 9 * s, x + 24 * s, y - 9 * s);
  ctx.lineTo(x + w - 24 * s, y - 9 * s);
  ctx.quadraticCurveTo(x + w + 4 * s, y - 9 * s, x + w + 6 * s, y + 10 * s);
  let cx = x + w + 6 * s;
  while (cx > x - 6 * s) {
    const step = Math.min(cx - (x - 6 * s), (30 + rand() * 46) * s);
    const drop = (12 + rand() * 22) * s;
    ctx.bezierCurveTo(cx - step * 0.1, y + 10 * s + drop, cx - step * 0.9, y + 10 * s + drop, cx - step, y + 10 * s);
    cx -= step;
    if (step < 1) break;
  }
  ctx.closePath();
  ctx.fill();
}

/** สายไฟประดับพาดตามแนวนอน */
export function drawLights(ctx: Ctx, w: number, y: number) {
  const n = Math.round(w / 200);
  const span = w / n;
  const colors = ["#ff4d5e", "#ffd34d", "#41c98a", "#5aa9ff"];
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#1d4a38";
  ctx.beginPath();
  ctx.moveTo(0, y);
  for (let i = 0; i < n; i++) ctx.quadraticCurveTo(i * span + span / 2, y + 26, (i + 1) * span, y);
  ctx.stroke();
  for (let i = 0; i < n * 4; i++) {
    const t = ((i % 4) + 0.5) / 4;
    const x = (Math.floor(i / 4) + t) * span;
    const by = y + 2 * t * (1 - t) * 26 + 12;
    ctx.fillStyle = colors[i % 4];
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(x, by, 17, 0, 7);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.ellipse(x, by, 7, 10, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#1d4a38";
    ctx.fillRect(x - 4, by - 13, 8, 6);
  }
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
    case "snow":
      scatter(66, (x, y, i) => {
        if (i % 3 === 0) return snowflake(ctx, x, y, 19);
        ctx.beginPath();
        ctx.arc(x, y, i % 3 === 1 ? 5 : 3, 0, 7);
        ctx.fill();
      });
      break;
    case "pines":
      scatter(84, (x, y, i) => {
        ctx.fillStyle = t.alt;
        ctx.beginPath();
        for (const [top, half] of [
          [-30, 14],
          [-16, 20],
          [0, 26],
        ]) {
          ctx.moveTo(x, y + top);
          ctx.lineTo(x + half, y + top + 24);
          ctx.lineTo(x - half, y + top + 24);
          ctx.closePath();
        }
        ctx.fill();
        ctx.fillStyle = "#ffdf8c";
        starPath(ctx, x, y - 31, 8);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x + 42, y + (i % 2 ? 10 : -14), 4, 0, 7);
        ctx.fill();
      });
      break;
    case "candy":
      for (let x = -h; x < w; x += 72) {
        for (const [o, sw, c] of [
          [0, 30, "#d61f3a"],
          [44, 8, "#1d7a50"],
        ] as const) {
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.moveTo(x + o, h);
          ctx.lineTo(x + o + sw, h);
          ctx.lineTo(x + o + sw + h, 0);
          ctx.lineTo(x + o + h, 0);
          ctx.fill();
        }
      }
      break;
    case "fireworks":
      ctx.lineCap = "round";
      scatter(124, (x, y, i) => {
        ctx.strokeStyle = ["#f0c95a", "#ff6b81", "#8fd0f5"][i % 3];
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let k = 0; k < 12; k++) {
          const a = (k * Math.PI) / 6;
          const r = k % 2 ? 32 : 44;
          ctx.moveTo(x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4);
          ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        starPath(ctx, x + 62, y + 14, 7);
        ctx.fill();
      });
      break;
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
