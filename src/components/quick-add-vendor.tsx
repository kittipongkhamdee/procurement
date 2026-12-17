"use client";

// เพิ่มร้านค้า/ผู้รับจ้างใหม่จากหน้าฟอร์ม (เช่น รายงานขอซื้อ/ขอจ้าง) โดยไม่ต้องออกไปหน้า "ข้อมูลผู้ขาย/ผู้รับจ้าง"
// — ช่องเลือกร้านค้า (VendorField) มีปุ่ม "+ เพิ่มร้านค้าใหม่" เปิดแผงกรอกข้อมูลย่อ บันทึกแล้วเลือกร้านนั้นให้ทันที
// แผงนี้อยู่ "ในฟอร์มหลัก" จึงไม่ใช้ <form> ซ้อน: ช่องกรอกควบคุมด้วย state, กด Enter ในช่องไม่ให้ส่งฟอร์มหลัก

import { useRef, useState } from "react";
import { SearchableSelect, type SearchableOption } from "@/components/searchable-select";
import { ThaiAddressInput } from "@/components/thai-address-input";
import { createVendor } from "@/app/(dashboard)/vendors/actions";
import { errorMessage, toastError, toastSuccess } from "@/lib/swal";

export type CreatedVendor = { id: string; name: string; vat_registered: boolean | null };

const ADDRESS_NAMES = { tambon: "nv_tambon", amphoe: "nv_amphoe", province: "nv_province", zipcode: "nv_zipcode" };
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export function QuickAddVendor({
  initialName = "",
  existingNames,
  onCreated,
  onCancel,
}: {
  initialName?: string;
  /** ชื่อร้านที่มีอยู่แล้ว — กันเพิ่มซ้ำ */
  existingNames: string[];
  onCreated: (v: CreatedVendor) => void | Promise<void>;
  onCancel: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(initialName);
  const [taxId, setTaxId] = useState("");
  const [phone, setPhone] = useState("");
  const [houseNo, setHouseNo] = useState("");
  const [moo, setMoo] = useState("");
  const [kind, setKind] = useState("");
  const [vat, setVat] = useState("");
  const [saving, setSaving] = useState(false);

  const read = (field: string) => boxRef.current?.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.value ?? "";

  async function save() {
    const clean = name.trim();
    if (!clean) {
      await toastError("กรุณากรอกชื่อผู้ขาย/ร้านค้า");
      return;
    }
    if (existingNames.some((n) => norm(n) === norm(clean))) {
      await toastError("มีร้านค้าชื่อนี้อยู่ในรายชื่อแล้ว — เลือกจากรายการได้เลย");
      return;
    }
    const fd = new FormData();
    fd.set("name", clean);
    fd.set("tax_id", taxId);
    fd.set("phone", phone);
    fd.set("house_no", houseNo);
    fd.set("moo", moo);
    fd.set("tambon", read(ADDRESS_NAMES.tambon));
    fd.set("amphoe", read(ADDRESS_NAMES.amphoe));
    fd.set("province", read(ADDRESS_NAMES.province));
    fd.set("zipcode", read(ADDRESS_NAMES.zipcode));
    fd.set("vendor_kind", kind);
    fd.set("vat_registered", vat);
    setSaving(true);
    try {
      const res = await createVendor(fd);
      if (res.error || !res.id) {
        await toastError(res.error ?? "บันทึกร้านค้าไม่สำเร็จ");
        return;
      }
      await toastSuccess("เพิ่มร้านค้าแล้ว");
      await onCreated({ id: res.id, name: clean, vat_registered: vat === "yes" ? true : vat === "no" ? false : null });
    } catch (err) {
      await toastError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      ref={boxRef}
      className="mt-2 rounded-lg border border-navy-800/30 bg-slate-50 p-3"
      // อยู่ในฟอร์มหลัก: กด Enter ในช่องกรอกต้องไม่ส่งฟอร์มหลัก (ช่องที่อยู่ใช้ Enter เลือกรายการเอง จึงรับที่ชั้นนี้หลังจากช่องจัดการแล้ว)
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault();
      }}
    >
      <p className="mb-2 text-sm font-semibold text-navy-800">เพิ่มร้านค้า/ผู้ขายใหม่</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <label className="label">ชื่อผู้ขาย/ร้านค้า *</label>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus className="input w-full" />
        </div>
        <div>
          <label className="label">เลขประจำตัวผู้เสียภาษี</label>
          <input value={taxId} onChange={(e) => setTaxId(e.target.value)} className="input w-full" />
        </div>
        <div>
          <label className="label">โทรศัพท์</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} className="input w-full" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">เลขที่</label>
            <input value={houseNo} onChange={(e) => setHouseNo(e.target.value)} className="input w-full" />
          </div>
          <div>
            <label className="label">หมู่ที่</label>
            <input value={moo} onChange={(e) => setMoo(e.target.value)} className="input w-full" />
          </div>
        </div>
        <div className="sm:col-span-3">
          <p className="mb-1 text-xs text-slate-500">พิมพ์ตำบล อำเภอ จังหวัด หรือรหัสไปรษณีย์ แล้วเลือกจากรายการ ช่องที่เหลือจะเติมให้อัตโนมัติ</p>
          <ThaiAddressInput names={ADDRESS_NAMES} />
        </div>
        <div>
          <label className="label">ประเภทผู้รับเงิน</label>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="input w-full">
            <option value="">ไม่ระบุ</option>
            <option value="person">บุคคลธรรมดา</option>
            <option value="company">นิติบุคคล</option>
          </select>
        </div>
        <div>
          <label className="label">ภาษีมูลค่าเพิ่ม</label>
          <select value={vat} onChange={(e) => setVat(e.target.value)} className="input w-full">
            <option value="">ไม่ระบุ</option>
            <option value="yes">จดทะเบียนภาษีมูลค่าเพิ่ม</option>
            <option value="no">ไม่จดทะเบียนภาษีมูลค่าเพิ่ม</option>
          </select>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={saving} className="btn-primary btn-sm">
          {saving ? "กำลังบันทึก..." : "บันทึกและเลือกร้านนี้"}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="btn-secondary btn-sm">
          ยกเลิก
        </button>
      </div>
    </div>
  );
}

