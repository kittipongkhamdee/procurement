"use client";

// ฟอร์มแก้ไขค่าในบันทึกข้อความรายงานผลการตรวจสอบพัสดุประจำปี (ตามแบบของโรงเรียน) — ระบบเติมค่าจากรอบตรวจสอบให้ แก้ไขได้ทุกช่องก่อนพิมพ์
// ค่าที่แก้จำไว้ในเครื่องนี้ต่อรอบ (localStorage) และส่งให้ตัวพิมพ์ผ่าน ?f= — ยังไม่บันทึกลงฐานข้อมูล

import { useRef, useState } from "react";
import { Modal, type ModalHandle } from "@/components/modal";
import { ThaiDatePicker } from "@/components/thai-date-picker";
import { PrinterIcon } from "@/components/icons";
import { toastError } from "@/lib/swal";
import { encodeAuditMemoOverrides, mergeAuditMemoForm, type AuditMemoForm } from "@/lib/asset-audit-memo";
import { getAuditMemoDefaults } from "../memo-actions";

const storeKey = (roundId: string) => `asset-audit-memo:${roundId}`;

function readStored(roundId: string): Partial<AuditMemoForm> | null {
  try {
    const raw = window.localStorage.getItem(storeKey(roundId));
    return raw ? (JSON.parse(raw) as Partial<AuditMemoForm>) : null;
  } catch {
    return null;
  }
}
function writeStored(roundId: string, value: Partial<AuditMemoForm> | null) {
  try {
    if (value) window.localStorage.setItem(storeKey(roundId), JSON.stringify(value));
    else window.localStorage.removeItem(storeKey(roundId));
  } catch {
    /* ไม่มีที่เก็บ (โหมดส่วนตัว ฯลฯ) — ข้าม ไม่กระทบการพิมพ์ */
  }
}

/** เฉพาะคีย์ที่ต่างจากค่าที่ระบบเติม */
function diffForm(defaults: AuditMemoForm, form: AuditMemoForm): Partial<AuditMemoForm> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(defaults) as (keyof AuditMemoForm)[]) {
    if (JSON.stringify(defaults[k]) !== JSON.stringify(form[k])) out[k] = form[k];
  }
  return out as Partial<AuditMemoForm>;
}

function Text({ label, value, onChange, placeholder, className = "" }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="input w-full" />
    </div>
  );
}
function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input type="number" inputMode="numeric" min={0} value={value} onChange={(e) => onChange(e.target.value)} className="input w-full text-right" />
    </div>
  );
}
function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-slate-200 p-3">
      <legend className="px-1 text-sm font-semibold text-navy-800">{title}</legend>
      {hint && <p className="mb-2 text-xs text-slate-500">{hint}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{children}</div>
    </fieldset>
  );
}

