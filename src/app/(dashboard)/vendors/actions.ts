"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function createVendor(formData: FormData): Promise<{ error?: string; id?: string }> {
  const supabase = await createClient();

  const { data: created, error } = await supabase.from("proc_vendors").insert({
    name: String(formData.get("name") ?? ""),
    tax_id: String(formData.get("tax_id") ?? "") || null,
    house_no: String(formData.get("house_no") ?? "") || null,
    moo: String(formData.get("moo") ?? "") || null,
    tambon: String(formData.get("tambon") ?? "") || null,
    amphoe: String(formData.get("amphoe") ?? "") || null,
    province: String(formData.get("province") ?? "") || null,
    zipcode: String(formData.get("zipcode") ?? "") || null,
    phone: String(formData.get("phone") ?? "") || null,
    vat_registered: parseVat(formData.get("vat_registered")),
    vendor_kind: parseKind(formData.get("vendor_kind")),
  }).select("id").single();

  // RLS blocks this for non-staff roles (teacher/director) — expected, not a bug
  // คืน { error } แทน throw — production ของ Next ซ่อนข้อความ error ที่ throw (ขึ้น React error #441)
  if (error) return { error: error.message.includes("row-level") ? "ไม่มีสิทธิ์เพิ่มร้านค้า" : error.message };
  revalidatePath("/vendors");
  return { id: created?.id };
}

/** แก้ไขข้อมูลร้านค้า/ผู้รับจ้างทั้งรายการ (ชื่อ เลขผู้เสียภาษี ที่อยู่ โทรศัพท์ ประเภทผู้รับเงิน สถานะ VAT) — สิทธิ์จริงบังคับที่ RLS */
export async function updateVendor(id: string, formData: FormData): Promise<{ error?: string }> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "กรุณากรอกชื่อผู้ขาย/ร้านค้า" };
  const text = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proc_vendors")
    .update({
      name,
      tax_id: text("tax_id"),
      house_no: text("house_no"),
      moo: text("moo"),
      tambon: text("tambon"),
      amphoe: text("amphoe"),
      province: text("province"),
      zipcode: text("zipcode"),
      phone: text("phone"),
      vat_registered: parseVat(formData.get("vat_registered")),
      vendor_kind: parseKind(formData.get("vendor_kind")),
    })
    .eq("id", id)
    .select("id");
  if (error) return { error: error.message.includes("row-level") ? "ไม่มีสิทธิ์แก้ไขร้านค้า" : error.message };
  if (!data?.length) return { error: "บันทึกไม่สำเร็จ (ไม่มีสิทธิ์แก้ไข หรือไม่พบร้านค้า)" };
  revalidatePath("/vendors");
  revalidatePath("/supplies/procurement-register");
  return {};
}

/** ประเภทผู้รับเงิน (ใช้คำนวณภาษีหัก ณ ที่จ่าย): บุคคลธรรมดา / นิติบุคคล / ไม่ระบุ */
function parseKind(v: FormDataEntryValue | null): "person" | "company" | null {
  return v === "person" ? "person" : v === "company" ? "company" : null;
}

function parseVat(v: FormDataEntryValue | null): boolean | null {
  return v === "yes" ? true : v === "no" ? false : null;
}

/** สถานะจดทะเบียนภาษีมูลค่าเพิ่มของร้าน — ใช้ตั้งค่าภาษีเริ่มต้นในฟอร์มซื้อ/จ้าง */
export async function setVendorVat(id: string, value: "yes" | "no" | ""): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("proc_vendors").update({ vat_registered: parseVat(value) }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/vendors");
  return {};
}

/** ประเภทผู้รับเงินของร้าน — ใช้กำหนดเกณฑ์ภาษีหัก ณ ที่จ่ายในทะเบียนคุมการจัดซื้อจัดจ้าง */
export async function setVendorKind(id: string, value: "person" | "company" | ""): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("proc_vendors").update({ vendor_kind: parseKind(value) }).eq("id", id).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "บันทึกไม่สำเร็จ (ไม่มีสิทธิ์แก้ไข หรือไม่พบร้านค้า)" };
  revalidatePath("/vendors");
  revalidatePath("/supplies/procurement-register");
  return {};
}

export async function deleteVendor(id: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("proc_vendors").delete().eq("id", id).select("id");
  // 23503 = ร้านนี้ถูกอ้างถึงในเอกสารจัดซื้อ/สัญญา ลบไม่ได้
  if (error) return { error: error.code === "23503" ? "ลบไม่ได้ เพราะร้านนี้ถูกใช้ในเอกสารจัดซื้อ/จัดจ้างหรือสัญญาแล้ว" : error.message };
  if (!data?.length) return { error: "ลบไม่สำเร็จ (ไม่มีสิทธิ์ลบ หรือไม่พบร้านค้า)" };
  revalidatePath("/vendors");
  return {};
}
