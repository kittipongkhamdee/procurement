"use server";

// งานซื้อ / งานจ้าง (/supplies/purchase, /supplies/hire) — ใช้ตาราง proc_purchase_requests ชุดเดียวกับ "รายการขอซื้อ-ขอจ้าง"
// คืน { error } แทนการ throw — production ของ Next ซ่อนข้อความ error ที่ throw จาก server action

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { checkApprovalBudget } from "@/lib/approval-budget";
import { parseItemClass } from "@/lib/item-class";
import { assignDocNumber, insertWithDocNumber, docNumberTaken, isAdminUser } from "@/lib/doc-number-server";
import { docNumberKind } from "@/lib/doc-numbers";
import { deleteFromStorage } from "@/lib/storage";
import { computeTotals, parseVatType } from "@/lib/vat";

type Result = { error?: string; id?: string; docNo?: string | null };
type ItemInput = { name: string; qty: string; unit: string; unitPrice: string; itemClass?: string; vendorSeq?: string };
type ExtraVendorInput = { vendorId: string; receiptType?: string; receiptBook?: string; receiptNo?: string; receiptDate?: string; amount?: string; deliveredDate?: string };
// ใบเสร็จเพิ่มเติม (ใบที่ 2 ขึ้นไป) ของร้านหนึ่ง — ร้านเดียวออกได้หลายใบ
type MoreReceiptInput = { vendorSeq: number; receiptType?: string; receiptBook?: string; receiptNo?: string; receiptDate?: string; amount?: string };

const NO_PERMISSION = "ไม่มีสิทธิ์ดำเนินการ หรือไม่พบข้อมูล";

function daysInclusive(from: string, to: string) {
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1);
}

