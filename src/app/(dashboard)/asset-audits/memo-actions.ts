"use server";

import { createClient } from "@/lib/supabase/server";
import { buildAssetAuditMemoDefaults } from "@/lib/pdf/build-asset-audit-memo-pdf";
import type { AuditMemoForm } from "@/lib/asset-audit-memo";

/** ค่าที่ระบบเติมในบันทึกข้อความรายงานผลการตรวจสอบพัสดุประจำปี (ใช้เป็นค่าตั้งต้นของฟอร์มแก้ไข) — คืน { error } แทน throw */
export async function getAuditMemoDefaults(roundId: string): Promise<{ form?: AuditMemoForm; error?: string }> {
  try {
    const supabase = await createClient();
    const form = await buildAssetAuditMemoDefaults(supabase, roundId);
    return form ? { form } : { error: "ไม่พบรอบตรวจสอบนี้" };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ" };
  }
}
