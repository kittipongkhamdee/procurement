"use client";

// ตั้งค่ากระดาษ + สั่งพิมพ์ภาพจากตู้ถ่ายภาพ — ใช้ร่วมกันทั้งหน้าตู้และหน้าจัดการของแอดมิน
import { useState } from "react";
import { planPage, printPhotos, type Paper, type PrintItem } from "@/lib/photobooth/print";
import { toastError } from "@/lib/swal";

export function PhotoboothPrintPanel({ items }: { items: PrintItem[] }) {
  const [paper, setPaper] = useState<Paper>("4x6");
  const [mini, setMini] = useState(false);
  const [copies, setCopies] = useState(1);
  const [busy, setBusy] = useState(false);
  if (!items.length) return null;

  const plan = planPage(paper, items[0], mini ? 0.5 : 1);
  const mixed = items.some((i) => Math.abs(i.w - items[0].w) > 1);
  const pages = Math.ceil((items.length * copies) / plan.perPage);
  const pick = (on: boolean) => `rounded-lg border-2 px-3 py-2 text-left text-sm ${on ? "border-navy-800 bg-navy-800/5 font-semibold" : "border-slate-200"}`;

  async function go() {
    setBusy(true);
    try {
      await printPhotos(items, copies, paper, mini ? 0.5 : 1);
    } catch (e) {
      void toastError(e instanceof Error ? e.message : "สั่งพิมพ์ไม่สำเร็จ");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4 text-slate-900">
      <fieldset>
        <legend className="label">กระดาษ</legend>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={paper === "4x6"} className={pick(paper === "4x6")} onClick={() => setPaper("4x6")}>
            โฟโต้ 4×6 นิ้ว
          </button>
          <button type="button" aria-pressed={paper === "a4"} className={pick(paper === "a4")} onClick={() => setPaper("a4")}>
            A4 / สติ๊กเกอร์ A4
          </button>
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">ขนาด</legend>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={!mini} className={pick(!mini)} onClick={() => setMini(false)}>
            เต็มขนาด
          </button>
          <button type="button" aria-pressed={mini} className={pick(mini)} onClick={() => setMini(true)}>
            สติ๊กเกอร์จิ๋ว (ครึ่งขนาด)
          </button>
        </div>
      </fieldset>
      <div>
        <span className="label">จำนวน{items.length > 1 ? "ต่อภาพ" : ""}</span>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary" aria-label="ลดจำนวน" onClick={() => setCopies((c) => Math.max(1, c - 1))}>
            −
          </button>
          <span className="w-10 text-center text-lg font-semibold tabular-nums">{copies}</span>
          <button type="button" className="btn-secondary" aria-label="เพิ่มจำนวน" onClick={() => setCopies((c) => Math.min(100, c + 1))}>
            +
          </button>
          {!mixed && items.length === 1 && plan.perPage > 1 && (
            <button type="button" className="btn-secondary" onClick={() => setCopies(plan.perPage)}>
              เต็มแผ่น ({plan.perPage})
            </button>
          )}
        </div>
      </div>
      <p className="text-sm text-slate-600">
        {mixed ? "ภาพคนละขนาดจะแยกพิมพ์คนละแผ่น" : `วางได้ ${plan.perPage} ภาพต่อแผ่น ใช้กระดาษ ${pages} แผ่น`}
        <br />
        ในหน้าต่างพิมพ์ เลือกขนาดกระดาษให้ตรงกัน และตั้งมาตราส่วน 100%
      </p>
      <button type="button" className="btn-primary w-full" disabled={busy} onClick={go}>
        {busy ? "กำลังเตรียมภาพ…" : "พิมพ์"}
      </button>
    </div>
  );
}