function parse(formData: FormData) {
  const str = (k: string) => String(formData.get(k) ?? "").trim();
  const docType = str("doc_type") === "จ้าง" ? "จ้าง" : "ซื้อ";
  const recordDate = str("record_date");
  const deliveryDate = str("delivery_date");
  if (!recordDate) return { error: "กรุณาเลือกวันที่บันทึกข้อความ" };
  if (!deliveryDate) return { error: "กรุณาเลือกวันครบกำหนดส่งมอบ" };
  if (deliveryDate < recordDate) return { error: "วันครบกำหนดส่งมอบต้องไม่ก่อนวันที่บันทึกข้อความ" };
  if (!str("item_name")) return { error: `กรุณากรอกชื่อพัสดุ/งานที่จะ${docType}` };

  let items: ItemInput[] = [];
  try {
    items = (JSON.parse(str("items_json") || "[]") as ItemInput[]).filter((i) => i.name?.trim());
  } catch {
    return { error: "รายการไม่ถูกต้อง" };
  }
  if (items.length === 0) return { error: "กรุณากรอกรายการอย่างน้อย 1 รายการ" };
  // ว 804: ซื้อจากหลายร้านค้าในครั้งเดียว — ร้านที่ 1 = ช่องร้านค้าหลัก, ร้านที่ 2.. = รายการเพิ่มเติม (extra_vendors_json)
  let extras: ExtraVendorInput[] = [];
  try {
    extras = (JSON.parse(str("extra_vendors_json") || "[]") as ExtraVendorInput[]).filter((x) => x && typeof x === "object");
  } catch {
    return { error: "ข้อมูลร้านค้าเพิ่มเติมไม่ถูกต้อง" };
  }
  if (str("method") !== "w804") extras = [];
  if (extras.some((x) => !x.vendorId)) return { error: "กรุณาเลือกร้านค้าให้ครบทุกร้านที่เพิ่ม" };
  const vendorIds = [str("vendor_id"), ...extras.map((x) => x.vendorId)].filter(Boolean);
  if (new Set(vendorIds).size !== vendorIds.length) return { error: "เลือกร้านค้าซ้ำกัน" };
  const vendorCount = extras.length + 1;
  items = items.map((i) => {
    const n = Math.round(Number(i.vendorSeq) || 1);
    return { ...i, vendorSeq: String(n >= 1 && n <= vendorCount ? n : 1) };
  });
  if (extras.length > 0) {
    for (let v = 1; v <= vendorCount; v++) {
      if (!items.some((i) => i.vendorSeq === String(v))) return { error: `ร้านค้าที่ ${v} ยังไม่มีรายการที่ซื้อ — กำหนดร้านของแต่ละรายการ หรือลบร้านที่ไม่ได้ใช้ออก` };
    }
  }
  let moreReceipts: MoreReceiptInput[] = [];
  try {
    moreReceipts = (JSON.parse(str("more_receipts_json") || "[]") as MoreReceiptInput[]).filter((x) => x && typeof x === "object");
  } catch {
    return { error: "ข้อมูลใบเสร็จเพิ่มเติมไม่ถูกต้อง" };
  }
  if (str("method") !== "w804") moreReceipts = [];
  moreReceipts = moreReceipts.map((m) => ({ ...m, vendorSeq: Math.round(Number(m.vendorSeq) || 1) })).filter((m) => m.vendorSeq >= 1 && m.vendorSeq <= vendorCount);
  // ร้านที่มีหลายใบ ต้องมีจำนวนเงินครบทุกใบ (รวมใบแรก)
  const firstAmounts = [Number(str("receipt_amount")) || 0, ...extras.map((x) => Number(x.amount) || 0)];
  for (const seq of new Set(moreReceipts.map((m) => m.vendorSeq))) {
    if (!(firstAmounts[seq - 1] > 0) || moreReceipts.some((m) => m.vendorSeq === seq && !(Number(m.amount) > 0))) {
      return { error: `ร้านค้าที่ ${seq} มีหลายใบเสร็จ — กรุณากรอกจำนวนเงินของทุกใบเสร็จ` };
    }
  }
  const subtotal = items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.unitPrice) || 0), 0);
  const vatType = parseVatType(str("vat_type"));
  const discount = Math.max(Number(str("discount")) || 0, 0);
  if (discount > subtotal) return { error: "ส่วนลดต้องไม่เกินยอดรวมรายการ" };
  // amount = ยอดสุทธิ (หลังหักส่วนลด รวมภาษีแล้ว) — ใช้ตรวจวงเงินอนุมัติ/ว 804 และแสดงในทะเบียน
  const amount = computeTotals(subtotal, discount, vatType).net;
  if (!(amount > 0)) return { error: "ยอดรวมรายการต้องมากกว่า 0" };
  if (str("method") === "w804" && (docType !== "ซื้อ" || amount > 50000)) return { error: "ซื้อตาม ว 804 ได้เฉพาะงานซื้อ ครั้งละไม่เกิน 50,000 บาท" };

  const approvalId = str("approval_id");
  if (!approvalId) return { error: "กรุณาเลือกบันทึกขออนุมัติที่อ้างอิง" };
  const penalty = str("penalty_rate");
  // วันแต่ละขั้นตอน (ไม่บังคับ) — ไม่กรอก PDF จะใช้วันตามขั้นก่อนหน้าแทน
  const orderDate = str("order_date") || null;
  const deliveredDate = str("delivered_date") || null;
  const inspectedDate = str("inspected_date") || null;
  const reportDate = str("report_date") || null;
  // ลำดับวันต้องไม่ย้อนกัน: บันทึกขอ ≤ สั่งซื้อ/สั่งจ้าง ≤ ส่งของ/ส่งมอบงาน ≤ ตรวจรับ ≤ รายงานผล
  // (ช่องที่ไม่กรอกข้ามไป เทียบกับวันก่อนหน้าที่มี) — วันขออนุมัติตรวจใน checkApproval
  const deliverLabel = docType === "จ้าง" ? "วันส่งมอบงาน" : "วันส่งของ";
  const chain: [string, string | null][] = [
    ["วันที่บันทึกขอ" + docType, recordDate],
    [`วันสั่ง${docType}`, orderDate],
    [deliverLabel, deliveredDate],
    ["วันตรวจรับ", inspectedDate],
    ["วันรายงานผล", reportDate],
  ];
  let prev: [string, string] = [chain[0][0], recordDate];
  for (const [label, date] of chain.slice(1)) {
    if (!date) continue;
    if (date < prev[1]) return { error: `${label}ต้องไม่ก่อน${prev[0]}` };
    prev = [label, date];
  }
  // วันรับมอบของร้านที่ 2 เป็นต้นไป ต้องอยู่ในลำดับเดียวกับวันรับมอบหลัก: หลังวันสั่ง/วันบันทึก และไม่เกินวันตรวจรับ/รายงานผล
  for (const [i, x] of extras.entries()) {
    const dd = x.deliveredDate?.trim();
    if (!dd) continue;
    if (dd < (orderDate ?? recordDate)) return { error: `วันที่ได้รับมอบพัสดุของร้านค้าที่ ${i + 2} ต้องไม่ก่อน${orderDate ? `วันสั่ง${docType}` : `วันที่บันทึกขอ${docType}`}` };
    const upper = inspectedDate ?? reportDate;
    if (upper && dd > upper) return { error: `วันที่ได้รับมอบพัสดุของร้านค้าที่ ${i + 2} ต้องไม่เกิน${inspectedDate ? "วันตรวจรับ" : "วันรายงานผล"}` };
  }
  if (orderDate && deliveryDate < orderDate) return { error: `วันครบกำหนดส่งมอบต้องไม่ก่อนวันสั่ง${docType}` };
  return {
    docNoInput: str("doc_no"),
    fields: {
      doc_type: docType as "ซื้อ" | "จ้าง",
      record_date: recordDate,
      delivery_date: deliveryDate,
      work_days: daysInclusive(orderDate ?? recordDate, deliveryDate),
      order_date: orderDate,
      delivered_date: deliveredDate,
      inspected_date: inspectedDate,
      report_date: reportDate,
      admin_group: str("admin_group") || null,
      register_note: str("register_note") || null,
      project_id: str("project_id") || null,
      activity_id: str("activity_id") || null,
      item_name: str("item_name"),
      reason: str("reason") || null,
      detail: str("detail") || null,
      vendor_id: str("vendor_id") || null,
      inspector_name: str("inspector_name") || null,
      inspector_position: str("inspector_position") || null,
      penalty_rate: penalty ? Number(penalty) : null,
      approval_id: approvalId,
      order_signer: str("order_signer") === "director" ? "director" : "head",
      egp_no: str("egp_no") || null,
      method: str("method") === "w804" ? "w804" : "specific",
      receipt_type: str("receipt_type") || null,
      receipt_book: str("receipt_book") || null,
      receipt_no: str("receipt_no") || null,
      receipt_date: str("receipt_date") || null,
      receipt_amount: moreReceipts.some((m) => m.vendorSeq === 1) ? Number(str("receipt_amount")) || null : null,
      funding: str("funding") === "loan" ? "loan" : str("funding") === "advance" ? "advance" : null,
      // เลขที่/วันที่สัญญายืม ใช้เฉพาะกรณีเงินยืม
      loan_contract_no: str("funding") === "loan" ? str("loan_contract_no") || null : null,
      loan_date: str("funding") === "loan" ? str("loan_date") || null : null,
      spec_author: str("spec_author") || null,
      vat_type: vatType,
      discount,
      amount,
    },
    items,
    extras,
    moreReceipts,
  };
}

