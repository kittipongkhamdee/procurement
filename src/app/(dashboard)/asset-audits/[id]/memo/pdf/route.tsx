import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { contentDisposition } from "@/lib/http";
import { buildAssetAuditMemoDefaults, renderAssetAuditMemoPdfBuffer } from "@/lib/pdf/build-asset-audit-memo-pdf";
import { decodeAuditMemoOverrides, mergeAuditMemoForm } from "@/lib/asset-audit-memo";

// บันทึกข้อความรายงานผลการตรวจสอบพัสดุประจำปี — ค่าที่ระบบเติมเป็นค่าตั้งต้น ?f=<base64url ของ JSON> = ค่าที่ผู้ใช้แก้ไขทับ (เฉพาะคีย์ที่แก้)
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const defaults = await buildAssetAuditMemoDefaults(supabase, id);
  if (!defaults) return NextResponse.json({ error: "ไม่พบรอบตรวจสอบนี้" }, { status: 404 });
  const form = mergeAuditMemoForm(defaults, decodeAuditMemoOverrides(new URL(request.url).searchParams.get("f")));
  const buffer = await renderAssetAuditMemoPdfBuffer(form);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition("inline", `บันทึกข้อความรายงานผลการตรวจสอบพัสดุประจำปี ${form.fiscal_year}.pdf`),
      "Cache-Control": "no-store, must-revalidate",
    },
  });
}
