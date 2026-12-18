import type { SupabaseClient } from "@supabase/supabase-js";
import { renderToBuffer } from "@react-pdf/renderer";
import type { Database } from "@/lib/supabase/database.types";
import type { AuditMemoForm } from "@/lib/asset-audit-memo";
import { AssetAuditMemoDocument } from "./asset-audit-memo-document";

const SIGNER_KEYS = ["approval_signer_director", "doc_signer_procurement_officer", "doc_signer_procurement_head"];

/** สภาพครุภัณฑ์ (ชื่อสภาพเป็นข้อมูลตั้งต้นที่โรงเรียนกำหนดเอง) → หมวดของผลตรวจในบันทึก: ชำรุด / เสื่อมสภาพ / ไม่จำเป็นต้องใช้ / อื่นๆ = ปกติ */
function conditionBucket(name: string | undefined): "broken" | "worn" | "unneeded" | "ok" {
  const n = name ?? "";
  if (/ไม่จำเป็น|ไม่ใช้|เลิกใช้|ไม่ต้องใช้/.test(n)) return "unneeded";
  if (/ชำรุด|เสีย|พัง/.test(n)) return "broken";
  if (/เสื่อม/.test(n)) return "worn";
  return "ok";
}

const todayBkk = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });

/**
 * ค่าที่ระบบเติมในบันทึกข้อความรายงานผลการตรวจสอบพัสดุประจำปี — จากรอบตรวจสอบ (ปีงบประมาณ คำสั่งแต่งตั้ง วันเริ่ม คณะกรรมการ ผลตรวจนับ)
 * และข้อมูลโรงเรียน/ผู้ลงนามในหน้าตั้งค่า ผู้ใช้แก้ไขทับได้ก่อนพิมพ์ (ดู mergeAuditMemoForm)
 * ผลตรวจครุภัณฑ์แยกหมวดตามสภาพจริงที่ตรวจพบ (ชื่อสภาพเป็นข้อมูลตั้งต้นของโรงเรียน จับคู่ด้วยคำ ชำรุด/เสื่อม/ไม่จำเป็น — ชื่ออื่น = ใช้งานได้ปกติ) แก้ไขได้ที่ฟอร์ม
 */
export async function buildAssetAuditMemoDefaults(supabase: SupabaseClient<Database>, roundId: string): Promise<AuditMemoForm | null> {
  const [{ data: round }, { data: inspectors }, { data: auditItems }, { data: school }, { data: signers }, { data: conditions }] = await Promise.all([
    supabase.from("asset_audit_rounds").select("*").eq("id", roundId).maybeSingle(),
    supabase.from("asset_audit_inspectors").select("full_name_snapshot").eq("audit_round_id", roundId).order("sort_order"),
    supabase.from("asset_audit_items").select("book_condition_id, found, actual_condition_id, inspected_at").eq("audit_round_id", roundId),
    supabase.from("proc_school_settings").select("school_name, school_address, education_area").eq("id", true).maybeSingle(),
    supabase.from("proc_app_settings").select("key, value").in("key", SIGNER_KEYS),
    supabase.from("asset_conditions").select("id, name"),
  ]);
  if (!round) return null;
  const s = new Map((signers ?? []).map((r) => [r.key, r.value]));

  const conditionName = new Map((conditions ?? []).map((c) => [c.id, c.name]));
  const count = { ok: 0, broken: 0, worn: 0, unneeded: 0, missing: 0 };
  for (const r of auditItems ?? []) {
    if (r.found === null) continue; // ยังไม่ได้ตรวจนับ — ไม่นับในหมวดใด (ผลรวมจึงอาจมากกว่าผลรวมหมวด ฟอร์มแจ้งเตือน)
    if (r.found === false) count.missing++;
    else count[conditionBucket(conditionName.get(r.actual_condition_id ?? ""))]++;
  }
  const total = (auditItems ?? []).length;
  const address = school?.school_address ?? "";
  const province = address.match(/จังหวัด\s*(\S+)/)?.[1] ?? "";

  return {
    school_name: school?.school_name ?? "โรงเรียนตาเบาวิทยา",
    education_area: school?.education_area ?? "",
    province,
    doc_no: "",
    memo_date: todayBkk(),
    fiscal_year: String(round.fiscal_year),
    order_no: round.appointment_doc_ref ?? "",
    order_date: round.appointment_date ?? "",
    balance_date: `${round.fiscal_year - 543}-09-30`,
    total: String(total),
    c_ok: String(count.ok),
    c_broken: String(count.broken),
    c_worn: String(count.worn),
    c_unneeded: String(count.unneeded),
    c_unneeded_reason: "",
    c_missing: String(count.missing),
    assign_unit: "กลุ่มบริหารงบประมาณ งานพัสดุ",
    include_cover: "1",
    committee: (inspectors ?? []).map((i) => i.full_name_snapshot),
    factfinding: ["", "", ""],
    officer_name: s.get("doc_signer_procurement_officer") ?? "",
    head_name: s.get("doc_signer_procurement_head") ?? "",
    director_name: s.get("approval_signer_director") ?? "",
  };
}

export function renderAssetAuditMemoPdfBuffer(form: AuditMemoForm) {
  return renderToBuffer(<AssetAuditMemoDocument form={form} />);
}