async function replaceItems(supabase: Awaited<ReturnType<typeof createClient>>, requestId: string, items: ItemInput[]) {
  const { error: delError } = await supabase.from("proc_purchase_items").delete().eq("purchase_request_id", requestId);
  if (delError) return delError.message;
  const { error } = await supabase.from("proc_purchase_items").insert(
    items.map((i, idx) => ({
      purchase_request_id: requestId,
      seq: idx + 1,
      name: i.name.trim(),
      qty: i.qty ? Number(i.qty) : null,
      unit: i.unit?.trim() || null,
      unit_price: i.unitPrice ? Number(i.unitPrice) : null,
      item_class: parseItemClass(i.itemClass),
      vendor_seq: Math.max(1, Number(i.vendorSeq) || 1),
    })),
  );
  return error?.message ?? null;
}

/** ร้านค้าเพิ่มเติม (ร้านที่ 2 เป็นต้นไป) ของ ว 804 — แทนที่ทั้งชุด */
async function replaceExtraVendors(supabase: Awaited<ReturnType<typeof createClient>>, requestId: string, extras: ExtraVendorInput[]) {
  const { error: delError } = await supabase.from("proc_purchase_vendors").delete().eq("purchase_request_id", requestId);
  if (delError) return delError.message;
  if (extras.length === 0) return null;
  const { error } = await supabase.from("proc_purchase_vendors").insert(
    extras.map((x, idx) => ({
      purchase_request_id: requestId,
      seq: idx + 2,
      vendor_id: x.vendorId,
      receipt_type: x.receiptType?.trim() || null,
      receipt_book: x.receiptBook?.trim() || null,
      receipt_no: x.receiptNo?.trim() || null,
      receipt_date: x.receiptDate?.trim() || null,
      receipt_amount: Number(x.amount) > 0 ? Number(x.amount) : null,
      delivered_date: x.deliveredDate?.trim() || null,
    })),
  );
  return error?.message ?? null;
}

