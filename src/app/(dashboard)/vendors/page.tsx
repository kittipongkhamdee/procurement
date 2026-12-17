"use client";

// Client Component — ดึงรายการผู้ขาย/ผู้รับจ้างผ่าน browser Supabase client แทนการรอ
// Server Component fetch ก่อนส่ง HTML กลับมา (RLS proc_vendors_select เป็น public สำหรับผู้ที่
// ล็อกอิน) ส่วนการเพิ่ม/แก้ไข/ลบเป็น server action (createVendor/updateVendor/deleteVendor) บังคับสิทธิ์ผ่าน
// RLS ที่ฐานข้อมูลเหมือนเดิมทุกประการ

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete, errorMessage, toastError, toastSuccess } from "@/lib/swal";
import { PageLoadingSkeleton } from "@/components/loading-skeleton";
import { ThaiAddressInput } from "@/components/thai-address-input";
import { Modal, type ModalHandle } from "@/components/modal";
import type { Tables } from "@/lib/supabase/database.types";
import { createVendor, deleteVendor, setVendorKind, setVendorVat, updateVendor } from "./actions";

type Vendor = Tables<"proc_vendors">;

/** เปลี่ยนเมื่อข้อมูลร้านถูกแก้ — ใช้เป็น key ให้ช่องที่ไม่ควบคุม (ป็อปอัปแก้ไข/ตัวเลือกในตาราง) สร้างใหม่ตามค่าล่าสุด */
const vendorSig = (v: Vendor) => [v.id, v.name, v.tax_id, v.phone, v.house_no, v.moo, v.tambon, v.amphoe, v.province, v.zipcode, v.vendor_kind, v.vat_registered].join("|");

const addressText = (v: Vendor) => [v.house_no, v.moo && `หมู่ ${v.moo}`, v.tambon, v.amphoe, v.province, v.zipcode].filter(Boolean).join(" ");

/** ค้นหา: ตัดช่องว่างซ้ำ/ตัวพิมพ์ ไม่สนใจ — ตรงกับชื่อ เลขผู้เสียภาษี โทรศัพท์ หรือที่อยู่ ทุกคำที่พิมพ์ต้องพบ (คั่นด้วยเว้นวรรค) */
const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
function matchesVendor(v: Vendor, q: string) {
  const hay = norm([v.name, v.tax_id, v.phone, addressText(v)].join(" "));
  return norm(q)
    .split(" ")
    .every((w) => hay.includes(w));
}