function NameList({ label, names, onChange, min }: { label: string; names: string[]; onChange: (v: string[]) => void; min: number }) {
  const shown = names.length >= min ? names : [...names, ...Array(min - names.length).fill("")];
  return (
    <div className="sm:col-span-3">
      <label className="label">{label}</label>
      <div className="space-y-2">
        {shown.map((n, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-sm text-slate-500">{i === 0 ? "ประธานกรรมการ" : "กรรมการ"}</span>
            <input value={n} onChange={(e) => onChange(shown.map((x, k) => (k === i ? e.target.value : x)))} className="input w-full" placeholder="ชื่อ-สกุล (ว่าง = เส้นจุดไข่ปลา)" />
            {shown.length > min && (
              <button type="button" onClick={() => onChange(shown.filter((_, k) => k !== i))} className="btn-danger btn-sm" aria-label="ลบ">
                ลบ
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={() => onChange([...shown, ""])} className="btn-secondary btn-sm">
          + เพิ่มกรรมการ
        </button>
      </div>
    </div>
  );
}

export function AuditMemoDialog({ roundId, className = "btn-secondary btn-sm" }: { roundId: string; className?: string }) {
  const ref = useRef<ModalHandle>(null);
  const [defaults, setDefaults] = useState<AuditMemoForm | null>(null);
  const [form, setForm] = useState<AuditMemoForm | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    if (defaults || loading) return;
    setLoading(true);
    const res = await getAuditMemoDefaults(roundId);
    setLoading(false);
    if (!res.form) {
      await toastError(res.error ?? "โหลดข้อมูลไม่สำเร็จ");
      return;
    }
    setDefaults(res.form);
    setForm(mergeAuditMemoForm(res.form, readStored(roundId)));
  }

  const set = <K extends keyof AuditMemoForm>(k: K, v: AuditMemoForm[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  function print() {
    if (!form || !defaults) return;
    const changes = diffForm(defaults, form);
    writeStored(roundId, Object.keys(changes).length > 0 ? changes : null);
    const q = Object.keys(changes).length > 0 ? `?f=${encodeAuditMemoOverrides(changes)}` : "";
    window.open(`/asset-audits/${roundId}/memo/pdf${q}`, "_blank", "noopener");
  }
  function reset() {
    if (!defaults) return;
    writeStored(roundId, null);
    setForm(defaults);
  }

  const gSum = form ? (Number(form.g_ok) || 0) + (Number(form.g_bad) || 0) : 0;
  const nSum = form ? (Number(form.n_ok) || 0) + (Number(form.n_bad) || 0) : 0;

  return (
    <Modal
      ref={ref}
      title="บันทึกข้อความรายงานผลการตรวจสอบพัสดุประจำปี"
      wide
      lazy
      onOpenChange={(open) => open && load()}
      trigger={
        <span className={className}>
          <PrinterIcon className="h-3.5 w-3.5" />
          บันทึกข้อความรายงานผล
        </span>
      }
    >
      {!form ? (
        <p className="py-6 text-center text-sm text-slate-500">{loading ? "กำลังโหลดข้อมูลจากรอบตรวจสอบ..." : "ไม่มีข้อมูล"}</p>
      ) : (
        <div className="space-y-4">
          <p className="rounded-md bg-slate-50 p-3 text-xs text-slate-600">
            ระบบเติมค่าจากรอบตรวจสอบนี้ให้แล้ว แก้ไขได้ทุกช่องก่อนพิมพ์ — ช่องที่เว้นว่างจะเป็นเส้นจุดไข่ปลาให้เขียนมือ ค่าที่แก้จะจำไว้ในเครื่องนี้ (ยังไม่บันทึกลงระบบกลาง)
          </p>

          <Group title="หัวเอกสาร">
            <Text label="ส่วนราชการ (โรงเรียน)" value={form.school_name} onChange={(v) => set("school_name", v)} />
            <Text label="ที่ (เลขที่หนังสือ)" value={form.doc_no} onChange={(v) => set("doc_no", v)} placeholder="ว่าง = เขียนมือ" />
            <div>
              <label className="label">วันที่</label>
              <ThaiDatePicker value={form.memo_date || null} onChange={(iso) => set("memo_date", iso ?? "")} />
            </div>
            <Text label="ปีงบประมาณ พ.ศ." value={form.fiscal_year} onChange={(v) => set("fiscal_year", v)} />
          </Group>

          <Group title="คำสั่งแต่งตั้งคณะกรรมการตรวจสอบพัสดุ">
            <Text label="ที่ (เลขที่คำสั่ง)" value={form.order_no} onChange={(v) => set("order_no", v)} />
            <div>
              <label className="label">ลงวันที่</label>
              <ThaiDatePicker value={form.order_date || null} onChange={(iso) => set("order_date", iso ?? "")} />
            </div>
          </Group>

          <Group title="การตรวจนับ">
            <div>
              <label className="label">เริ่มตรวจนับวันที่</label>
              <ThaiDatePicker value={form.start_date || null} onChange={(iso) => set("start_date", iso ?? "")} />
            </div>
            <div>
              <label className="label">ตรวจเสร็จเรียบร้อยวันที่</label>
              <ThaiDatePicker value={form.finish_date || null} onChange={(iso) => set("finish_date", iso ?? "")} />
            </div>
            <div>
              <label className="label">ยอดคงเหลือ ณ วันที่ (บันทึกนำเสนอ)</label>
              <ThaiDatePicker value={form.balance_date || null} onChange={(iso) => set("balance_date", iso ?? "")} />
            </div>
          </Group>

          <Group title="ข้อ ๒ ครุภัณฑ์ที่ควบคุมในระบบ GFMIS (ทะเบียนทรัพย์สิน)" hint="ระบบยังไม่แยกครุภัณฑ์ในระบบ GFMIS กับนอกระบบ — ใส่ผลตรวจนับทั้งหมดไว้ที่ข้อนี้ แก้ไขตามจริงได้ (ชำรุด = สภาพต่างจากบัญชีหรือตรวจไม่พบ)">
            <NumberField label="รวมทั้งสิ้น (รายการ)" value={form.g_total} onChange={(v) => set("g_total", v)} />
            <NumberField label="ถูกต้อง ครบถ้วน ใช้งานได้ปกติ" value={form.g_ok} onChange={(v) => set("g_ok", v)} />
            <NumberField label="ชำรุด เสื่อมคุณภาพ สูญไป ไม่จำเป็นต้องใช้" value={form.g_bad} onChange={(v) => set("g_bad", v)} />
            {gSum !== (Number(form.g_total) || 0) && <p className="text-xs text-amber-700 sm:col-span-3">ถูกต้อง + ชำรุด ({gSum}) ไม่เท่ากับรวมทั้งสิ้น ({Number(form.g_total) || 0}) — อาจมีรายการที่ยังไม่ได้ตรวจนับ</p>}
          </Group>

          <Group title="ข้อ ๓ ครุภัณฑ์ที่ควบคุมนอกระบบ GFMIS (ทะเบียนคุมเดิม)">
            <NumberField label="รวมทั้งสิ้น (รายการ)" value={form.n_total} onChange={(v) => set("n_total", v)} />
            <NumberField label="ถูกต้อง ครบถ้วน ใช้งานได้ปกติ" value={form.n_ok} onChange={(v) => set("n_ok", v)} />
            <NumberField label="ชำรุด เสื่อมคุณภาพ สูญไป ไม่จำเป็นต้องใช้" value={form.n_bad} onChange={(v) => set("n_bad", v)} />
            {nSum !== (Number(form.n_total) || 0) && <p className="text-xs text-amber-700 sm:col-span-3">ถูกต้อง + ชำรุด ({nSum}) ไม่เท่ากับรวมทั้งสิ้น ({Number(form.n_total) || 0})</p>}
          </Group>

          <Group title="คณะกรรมการตรวจสอบพัสดุ (ลงชื่อท้ายรายงาน)" hint="ดึงจากคณะผู้ตรวจสอบของรอบนี้ — คนแรกเป็นประธานกรรมการ">
            <NameList label="รายชื่อ" names={form.committee} onChange={(v) => set("committee", v)} min={3} />
          </Group>

          <Group title="บันทึกนำเสนอ (แผ่นที่ ๓)">
            <Text label="สำนักงานเขตพื้นที่การศึกษา" value={form.education_area} onChange={(v) => set("education_area", v)} className="sm:col-span-2" />
            <Text label="จังหวัด (สำนักงานตรวจเงินแผ่นดินจังหวัด)" value={form.province} onChange={(v) => set("province", v)} />
            <div className="sm:col-span-3">
              <label className="label">คณะกรรมการสอบหาข้อเท็จจริง (ข้อ ๒๑๔) — ว่าง = เส้นจุดไข่ปลา</label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <input
                    key={i}
                    value={form.factfinding[i] ?? ""}
                    onChange={(e) => set("factfinding", [0, 1, 2].map((k) => (k === i ? e.target.value : form.factfinding[k] ?? "")))}
                    placeholder={i === 0 ? "ประธานกรรมการ" : "กรรมการ"}
                    className="input w-full"
                  />
                ))}
              </div>
            </div>
            <Text label="เจ้าหน้าที่" value={form.officer_name} onChange={(v) => set("officer_name", v)} />
            <Text label="หัวหน้าเจ้าหน้าที่" value={form.head_name} onChange={(v) => set("head_name", v)} />
            <Text label="ผู้อำนวยการ (ช่องคำสั่ง)" value={form.director_name} onChange={(v) => set("director_name", v)} />
          </Group>

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={reset} className="btn-secondary">
              คืนค่าที่ระบบเติม
            </button>
            <button type="button" onClick={print} className="btn-primary">
              <PrinterIcon className="h-4 w-4" />
              พิมพ์เอกสาร (PDF)
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