/** ใบเสร็จเพิ่มเติมของแต่ละร้าน (ใบที่ 2 ขึ้นไป) — แทนที่ทั้งชุด */
async function replaceMoreReceipts(supabase: Awaited<ReturnType<typeof createClient>>, requestId: string, rows: MoreReceiptInput[]) {
  const { error: delError } = await supabase.from("proc_purchase_receipts").delete().eq("purchase_request_id", requestId);
  if (delError) return delError.message;
  if (rows.length === 0) return null;
  const counter = new Map<number, number>();
  const { error } = await supabase.from("proc_purchase_receipts").insert(
    rows.map((m) => {
      const seq = (counter.get(m.vendorSeq) ?? 1) + 1;
      counter.set(m.vendorSeq, seq);
      return {
        purchase_request_id: requestId,
        vendor_seq: m.vendorSeq,
        seq,
        receipt_type: m.receiptType?.trim() || null,
        receipt_book: m.receiptBook?.trim() || null,
        receipt_no: m.receiptNo?.trim() || null,
        receipt_date: m.receiptDate?.trim() || null,
        amount: Number(m.amount) > 0 ? Number(m.amount) : null,
      };
    }),
  );
  return error?.message ?? null;
}

/** จำตำแหน่งผู้ตรวจรับไว้กับชื่อครู ให้ฟอร์มครั้งต่อไปเติมให้อัตโนมัติ (บันทึกไม่สำเร็จก็ไม่กระทบรายการหลัก) */
async function rememberPosition(supabase: Awaited<ReturnType<typeof createClient>>, name: string | null, position: string | null) {
  if (!name || !position) return;
  await supabase.from("proc_teacher_positions").upsert({ teacher_name: name, position, updated_at: new Date().toISOString() });
}

function done(id?: string): Result {
  revalidatePath("/supplies/purchase");
  revalidatePath("/supplies/hire");
  revalidatePath("/supplies/w804");
  revalidatePath("/purchase-requests");
  return id ? { id } : {};
}

export async function createProcurement(formData: FormData): Promise<Result> {
  const parsed = parse(formData);
  if ("error" in parsed) return { error: parsed.error };
  const supabase = await createClient();
  const budgetError = await checkApprovalBudget(supabase, parsed.fields.approval_id, parsed.fields.amount, parsed.fields.record_date);
  if (budgetError) return { error: budgetError };
  // เลขที่ออกอัตโนมัติตามรูปแบบที่ตั้งไว้ — แอดมินกำหนดเลขเองได้
  const admin = await isAdminUser(supabase);
  if (admin && parsed.docNoInput && (await docNumberTaken(supabase, docNumberKind(parsed.fields.doc_type), parsed.docNoInput))) return { error: `เลขที่ ${parsed.docNoInput} ถูกใช้แล้ว` };
  const kind = docNumberKind(parsed.fields.doc_type);
  const manual = admin && parsed.docNoInput ? parsed.docNoInput : null;
  if (!manual && !(await assignDocNumber(supabase, kind, parsed.fields.record_date))) return { error: "ยังไม่ได้ตั้งรูปแบบเลขที่เอกสารของเมนูนี้ — ให้ผู้ดูแลระบบตั้งที่หน้าตั้งค่า (รูปแบบเลขที่เอกสารงานพัสดุ)" };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data, error, docNo } = await insertWithDocNumber<{ id: string }>(supabase, kind, parsed.fields.record_date, manual, (no) =>
    supabase
    .from("proc_purchase_requests")
    .insert({ ...parsed.fields, doc_no: no ?? "", created_by: user?.id ?? null })
    .select("id")
    .single(),
  );
  if (error || !data) return { error: error?.message ?? "บันทึกไม่สำเร็จ" };
  const itemError = await replaceItems(supabase, data.id, parsed.items);
  if (itemError) return { error: `บันทึกแล้ว แต่บันทึกรายการไม่สำเร็จ: ${itemError}` };
  const vendorError = await replaceExtraVendors(supabase, data.id, parsed.extras);
  if (vendorError) return { error: `บันทึกแล้ว แต่บันทึกร้านค้าเพิ่มเติมไม่สำเร็จ: ${vendorError}` };
  const receiptError = await replaceMoreReceipts(supabase, data.id, parsed.moreReceipts);
  if (receiptError) return { error: `บันทึกแล้ว แต่บันทึกใบเสร็จเพิ่มเติมไม่สำเร็จ: ${receiptError}` };
  await rememberPosition(supabase, parsed.fields.inspector_name, parsed.fields.inspector_position);
  return { ...done(data.id), docNo };
}