/** ป็อปอัปแก้ไขร้านค้า/ผู้รับจ้าง — ฟอร์มเดียวกับตอนเพิ่ม เติมค่าเดิมให้ */
function EditVendorModal({ v, onSaved }: { v: Vendor; onSaved: () => void }) {
  const ref = useRef<ModalHandle>(null);
  const [saving, setSaving] = useState(false);
  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setSaving(true);
    try {
      const res = await updateVendor(v.id, formData);
      if (res.error) {
        await toastError(res.error);
        return;
      }
      ref.current?.close();
      await toastSuccess("แก้ไขข้อมูลเรียบร้อยแล้ว");
      onSaved();
    } catch (err) {
      await toastError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal ref={ref} title={`แก้ไขข้อมูล ${v.name}`} wide lazy trigger={<span className="btn-secondary btn-sm">แก้ไข</span>}>
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <label className="label">ชื่อผู้ขาย/ร้านค้า</label>
          <input name="name" defaultValue={v.name} required className="input w-full" />
        </div>
        <div>
          <label className="label">เลขประจำตัวผู้เสียภาษี</label>
          <input name="tax_id" defaultValue={v.tax_id ?? ""} className="input w-full" />
        </div>
        <div>
          <label className="label">โทรศัพท์</label>
          <input name="phone" defaultValue={v.phone ?? ""} className="input w-full" />
        </div>
        <div />
        <div>
          <label className="label">เลขที่</label>
          <input name="house_no" defaultValue={v.house_no ?? ""} className="input w-full" />
        </div>
        <div>
          <label className="label">หมู่ที่</label>
          <input name="moo" defaultValue={v.moo ?? ""} className="input w-full" />
        </div>
        <div />
        <div className="sm:col-span-3">
          <p className="mb-1 text-xs text-slate-500">พิมพ์ตำบล อำเภอ จังหวัด หรือรหัสไปรษณีย์ แล้วเลือกจากรายการ ช่องที่เหลือจะเติมให้อัตโนมัติ</p>
          <ThaiAddressInput defaultValue={{ tambon: v.tambon, amphoe: v.amphoe, province: v.province, zipcode: v.zipcode }} />
        </div>
        <div>
          <label className="label">ประเภทผู้รับเงิน</label>
          <select name="vendor_kind" defaultValue={v.vendor_kind === "person" || v.vendor_kind === "company" ? v.vendor_kind : ""} className="input w-full">
            <option value="">ไม่ระบุ</option>
            <option value="person">บุคคลธรรมดา</option>
            <option value="company">นิติบุคคล</option>
          </select>
        </div>
        <div>
          <label className="label">ภาษีมูลค่าเพิ่ม</label>
          <select name="vat_registered" defaultValue={v.vat_registered === true ? "yes" : v.vat_registered === false ? "no" : ""} className="input w-full">
            <option value="">ไม่ระบุ</option>
            <option value="yes">จดทะเบียนภาษีมูลค่าเพิ่ม</option>
            <option value="no">ไม่จดทะเบียนภาษีมูลค่าเพิ่ม</option>
          </select>
        </div>
        <div />
        <div className="flex justify-end gap-2 sm:col-span-3">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function VendorsPage() {
  const [vendors, setVendors] = useState<Vendor[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("proc_vendors")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) setError(error.message);
    setVendors(data ?? []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  const [addressKey, setAddressKey] = useState(0);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => (vendors ?? []).filter((v) => !query.trim() || matchesVendor(v, query)), [vendors, query]);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    try {
      const res = await createVendor(formData);
      if (res.error) {
        await toastError(res.error);
        return;
      }
      await toastSuccess("บันทึกข้อมูลเรียบร้อยแล้ว");
      form.reset();
      setAddressKey((k) => k + 1); // ช่องที่อยู่เก็บค่าใน state ของตัวเอง form.reset() ล้างไม่ถึง — remount ใหม่
      reload();
    } catch (err) {
      await toastError(errorMessage(err));
    }
  }

  async function handleDelete(id: string) {
    if (!(await confirmDelete({ title: "ลบร้านค้านี้?" }))) return;
    try {
      const res = await deleteVendor(id);
      if (res.error) await toastError(res.error);
      else {
        await toastSuccess("ลบร้านค้าแล้ว");
        reload();
      }
    } catch (err) {
      await toastError(errorMessage(err));
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">ข้อมูลผู้ขาย/ผู้รับจ้าง</h1>
          <p className="page-subtitle">รายชื่อผู้ขายและผู้รับจ้างในระบบ</p>
        </div>
      </div>

      <div className="card mb-6">
        <h2 className="card-title">เพิ่มข้อมูลร้านค้า</h2>
        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input name="name" placeholder="ชื่อผู้ขาย/ร้านค้า" required className="input" />
          <input name="tax_id" placeholder="เลขประจำตัวผู้เสียภาษี" className="input" />
          <input name="phone" placeholder="โทรศัพท์" className="input" />
          <input name="house_no" placeholder="เลขที่" className="input" />
          <input name="moo" placeholder="หมู่ที่" className="input" />
          <select name="vendor_kind" defaultValue="" className="input" aria-label="ประเภทผู้รับเงิน">
            <option value="">ประเภทผู้รับเงิน: ไม่ระบุ</option>
            <option value="person">บุคคลธรรมดา</option>
            <option value="company">นิติบุคคล</option>
          </select>
          <select name="vat_registered" defaultValue="" className="input">
            <option value="">ภาษีมูลค่าเพิ่ม: ไม่ระบุ</option>
            <option value="yes">จดทะเบียนภาษีมูลค่าเพิ่ม</option>
            <option value="no">ไม่จดทะเบียนภาษีมูลค่าเพิ่ม</option>
          </select>
          <div className="sm:col-span-3">
            <p className="mb-1 text-xs text-slate-500">พิมพ์ตำบล อำเภอ จังหวัด หรือรหัสไปรษณีย์ แล้วเลือกจากรายการ ช่องที่เหลือจะเติมให้อัตโนมัติ</p>
            <ThaiAddressInput key={addressKey} />
          </div>
          <button type="submit" className="btn-primary sm:col-span-3">
            บันทึกข้อมูล
          </button>
        </form>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหาชื่อ เลขประจำตัวผู้เสียภาษี โทรศัพท์ หรือที่อยู่..."
          aria-label="ค้นหาผู้ขาย/ผู้รับจ้าง"
          className="input w-full sm:max-w-md"
        />
        {vendors !== null && (
          <span className="text-sm text-slate-500">
            {query.trim() ? `พบ ${shown.length} จาก ${vendors.length} ราย` : `ทั้งหมด ${vendors.length} ราย`}
          </span>
        )}
      </div>

      {vendors === null ? (
        <PageLoadingSkeleton />
      ) : (
        <div className="table-shell">
          {error && <p className="p-4 text-sm text-red-600">โหลดข้อมูลไม่สำเร็จ: {error}</p>}
          <table className="table-base">
            <thead>
              <tr>
                <th className="w-12 text-center">ที่</th>
                <th>ชื่อผู้ขาย/ร้านค้า</th>
                <th>เลขประจำตัวผู้เสียภาษี</th>
                <th>ประเภทผู้รับเงิน</th>
                <th>ภาษีมูลค่าเพิ่ม</th>
                <th>ที่อยู่</th>
                <th>โทรศัพท์</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((v, i) => (
                <tr key={vendorSig(v)}>
                  <td className="text-center text-slate-400">{i + 1}</td>
                  <td className="font-medium text-slate-900">{v.name}</td>
                  <td>{v.tax_id ?? "-"}</td>
                  <td>
                    <select
                      defaultValue={v.vendor_kind === "person" || v.vendor_kind === "company" ? v.vendor_kind : ""}
                      onChange={async (e) => {
                        const res = await setVendorKind(v.id, e.target.value as "person" | "company" | "");
                        await (res.error ? toastError(res.error) : toastSuccess("บันทึกประเภทผู้รับเงินแล้ว"));
                      }}
                      className="input py-1 text-sm"
                      aria-label="ประเภทผู้รับเงิน"
                    >
                      <option value="">ไม่ระบุ</option>
                      <option value="person">บุคคลธรรมดา</option>
                      <option value="company">นิติบุคคล</option>
                    </select>
                  </td>
                  <td>
                    <select
                      defaultValue={v.vat_registered === true ? "yes" : v.vat_registered === false ? "no" : ""}
                      onChange={async (e) => {
                        const res = await setVendorVat(v.id, e.target.value as "yes" | "no" | "");
                        await (res.error ? toastError(res.error) : toastSuccess("บันทึกสถานะภาษีแล้ว"));
                      }}
                      className="input py-1 text-sm"
                    >
                      <option value="">ไม่ระบุ</option>
                      <option value="yes">จด VAT</option>
                      <option value="no">ไม่จด VAT</option>
                    </select>
                  </td>
                  <td>{addressText(v)}</td>
                  <td>{v.phone ?? "-"}</td>
                  <td className="whitespace-nowrap text-right">
                    <span className="inline-flex gap-2">
                      <EditVendorModal v={v} onSaved={reload} />
                      <button type="button" onClick={() => handleDelete(v.id)} className="btn-danger btn-sm">
                        ลบ
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={8} className="table-empty">
                    {vendors.length === 0 ? "ยังไม่มีข้อมูล" : "ไม่พบรายการที่ค้นหา"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
