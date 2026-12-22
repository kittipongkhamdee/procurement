// สติ๊กเกอร์ตกแต่ง — วาดเป็น SVG เองทั้งหมด มีขอบขาวแบบไดคัท จึงหน้าตาเหมือนกันทุกเครื่องและคมเมื่อพิมพ์

type Def = { id: string; name: string; w: number; h: number; /** เส้นรอบรูป ใช้ทำขอบขาว */ edge: string; body: string };

const INK = "#2b2233";
const star = "M50 8 62 36 92 39 69 59 76 89 50 73 24 89 31 59 8 39 38 36Z";
const heart = "M50 88C10 60 6 40 12 26 20 8 42 10 50 28 58 10 80 8 88 26 94 40 90 60 50 88Z";

const DEFS: Def[] = [
  { id: "heart", name: "หัวใจ", w: 100, h: 100, edge: `<path d="${heart}"/>`, body: `<path d="${heart}" fill="#f0355b"/><path d="M22 36c1-9 8-14 16-12" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".8"/>` },
  { id: "star", name: "ดาว", w: 100, h: 100, edge: `<path d="${star}"/>`, body: `<path d="${star}" fill="#ffc92e" stroke="#ffc92e" stroke-width="6" stroke-linejoin="round"/><circle cx="40" cy="50" r="4" fill="${INK}"/><circle cx="60" cy="50" r="4" fill="${INK}"/><path d="M43 59q7 7 14 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="33" cy="58" r="4.5" fill="#ff8f8f"/><circle cx="67" cy="58" r="4.5" fill="#ff8f8f"/>` },
  { id: "sparkle", name: "วิ้ง", w: 100, h: 100, edge: `<path d="M42 8Q47 47 84 52 47 57 42 94 37 57 6 52 37 47 42 8Z"/><path d="M80 6q2 14 14 16-12 2-14 16-2-14-14-16 12-2 14-16Z"/>`, body: `<path d="M42 8Q47 47 84 52 47 57 42 94 37 57 6 52 37 47 42 8Z" fill="#ffd84d"/><path d="M80 6q2 14 14 16-12 2-14 16-2-14-14-16 12-2 14-16Z" fill="#ff9fc0"/>` },
  { id: "bow", name: "โบว์", w: 120, h: 90, edge: `<path d="M60 38C40 8 12 6 8 20 4 40 6 58 12 64 26 70 46 56 60 46 74 56 94 70 108 64 114 58 116 40 112 20 108 6 80 8 60 38Z"/><path d="M54 48 36 84 52 78 60 54 68 78 84 84 66 48Z"/>`, body: `<path d="M54 48 36 84 52 78 60 54 68 78 84 84 66 48Z" fill="#e0567f"/><path d="M60 38C40 8 12 6 8 20 4 40 6 58 12 64 26 70 46 56 60 46 74 56 94 70 108 64 114 58 116 40 112 20 108 6 80 8 60 38Z" fill="#ff86a8"/><path d="M48 40Q32 32 22 34M72 40Q88 32 98 34" stroke="#e0567f" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="50" y="32" width="20" height="22" rx="8" fill="#e0567f"/>` },
  { id: "crown", name: "มงกุฎ", w: 120, h: 90, edge: `<path d="M14 78 8 24 36 46 60 10 84 46 112 24 106 78Z"/>`, body: `<path d="M14 78 8 24 36 46 60 10 84 46 112 24 106 78Z" fill="#ffc92e" stroke="#ffc92e" stroke-width="4" stroke-linejoin="round"/><path d="M14 68h92l-1 12H15Z" fill="#f0a21a"/><circle cx="60" cy="56" r="7" fill="#f0355b"/><circle cx="32" cy="60" r="5" fill="#3f8ef0"/><circle cx="88" cy="60" r="5" fill="#2aa77a"/>` },
  { id: "cat", name: "หูแมว", w: 180, h: 100, edge: `<path d="M14 92Q8 40 30 10 58 18 74 48L50 66Z"/><path d="M166 92Q172 40 150 10 122 18 106 48L130 66Z"/>`, body: `<path d="M14 92Q8 40 30 10 58 18 74 48L50 66Z" fill="${INK}"/><path d="M24 70Q20 44 34 26 50 32 60 48L44 58Z" fill="#ff9fc0"/><path d="M166 92Q172 40 150 10 122 18 106 48L130 66Z" fill="${INK}"/><path d="M156 70Q160 44 146 26 130 32 120 48L136 58Z" fill="#ff9fc0"/>` },
  { id: "bunny", name: "หูกระต่าย", w: 140, h: 150, edge: `<path d="M50 140C20 100 14 14 36 10 58 8 66 90 62 136Z"/><path d="M90 140C120 100 126 14 104 10 82 8 74 90 78 136Z"/>`, body: `<path d="M50 140C20 100 14 14 36 10 58 8 66 90 62 136Z" fill="#fff" stroke="#e6d5dc" stroke-width="2"/><path d="M50 122C32 92 28 34 38 28 48 28 54 90 54 122Z" fill="#ffb6cb"/><path d="M90 140C120 100 126 14 104 10 82 8 74 90 78 136Z" fill="#fff" stroke="#e6d5dc" stroke-width="2"/><path d="M90 122C108 92 112 34 102 28 92 28 86 90 86 122Z" fill="#ffb6cb"/>` },
  { id: "glasses", name: "แว่นหัวใจ", w: 180, h: 80, edge: `<path d="M46 74C10 52 6 36 12 22 20 8 38 10 46 24 54 10 72 8 80 22 86 36 82 52 46 74Z"/><path d="M134 74C98 52 94 36 100 22 108 8 126 10 134 24 142 10 160 8 168 22 174 36 170 52 134 74Z"/><path d="M80 30h20v8H80Z"/>`, body: `<path d="M78 32q12-10 24 0" fill="none" stroke="#c71840" stroke-width="8"/><g fill="#f0355b" fill-opacity=".72" stroke="#c71840" stroke-width="7"><path d="M46 70C14 50 10 36 15 25 22 13 38 15 46 28 54 15 70 13 77 25 82 36 78 50 46 70Z"/><path d="M134 70C102 50 98 36 103 25 110 13 126 15 134 28 142 15 158 13 165 25 170 36 166 50 134 70Z"/></g><path d="M24 34l10-9M112 34l10-9" stroke="#fff" stroke-width="6" stroke-linecap="round"/>` },
  { id: "shades", name: "แว่นดำ", w: 180, h: 70, edge: `<path d="M8 12H172L166 34Q160 62 130 62 102 62 96 28H84Q78 62 50 62 20 62 14 34Z"/>`, body: `<path d="M8 12H172L166 34Q160 62 130 62 102 62 96 28H84Q78 62 50 62 20 62 14 34Z" fill="${INK}"/><path d="M28 24 44 24 30 46ZM114 24 130 24 116 46Z" fill="#fff" opacity=".45"/>` },
  { id: "flower", name: "ดอกไม้", w: 100, h: 100, edge: `<g><circle cx="50" cy="26" r="18"/><circle cx="73" cy="43" r="18"/><circle cx="64" cy="70" r="18"/><circle cx="36" cy="70" r="18"/><circle cx="27" cy="43" r="18"/></g>`, body: `<g fill="#a98bf0"><circle cx="50" cy="26" r="18"/><circle cx="73" cy="43" r="18"/><circle cx="64" cy="70" r="18"/><circle cx="36" cy="70" r="18"/><circle cx="27" cy="43" r="18"/></g><circle cx="50" cy="51" r="14" fill="#ffd84d"/>` },
  { id: "cherry", name: "เชอร์รี่", w: 100, h: 100, edge: `<circle cx="30" cy="70" r="20"/><circle cx="70" cy="74" r="20"/><path d="M30 54Q38 24 62 12 70 34 70 56" fill="none"/><path d="M62 12Q86 6 92 24 74 34 62 12Z"/>`, body: `<path d="M30 54Q38 24 62 12 70 34 70 56" fill="none" stroke="#3d7a3a" stroke-width="5" stroke-linecap="round"/><path d="M62 12Q86 6 92 24 74 34 62 12Z" fill="#5fae4f"/><circle cx="30" cy="70" r="20" fill="#e4274a"/><circle cx="70" cy="74" r="20" fill="#e4274a"/><path d="M20 66q2-8 9-9M60 70q2-8 9-9" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/>` },
  { id: "rainbow", name: "สายรุ้ง", w: 140, h: 90, edge: `<path d="M16 72A54 54 0 0 1 124 72L92 72A22 22 0 0 0 48 72Z"/><ellipse cx="28" cy="72" rx="22" ry="13"/><ellipse cx="112" cy="72" rx="22" ry="13"/>`, body: `<g fill="none" stroke-width="9"><path d="M20 72a50 50 0 0 1 100 0" stroke="#f0355b"/><path d="M29 72a41 41 0 0 1 82 0" stroke="#ffc92e"/><path d="M38 72a32 32 0 0 1 64 0" stroke="#2aa77a"/><path d="M47 72a23 23 0 0 1 46 0" stroke="#3f8ef0"/></g><g fill="#fff" stroke="#dfe7f2" stroke-width="2"><ellipse cx="28" cy="72" rx="22" ry="13"/><ellipse cx="112" cy="72" rx="22" ry="13"/></g>` },
  { id: "bolt", name: "สายฟ้า", w: 80, h: 100, edge: `<path d="M46 6 10 56H34L26 94 70 38H44Z"/>`, body: `<path d="M46 6 10 56H34L26 94 70 38H44Z" fill="#ffc92e" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>` },
  { id: "party", name: "หมวกปาร์ตี้", w: 100, h: 120, edge: `<path d="M50 20 88 108Q50 122 12 108Z"/><circle cx="50" cy="18" r="13"/>`, body: `<path d="M50 20 88 108Q50 122 12 108Z" fill="#3f8ef0"/><path d="M39 46 66 58 71 70 33 60ZM25 78 78 88 83 99 20 90Z" fill="#ffd84d"/><circle cx="50" cy="18" r="13" fill="#f0355b"/>` },
  { id: "grad", name: "หมวกบัณฑิต", w: 140, h: 100, edge: `<path d="M70 10 134 38 70 66 6 38Z"/><path d="M34 50V76Q70 96 106 76V50Z"/><path d="M118 42V80" fill="none"/><circle cx="118" cy="82" r="7"/>`, body: `<path d="M34 50V76Q70 96 106 76V50Z" fill="#123361"/><path d="M70 10 134 38 70 66 6 38Z" fill="#1b4177"/><path d="M70 38 118 44V80" fill="none" stroke="#ffc92e" stroke-width="4"/><circle cx="118" cy="82" r="7" fill="#ffc92e"/>` },
  { id: "blush", name: "แก้มแดง", w: 180, h: 60, edge: ``, body: `<g fill="#ff7f95" opacity=".6"><ellipse cx="34" cy="30" rx="28" ry="18"/><ellipse cx="146" cy="30" rx="28" ry="18"/></g><g stroke="#e4506d" stroke-width="4" stroke-linecap="round"><path d="M22 36l7-13M34 38l7-13M46 36l5-10M132 36l5-10M142 38l7-13M154 36l7-13"/></g>` },
  { id: "paw", name: "อุ้งเท้า", w: 100, h: 100, edge: `<path d="M50 48C30 48 20 66 22 78 26 92 40 86 50 86 60 86 74 92 78 78 80 66 70 48 50 48Z"/><ellipse cx="18" cy="46" rx="10" ry="13"/><ellipse cx="38" cy="24" rx="10" ry="14"/><ellipse cx="62" cy="24" rx="10" ry="14"/><ellipse cx="82" cy="46" rx="10" ry="13"/>`, body: `<g fill="#f58f4c"><path d="M50 48C30 48 20 66 22 78 26 92 40 86 50 86 60 86 74 92 78 78 80 66 70 48 50 48Z"/><ellipse cx="18" cy="46" rx="10" ry="13"/><ellipse cx="38" cy="24" rx="10" ry="14"/><ellipse cx="62" cy="24" rx="10" ry="14"/><ellipse cx="82" cy="46" rx="10" ry="13"/></g>` },
  { id: "music", name: "ตัวโน้ต", w: 100, h: 100, edge: `<path d="M34 20 86 8V70H74V34L46 40V82H34Z"/><ellipse cx="32" cy="80" rx="16" ry="12"/><ellipse cx="72" cy="70" rx="16" ry="12"/>`, body: `<g fill="#6a44b5"><path d="M34 20 86 8V70H76V34L44 41V82H34Z"/><ellipse cx="30" cy="80" rx="15" ry="11"/><ellipse cx="72" cy="70" rx="15" ry="11"/></g>` },
];

const PAD = 8;
export type Sticker = { id: string; name: string; /** สัดส่วน กว้าง/สูง */ aspect: number; url: string };

export const STICKERS: Sticker[] = DEFS.map((d) => {
  const [w, h] = [d.w + PAD * 2, d.h + PAD * 2];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 4}" height="${h * 4}" viewBox="${-PAD} ${-PAD} ${w} ${h}"><g fill="#fff" stroke="#fff" stroke-width="12" stroke-linejoin="round" stroke-linecap="round">${d.edge}</g>${d.body}</svg>`;
  return { id: d.id, name: d.name, aspect: w / h, url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
});

export const PHRASES = ["เพื่อนกันตลอดไป", "น่ารักไม่ไหว", "ยิ้มหน่อย!", "จบแล้วจ้า", "วันดีๆ", "สู้ๆ นะ", "BEST DAY", "LOVE"];

const cache = new Map<string, HTMLImageElement>();
export const stickerImage = (id: string) => cache.get(id);
export async function loadStickers() {
  await Promise.all(
    STICKERS.filter((s) => !cache.has(s.id)).map(async (s) => {
      const img = new Image();
      img.src = s.url;
      await img.decode();
      cache.set(s.id, img);
    }),
  );
}