export async function updateProcurement(id: string, formData: FormData): Promise<Result> {
  const parsed = parse(formData);
  if ("error" in parsed) return { error: parsed.error };
  const supabase = await createClient();
  // เลขที่แก้ได้เฉพาะแอดมิน — ผู้ใช้อื่นส่งมาก็ไม่เปลี่ยน
  const admin = await isAdminUser(supabase);
  if (admin && parsed.docNoInput && (await docNumberTaken(supabase, docNumberKind(parsed.fields.doc_type), parsed.docNoInput, id))) return { error: `เลขที่ ${parsed.docNoInput} ถูกใช้แล้ว` };
  const docNoPatch = admin ? { doc_no: parsed.docNoInput || undefined } : {};
  const budgetError = await checkApprovalBudget(supabase, parsed.fields.approval_id, parsed.fields.amount, parsed.fields.record_date, { kind: "purchase", id });
  if (budgetError) return { error: budgetError };
  // แก้ไขแล้ว PDF ที่เคยเก็บไว้ (pdf_url) ไม่ตรงข้อมูลใหม่ — ล้างทิ้ง ให้สร้างสดจาก route แทน
  const { data, error } = await supabase
    .from("proc_purchase_requests")
    .update({ ...parsed.fields, pdf_url: null, ...docNoPatch })
    .eq("id", id)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: NO_PERMISSION };
  const itemError = await replaceItems(supabase, id, parsed.items);
  if (itemError) return { error: `บันทึกแล้ว แต่บันทึกรายการไม่สำเร็จ: ${itemError}` };
  const vendorError = await replaceExtraVendors(supabase, id, parsed.extras);
  if (vendorError) return { error: `บันทึกแล้ว แต่บันทึกร้านค้าเพิ่มเติมไม่สำเร็จ: ${vendorError}` };
  const receiptError = await replaceMoreReceipts(supabase, id, parsed.moreReceipts);
  if (receiptError) return { error: `บันทึกแล้ว แต่บันทึกใบเสร็จเพิ่มเติมไม่สำเร็จ: ${receiptError}` };
  await rememberPosition(supabase, parsed.fields.inspector_name, parsed.fields.inspector_position);
  return done();
}

export async function deleteProcurement(id: string): Promise<Result> {
  const supabase = await createClient();
  const { data: photos } = await supabase.from("proc_purchase_photos").select("file_ref").eq("purchase_request_id", id);
  const { data, error } = await supabase.from("proc_purchase_requests").delete().eq("id", id).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: NO_PERMISSION };
  // ลบไฟล์รูปอ้างอิงตามไปด้วย (แถวในตารางถูกลบอัตโนมัติด้วย on delete cascade)
  await Promise.all((photos ?? []).map((p) => deleteFromStorage(supabase, p.file_ref, "procurement-files").catch(() => {})));
  return done();
}

// ---- รูปอ้างอิง (ใบส่งของ / ใบส่งมอบงาน / ใบเสร็จรับเงิน / ใบสำคัญรับเงิน ฯลฯ) ----
// ไฟล์อัปโหลดจาก browser ตรงไปปลายทางที่ระบบตั้งไว้ (uploadFileDirect) แล้วบันทึก ref ที่นี่

export async function addProcurementPhotos(requestId: string, photos: { category: string; ref: string }[]): Promise<Result> {
  const valid = photos.filter((p) => p.category.trim() && (/^gdrive:[\w-]+$/.test(p.ref) || /^procurement-photos\/[\w.-]+$/.test(p.ref)));
  if (valid.length === 0) return { error: "ไม่มีรูปที่บันทึกได้" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("proc_purchase_photos")
    .insert(valid.map((p) => ({ purchase_request_id: requestId, category: p.category.trim(), file_ref: p.ref })));
  if (error) {
    await Promise.all(valid.map((p) => deleteFromStorage(supabase, p.ref, "procurement-files").catch(() => {})));
    return { error: error.message };
  }
  return done();
}

export async function deleteProcurementPhoto(id: string): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("proc_purchase_photos").delete().eq("id", id).select("file_ref");
  if (error) return { error: error.message };
  if (!data?.length) return { error: NO_PERMISSION };
  await deleteFromStorage(supabase, data[0].file_ref, "procurement-files").catch(() => {});
  return done();
}
