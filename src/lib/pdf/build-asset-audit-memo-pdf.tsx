import type { SupabaseClient } from "@supabase/supabase-js";
import { renderToBuffer } from "@react-pdf/renderer";
import type { Database } from "@/lib/supabase/database.types";
import type { AuditMemoForm } from "@/lib/asset-audit-memo";
import { AssetAuditMemoDocument } from "./asset-audit-memo-document";

const SIGNER_KEYS = ["approval_signer_director", "doc_signer_procurement_officer", "doc_signer_procurement_head"];

const todayBkk = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });

/**
 * ค่าที่ระบบเติมในบันทึกข้อความรายงานผลการตรวจสอบพัสดุประจำปี — จากรอบตรวจสอบ (ปีงบประมาณ คำสั่งแต่งตั้ง วันเริ่ม คณะกรรมการ ผลตรวจนับ)
 * และข้อมูลโรงเรียน/ผู้ลงนามในหน้าตั้งค่า ผู้ใช้แก้ไขทับได้ก่อนพิมพ์ (ดู mergeAuditMemoForm)
 * ครุภัณฑ์ GFMIS/นอกระบบ: ระบบยังไม่แยก — ใส่ผลตรวจนับทั้งหมดไว้ในข้อ ๒ (ในระบบ GFMIS) และข้อ ๓ เป็น 0 ให้แก้ไขเอง
 */
export async function buildAssetAuditMemoDefaults(supabase: SupabaseClient<Database>, roundId: string): Promise<AuditMemoForm | null> {
  const [{ data: round }, { data: inspectors }, { data: auditItems }, { data: school }, { data: signers }] = await Promise.all([
    supabase.from("asset_audit_rounds").select("*").eq("id", roundId).maybeSingle(),
    supabase.from("asset_audit_inspectors").select("full_name_snapshot").eq("audit_round_id", roundId).order("sort_order"),
    supabase.from("asset_audit_items").select("book_condition_id, found, actual_condition_id, inspected_at").eq("audit_round_id", roundId),
    supabase.from("proc_school_settings").select("school_name, school_address, education_area").eq("id", true).maybeSingle(),
    supabase.from("proc_app_settings").select("key, value").in("key", SIGNER_KEYS),
  ]);
  if (!round) return null;
  const s = new Map((signers ?? []).map((r) => [r.key, r.value]));

  let match = 0;
  let bad = 0;
  let latest = "";
  for (const r of auditItems ?? []) {
    if (r.found === true && r.actual_condition_id === r.book_condition_id) match++;
    else if (r.found === false || (r.found === true && r.actual_condition_id !== r.book_condition_id)) bad++;
    if (r.inspected_at) {
      const day = new Date(r.inspected_at).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
      if (day > latest) latest = day;
    }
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
    start_date: round.start_date,
    finish_date: latest || round.due_date,
    balance_date: `${round.fiscal_year - 543}-09-30`,
    g_total: String(total),
    g_ok: String(match),
    g_bad: String(bad),
    n_total: "0",
    n_ok: "0",
    n_bad: "0",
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