/** ช่องเลือกร้านค้า (พิมพ์ค้นหาได้) + เพิ่มร้านค้าใหม่จากในฟอร์มได้เลย: ไม่พบร้านที่ต้องการ กด "+ เพิ่มร้านค้าใหม่" (ในรายการหรือใต้ช่อง) */
export function VendorField({
  options,
  value,
  onChange,
  name,
  placeholder,
  searchPlaceholder,
  addLabel = "เพิ่มร้านค้าใหม่",
  onVendorCreated,
}: {
  options: SearchableOption[];
  value: string;
  /** created = มีค่าเมื่อเพิ่งสร้างร้านจากแผงนี้ (ให้ผู้เรียกใช้ค่า VAT ของร้านใหม่ได้ก่อนรายชื่อร้านจะโหลดใหม่) */
  onChange: (id: string, created?: CreatedVendor) => void;
  name?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  addLabel?: string;
  /** รีโหลดรายชื่อร้านค้าของฟอร์ม — เรียกหลังสร้างร้านใหม่ก่อนเลือกร้านนั้น */
  onVendorCreated: () => Promise<void> | void;
}) {
  const [adding, setAdding] = useState(false);
  const [seed, setSeed] = useState("");
  return (
    <div>
      <SearchableSelect
        name={name}
        value={value}
        onChange={(id) => onChange(id)}
        options={options}
        placeholder={placeholder}
        searchPlaceholder={searchPlaceholder}
        addNew={{
          label: addLabel,
          onClick: (q) => {
            setSeed(q);
            setAdding(true);
          },
        }}
      />
      {adding ? (
        <QuickAddVendor
          key={seed}
          initialName={seed}
          existingNames={options.map((o) => o.label)}
          onCancel={() => setAdding(false)}
          onCreated={async (v) => {
            await onVendorCreated();
            onChange(v.id, v);
            setAdding(false);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setSeed("");
            setAdding(true);
          }}
          className="btn-secondary btn-sm mt-2"
        >
          + {addLabel}
        </button>
      )}
    </div>
  );
}
