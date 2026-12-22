// จัดวางภาพลงกระดาษตามขนาดจริง (มม.) แล้วสั่งพิมพ์จากหน้าเดิม
// ไม่ใช้ iframe เพราะ Safari บน iPad จะพิมพ์หน้าแม่แทนเนื้อหาใน iframe

export type Paper = "a4" | "4x6";
export type PrintItem = { url: string; w: number; h: number };
export type Plan = { pageW: number; pageH: number; cols: number; rows: number; perPage: number; w: number; h: number; gap: number };

const PAPER: Record<Paper, { w: number; h: number; margin: number; gap: number }> = {
  a4: { w: 210, h: 297, margin: 5, gap: 3 },
  "4x6": { w: 101.6, h: 152.4, margin: 0, gap: 0 },
};

/** เลือกแนวกระดาษที่วางได้มากที่สุด; scale 0.5 = สติ๊กเกอร์จิ๋ว */
export function planPage(paper: Paper, item: { w: number; h: number }, scale: number): Plan {
  const p = PAPER[paper];
  const [w, h] = [item.w * scale, item.h * scale];
  const fit = (pageW: number, pageH: number): Plan => {
    const n = (page: number, size: number) => Math.max(0, Math.floor((page - p.margin * 2 + p.gap + 0.05) / (size + p.gap)));
    const [cols, rows] = [n(pageW, w), n(pageH, h)];
    return { pageW, pageH, cols, rows, perPage: cols * rows, w, h, gap: p.gap };
  };
  const [a, b] = [fit(p.w, p.h), fit(p.h, p.w)];
  return b.perPage > a.perPage ? b : a;
}

export async function printPhotos(items: PrintItem[], copies: number, paper: Paper, scale: number) {
  if (!items.length) return;
  document.getElementById("booth-print")?.remove();
  const root = document.createElement("div");
  root.id = "booth-print";

  // ภาพคนละขนาด (แถบ/การ์ด) แยกคนละชุดหน้า
  const groups = new Map<string, PrintItem[]>();
  for (const it of items) {
    const k = `${it.w.toFixed(1)}x${it.h.toFixed(1)}`;
    groups.set(k, [...(groups.get(k) ?? []), ...Array<PrintItem>(copies).fill(it)]);
  }
  let css = `@media screen{#booth-print{display:none}}
@media print{html,body{margin:0!important;padding:0!important;height:auto!important;min-height:0!important;background:#fff!important;display:block!important}
body>*:not(#booth-print){display:none!important}}
#booth-print .sheet{display:grid;align-content:center;justify-content:center;overflow:hidden;break-after:page;box-sizing:border-box}
#booth-print .sheet:last-child{break-after:auto}#booth-print img{display:block;width:100%;height:100%;max-width:none}`;
  const imgs: HTMLImageElement[] = [];
  let g = 0;
  for (const list of groups.values()) {
    const p = planPage(paper, list[0], scale);
    const name = `booth${g++}`;
    css += `@page ${name}{size:${p.pageW}mm ${p.pageH}mm;margin:0}`;
    if (groups.size === 1) css += `@page{size:${p.pageW}mm ${p.pageH}mm;margin:0}`;
    for (let i = 0; i < list.length; i += p.perPage) {
      const sheet = document.createElement("div");
      sheet.className = "sheet";
      // สูงน้อยกว่าหน้ากระดาษเล็กน้อย กันปัดเศษแล้วเกิดหน้าว่าง
      sheet.style.cssText = `page:${name};width:${p.pageW}mm;height:${p.pageH - 0.2}mm;gap:${p.gap}mm;grid-template-columns:repeat(${p.cols},${p.w}mm);grid-auto-rows:${p.h}mm`;
      for (const it of list.slice(i, i + p.perPage)) {
        const cell = document.createElement("div");
        // เส้นประตัดอยู่ในช่องว่างระหว่างภาพ ไม่ทับภาพ
        if (p.gap) cell.style.outline = "0.2mm dashed #aaa";
        const img = new Image();
        img.src = it.url;
        imgs.push(img);
        cell.append(img);
        sheet.append(cell);
      }
      root.append(sheet);
    }
  }
  const style = document.createElement("style");
  style.textContent = css;
  root.append(style);
  document.body.append(root);
  try {
    await Promise.all(imgs.map((i) => i.decode()));
  } catch {
    root.remove();
    throw new Error("โหลดภาพสำหรับพิมพ์ไม่สำเร็จ");
  }
  window.print();
}
