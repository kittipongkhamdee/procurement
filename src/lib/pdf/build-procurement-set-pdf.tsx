import { renderToBuffer } from "@react-pdf/renderer";
import type { createClient } from "@/lib/supabase/server";
import { ProcurementSetDocument, type ProcurementSetData } from "./procurement-set-document";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const SETTING_KEYS = ["approval_signer_finance", "approval_signer_director", "doc_signer_procurement_officer", "doc_signer_procurement_head", "school_phone"];

export async function buildProcurementSetData(supabase: Supabase, id: string): Promise<ProcurementSetData | null> {
  const { data: pr } = await supabase
    .from("proc_purchase_requests")
    .select(
      "doc_type, doc_no, record_date, delivery_date, order_date, delivered_date, inspected_date, report_date, work_days, admin_group, item_name, reason, amount, vat_type, discount, penalty_rate, order_signer, method, receipt_type, receipt_book, receipt_no, receipt_date, receipt_amount, funding, loan_contract_no, loan_date, spec_author, inspector_name, inspector_position, plan_projects(name), plan_activities(name), proc_vendors(name, house_no, moo, tambon, amphoe, province, phone, tax_id, vendor_kind)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!pr) return null;

  const [{ data: items }, { data: settings }, { data: school }, { data: requisition }, { data: extraVendors }, { data: moreReceipts }] = await Promise.all([
    supabase.from("proc_purchase_items").select("name, qty, unit, unit_price, total, item_class, vendor_seq").eq("purchase_request_id", id).order("seq"),
    supabase.from("proc_app_settings").select("key, value").in("key", SETTING_KEYS),
    supabase.from("proc_school_settings").select("school_name, school_address, education_area").eq("id", true).maybeSingle(),
    supabase.from("proc_stock_requisitions").select("doc_no").eq("source_type", "purchase").eq("source_id", id).order("created_at").limit(1).maybeSingle(),
    // ว 804 ซื้อหลายร้านค้า: ร้านที่ 2 เป็นต้นไป (ร้านที่ 1 = proc_vendors ของรายงานเอง)
    supabase
      .from("proc_purchase_vendors")
      .select("seq, receipt_type, receipt_book, receipt_no, receipt_date, receipt_amount, delivered_date, proc_vendors(name, house_no, moo, tambon, amphoe, province, phone, tax_id, vendor_kind)")
      .eq("purchase_request_id", id)
      .order("seq"),
    // ใบเสร็จเพิ่มเติม (ใบที่ 2 ขึ้นไป) ของแต่ละร้าน
    supabase.from("proc_purchase_receipts").select("vendor_seq, seq, receipt_type, receipt_book, receipt_no, receipt_date, amount").eq("purchase_request_id", id).order("vendor_seq").order("seq"),
  ]);
  const s = new Map((settings ?? []).map((r) => [r.key, r.value]));

  return {
    doc_type: pr.doc_type,
    doc_no: pr.doc_no,
    record_date: pr.record_date,
    delivery_date: pr.delivery_date,
    order_date: pr.order_date,
    delivered_date: pr.delivered_date,
    inspected_date: pr.inspected_date,
    report_date: pr.report_date,
    work_days: pr.work_days,
    admin_group: pr.admin_group,
    project_name: (pr.plan_projects as unknown as { name: string } | null)?.name ?? null,
    activity_name: (pr.plan_activities as unknown as { name: string } | null)?.name ?? null,
    item_name: pr.item_name ?? "",
    reason: pr.reason,
    amount: Number(pr.amount),
    vat_type: pr.vat_type === "none" || pr.vat_type === "exclude" ? pr.vat_type : "include",
    discount: Number(pr.discount ?? 0),
    penalty_rate: pr.penalty_rate != null ? Number(pr.penalty_rate) : null,
    order_signer: pr.order_signer === "director" ? "director" : "head",
    inspector_name: pr.inspector_name,
    inspector_position: pr.inspector_position,
    vendor: pr.proc_vendors as unknown as ProcurementSetData["vendor"],
    extra_vendors: (extraVendors ?? []).map((e) => ({
      seq: e.seq,
      vendor: e.proc_vendors as unknown as ProcurementSetData["vendor"],
      receipt_type: e.receipt_type,
      receipt_book: e.receipt_book,
      receipt_no: e.receipt_no,
      receipt_date: e.receipt_date,
      receipt_amount: e.receipt_amount != null ? Number(e.receipt_amount) : null,
      delivered_date: e.delivered_date,
    })),
    more_receipts: (moreReceipts ?? []).map((m) => ({ vendor_seq: m.vendor_seq, seq: m.seq, type: m.receipt_type, book: m.receipt_book, no: m.receipt_no, date: m.receipt_date, amount: m.amount != null ? Number(m.amount) : null })),
    items: (items ?? []).map((i) => ({ ...i, qty: i.qty != null ? Number(i.qty) : null, unit_price: i.unit_price != null ? Number(i.unit_price) : null, total: i.total != null ? Number(i.total) : null })),
    school_name: school?.school_name ?? "โรงเรียนตาเบาวิทยา",
    school_address: school?.school_address ?? null,
    school_phone: s.get("school_phone") ?? "044-069950",
    education_area: school?.education_area ?? null,
    procurement_officer: s.get("doc_signer_procurement_officer") ?? "นางสาวโสรดา  ศรีสุข",
    procurement_head: s.get("doc_signer_procurement_head") ?? "นายกิตติพงษ์   คำดี",
    finance_officer: s.get("approval_signer_finance") ?? null,
    director: s.get("approval_signer_director") ?? null,
    method: pr.method === "w804" ? "w804" : "specific",
    receipt_type: pr.receipt_type,
    receipt_book: pr.receipt_book,
    receipt_no: pr.receipt_no,
    receipt_date: pr.receipt_date,
    receipt_amount: pr.receipt_amount != null ? Number(pr.receipt_amount) : null,
    funding: pr.funding === "loan" ? "loan" : pr.funding === "advance" ? "advance" : null,
    loan_contract_no: pr.loan_contract_no,
    loan_date: pr.loan_date,
    spec_author: pr.spec_author,
    requisition_doc_no: requisition?.doc_no ?? null,
    requisition_exists: !!requisition,
  };
}

export function renderProcurementSetPdf(data: ProcurementSetData, sheets?: number[], receiptNet = false) {
  return renderToBuffer(<ProcurementSetDocument data={data} sheets={sheets} receiptNet={receiptNet} />);
}
