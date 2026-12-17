import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { contentDisposition } from "@/lib/http";
import { buildProcurementSetData, renderProcurementSetPdf } from "@/lib/pdf/build-procurement-set-pdf";
import { procurementSheets } from "@/lib/pdf/procurement-sheets";

// ชุดเอกสารงานซื้อ/งานจ้าง — ?sheets=1,3 พิมพ์เฉพาะแผ่นที่เลือก (ไม่ส่ง = ทั้งชุด)
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const data = await buildProcurementSetData(supabase, id);
  if (!data) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
  const sheets = (new URL(request.url).searchParams.get("sheets") ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
  // บันทึกขออนุมัติยังไม่อนุมัติ → พิมพ์ได้เฉพาะแผ่นที่ 1 (บันทึกขอซื้อ/ขอจ้าง) แผ่นถัดไปรอผู้อำนวยการอนุมัติก่อน
  const { data: req } = await supabase.from("proc_purchase_requests").select("approval_id").eq("id", id).maybeSingle();
  const { data: approval } = req?.approval_id
    ? await supabase.from("proc_approvals").select("status").eq("id", req.approval_id).maybeSingle()
    : { data: null };
  if (approval?.status !== "อนุมัติ" && !(sheets.length === 1 && sheets[0] === 1)) {
    return NextResponse.json({ error: "บันทึกขออนุมัติยังไม่อนุมัติ — พิมพ์ได้เฉพาะแผ่นที่ 1" }, { status: 403 });
  }
  // ใบเบิกพัสดุ (แผ่นสุดท้าย) พิมพ์ได้เมื่อออกใบเบิกที่เมนูบัญชีวัสดุแล้ว
  const materialSheet = procurementSheets(data.doc_type, data.method === "w804", data.items.length, data.items.some((i) => i.item_class === "material")).find((x) => x.key === "requisition");
  if (materialSheet && !data.requisition_exists && sheets.length === 1 && sheets[0] === materialSheet.no) {
    return NextResponse.json({ error: "ยังไม่ได้เบิกวัสดุ — ทำรายการที่เมนูบัญชีวัสดุก่อน แล้วจึงพิมพ์ใบเบิกพัสดุ" }, { status: 403 });
  }
  // ?receipt=net — ใบสำคัญรับเงินแบบหักภาษี ณ ที่จ่าย/ค่าปรับ (ยอดสุทธิ); ไม่ส่ง = ยอดเต็ม
  const receiptNet = new URL(request.url).searchParams.get("receipt") === "net";
  const buffer = await renderProcurementSetPdf(data, sheets, receiptNet);
  const name = `${data.doc_type}-${data.doc_no}${sheets.length === 1 ? `-แผ่น${sheets[0]}` : ""}${receiptNet ? "-หักภาษี" : ""}.pdf`;
  return new NextResponse(new Uint8Array(buffer), {
    headers: { "Cache-Control": "no-store", "Content-Type": "application/pdf", "Content-Disposition": contentDisposition("inline", name) },
  });
}
