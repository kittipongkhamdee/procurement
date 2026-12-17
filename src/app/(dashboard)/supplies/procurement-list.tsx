"use client";

// งานซื้อ / งานจ้าง — รายการบันทึกรายงานขอซื้อ/ขอจ้าง (ตาราง proc_purchase_requests ชุดเดียวกับ "รายการขอซื้อ-ขอจ้าง")
// เพิ่ม/แก้ไขผ่าน popup, พิมพ์ชุดเอกสาร ๘ แผ่นทั้งชุด หรือเลือกพิมพ์แยกทีละแผ่น (/supplies/procurement/[id]/pdf?sheets=n)
// การ์ดสำหรับพื้นที่แคบ / ตารางสำหรับพื้นที่กว้าง (@container แพทเทิร์นเดียวกับงานสัญญา)

import { TEACHER_POSITIONS } from "@/lib/teacher-positions";
import { offerAssetImport, offerAutoIssue } from "./stock/offer-issue";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ReceiptTypeSelect } from "@/components/receipt-type-select";
import { isUnifiedItems } from "@/lib/expense-categories";
import { VendorField, type CreatedVendor } from "@/components/quick-add-vendor";
import { RECEIPT_TYPES, addWorkingDays } from "@/lib/w119";
import { approvalUsage } from "@/lib/approval-budget";
import { useAuth } from "@/lib/AuthContext";
import { formatThaiDate } from "@/lib/thai";
import { DOC_NUMBER_KINDS, docNumberKind, docNumberTemplate, nextDocNumber } from "@/lib/doc-numbers";
import { confirmDelete, confirmWarning, errorMessage, toastError, toastSuccess } from "@/lib/swal";
import { PageLoadingSkeleton } from "@/components/loading-skeleton";
import { Modal, type ModalHandle } from "@/components/modal";
import { ThaiDatePicker } from "@/components/thai-date-picker";
import { DocNoField } from "@/components/doc-no-field";
import { ChevronLeftIcon, PencilIcon, PlusIcon, PrinterIcon, SearchIcon, TrashIcon } from "@/components/icons";
import { EMPTY_ITEM_ROW, effectiveItemClass, ItemRowsEditor, itemRowsTotal, type ItemRow } from "@/components/item-rows-editor";
import { computeTotals, parseVatType, type VatType } from "@/lib/vat";
import { loadItemSuggestions, loadUnitSuggestions, type ItemDefaults } from "@/lib/unit-suggestions";
import { procurementSheets } from "@/lib/pdf/procurement-sheets";
import { PhotoGroups, ProcurementPhotosButton, loadProcurementPhotos, type ProcurementPhoto } from "./procurement-photos";
import { createProcurement, deleteProcurement, updateProcurement } from "./procurement-actions";

export type ProcurementType = "ซื้อ" | "จ้าง";

type Request = {
  id: string;
  doc_no: string;
  record_date: string;
  delivery_date: string;
  order_date: string | null;
  delivered_date: string | null;
  inspected_date: string | null;
  report_date: string | null;
  admin_group: string | null;
  register_note: string | null;
  project_id: string | null;
  activity_id: string | null;
  approval_id: string | null;
  proc_approvals?: { status: string } | null;
  item_name: string | null;
  reason: string | null;
  vendor_id: string | null;
  vat_type?: string | null;
  discount?: number | null;
  inspector_name: string | null;
  inspector_position: string | null;
  penalty_rate: number | null;
  order_signer: string | null;
  egp_no: string | null;
  method: string;
  receipt_type: string | null;
  receipt_amount?: number | null;
  receipt_book: string | null;
  receipt_no: string | null;
  receipt_date: string | null;
  funding: string | null;
  loan_contract_no: string | null;
  loan_date: string | null;
  spec_author: string | null;
  amount: number;
  plan_projects: { name: string } | null;
  plan_activities: { name: string } | null;
  proc_vendors: { name: string } | null;
  proc_purchase_photos: { id: string }[];
  proc_purchase_items: { id: string; item_class: string | null }[];
};
type Option = { id: string; name: string };
type Activity = { id: string; name: string | null; project_id: string };
type ItemSuggestions = { names: string[]; units: string[]; defaults: Record<string, ItemDefaults> };
/** บันทึกขออนุมัติที่อ้างอิงได้ — used = ยอดงานซื้อ/งานจ้างที่อ้างอิงบันทึกนี้ไปแล้ว (ทุกรายการ) */
type ApprovalRef = {
  id: string;
  doc_number: string | null;
  subject: string;
  activity_name: string | null;
  department: string | null;
  project_id: string | null;
  requested_amount: number;
  status: string;
  used: number;
};
type Lookups = {
  projects: Option[];
  activities: Activity[];
  groups: Option[];
  vendors: (Option & { vat_registered?: boolean | null })[];
  teachers: string[];
  positions: Record<string, string>;
  approvals: ApprovalRef[];
  /** สัญญาการยืมเงิน (เมนูการเงินและบัญชี) — เลือกเลขที่แล้วเติมวันที่สัญญาให้ */
  loans: { doc_no: string; request_date: string; borrower_name: string; amount: number }[];
};

// ตำแหน่งผู้ตรวจรับ — ระบบจำตำแหน่งที่เลือกไว้กับชื่อครู (proc_teacher_positions) แล้วเติมให้ครั้งต่อไป
// พิมพ์ในเอกสารเป็น "ตำแหน่ง <ค่าที่เลือก>" เช่น "ตำแหน่ง ครู วิทยฐานะครูชำนาญการ"
const POSITIONS = TEACHER_POSITIONS;

const TERMS: Record<ProcurementType, { party: string; item: string; reason: string; penalty: number }> = {
  ซื้อ: { party: "ผู้ขาย", item: "พัสดุที่จะซื้อ", reason: "ใช้ในการ...", penalty: 0.2 },
  จ้าง: { party: "ผู้รับจ้าง", item: "งานที่จะจ้าง", reason: "...", penalty: 0.1 },
};

function formatBaht(n: number) {
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pdfHref(id: string, sheet?: number, receiptNet = false) {
  return `/supplies/procurement/${id}/pdf${sheet ? `?sheets=${sheet}${receiptNet ? "&receipt=net" : ""}` : ""}`;
}

function ProcurementModal({
  type,
  request,
  lookups,
  onVendorsChanged,
  itemSuggestions,
  suggestedNo,
  onSaved,
  w804 = false,
}: {
  type: ProcurementType;
  w804?: boolean;
  request: Request | null;
  lookups: Lookups;
  /** รีโหลดรายชื่อร้านค้า (หลังเพิ่มร้านใหม่จากในฟอร์ม) */
  onVendorsChanged: () => Promise<void>;
  itemSuggestions: ItemSuggestions | null;
  suggestedNo: string;
  onSaved: () => void;
}) {
  const modalRef = useRef<ModalHandle>(null);
  const { isAdmin, isProcStaff, role } = useAuth();
  const terms = TERMS[type];
  const [saving, setSaving] = useState(false);
  const [funding, setFunding] = useState(request?.funding ?? "advance");
  const [loanDate, setLoanDate] = useState<string | null>(request?.loan_date ?? null);
  const [projectId, setProjectId] = useState(request?.project_id ?? "");
  const [activityId, setActivityId] = useState(request?.activity_id ?? "");
  const [adminGroup, setAdminGroup] = useState(request?.admin_group ?? "");
  const [approvalId, setApprovalId] = useState(request?.approval_id ?? "");
  const [pulling, setPulling] = useState(false);
  const approval = lookups.approvals.find((a) => a.id === approvalId) ?? null;
  // วงเงินคงเหลือของบันทึกขออนุมัติ (ไม่นับยอดเดิมของรายการนี้เองตอนแก้ไข)
  const approvalRemaining = approval
    ? Math.round((approval.requested_amount - approval.used + (request?.approval_id === approval.id ? Number(request.amount) : 0)) * 100) / 100
    : null;

  function selectApproval(id: string) {
    setApprovalId(id);
    const a = lookups.approvals.find((x) => x.id === id);
    if (!a) return;
    // ดึงโครงการ/กิจกรรม/ฝ่ายจากบันทึกขออนุมัติมาเป็นค่าเริ่มต้น (แก้ได้)
    if (a.project_id) {
      setProjectId(a.project_id);
      const act = lookups.activities.find((x) => x.project_id === a.project_id && x.name === a.activity_name);
      setActivityId(act?.id ?? "");
    }
    if (a.department) setAdminGroup(a.department);
  }

  async function pullApprovalItems() {
    if (!approvalId) return;
    setPulling(true);
    const { data } = await createClient()
      .from("proc_approval_items")
      .select("name, qty, unit, unit_price, note")
      .eq("approval_id", approvalId)
      .order("seq");
    setPulling(false);
    // บันทึกที่ใช้ตารางเดียว: ประเภทรายจ่ายอยู่ในช่องหมายเหตุ — ดึงเฉพาะค่าวัสดุ/ค่าครุภัณฑ์ (ไม่เอาค่าจ้าง/ค่าตอบแทน ฯลฯ) และไม่คัดลอกประเภทไปเป็นหมายเหตุ
    const all = (data ?? []).filter((r) => r.name?.trim());
    const unified = isUnifiedItems(all);
    const rows = unified ? all.filter((r) => ["ค่าวัสดุ", "ค่าครุภัณฑ์"].includes((r.note ?? "").trim())) : all;
    if (rows.length === 0) {
      await toastError("บันทึกขออนุมัตินี้ไม่มีรายการวัสดุ");
      return;
    }
    const pulled = rows.map((r) => ({
      name: r.name ?? "",
      qty: r.qty != null ? String(r.qty) : "",
      unit: r.unit ?? "",
      unitPrice: r.unit_price != null ? String(r.unit_price) : "",
      note: unified ? "" : (r.note ?? ""),
      vendorSeq: "1",
    }));
    // ว 804 หลายร้าน: ดึงเข้าร้านที่ 1 เท่านั้น รายการของร้านอื่นไม่ถูกแตะ
    setItems((prev) => (w804 ? [...pulled, ...prev.filter((r) => Number(r.vendorSeq || 1) > 1)] : pulled));
    setItemsLoaded(true);
    await toastSuccess(`ดึงรายการวัสดุ ${rows.length} รายการแล้ว`);
  }
  const [items, setItems] = useState<ItemRow[]>([{ ...EMPTY_ITEM_ROW }]);
  // ว 804 ซื้อหลายร้านค้าในครั้งเดียว: ร้านที่ 1 = ช่องร้านค้าหลักด้านล่าง, ร้านที่ 2 เป็นต้นไป = รายการนี้ (แต่ละร้านมีหลักฐานการรับเงินของตัวเอง)
  const [extraVendors, setExtraVendors] = useState<ExtraVendorRow[]>([]);
  // ใบเสร็จเพิ่มเติมของแต่ละร้าน (ใบที่ 2 เป็นต้นไป; ใบแรกใช้ช่องปกติของร้านนั้น) — ร้านเดียวออกได้หลายใบ
  const [moreReceipts, setMoreReceipts] = useState<MoreReceiptRow[]>([]);
  const [primaryReceiptAmount, setPrimaryReceiptAmount] = useState(request?.receipt_amount != null ? String(request.receipt_amount) : "");
  // วันที่ในใบเสร็จของร้านที่ 1 (ควบคุมด้วย state เพื่อคำนวณกำหนดรายงานผล 5 วันทำการ ตาม ว 804 ข้อ ๓.๑)
  const [primaryReceiptDate, setPrimaryReceiptDate] = useState<string | null>(request?.receipt_date ?? null);
  const [reportDate, setReportDate] = useState<string | null>(request?.report_date ?? null);
  const [primaryVendorId, setPrimaryVendorId] = useState(request?.vendor_id ?? "");
  // ค่าตั้งต้นของช่องที่ไม่ควบคุม (uncontrolled) ในการ์ดร้านที่ 1 — ลบร้านที่ 1 แล้วร้านที่ 2 ขยับขึ้นมา: เปลี่ยนค่าตั้งต้นแล้วเพิ่ม key ให้การ์ดสร้างใหม่
  const [primaryInit, setPrimaryInit] = useState({
    vendorId: request?.vendor_id ?? "",
    receiptType: request?.receipt_type ?? null,
    receiptBook: request?.receipt_book ?? "",
    receiptNo: request?.receipt_no ?? "",
  });
  const [primaryKey, setPrimaryKey] = useState(0);
  const vendorLabel = (id: string) => lookups.vendors.find((v) => v.id === id)?.name ?? "";
  const [itemsLoaded, setItemsLoaded] = useState(!request);
  const [recordDate, setRecordDate] = useState<string | null>(request?.record_date ?? null);
  const [deliveryDate, setDeliveryDate] = useState<string | null>(request?.delivery_date ?? null);
  const [inspectorPosition, setInspectorPosition] = useState(request?.inspector_position ?? "");
  const [vatType, setVatType] = useState<VatType>(parseVatType(request?.vat_type));
  const [discount, setDiscount] = useState(request?.discount ? String(request.discount) : "");
  // ยอดสุทธิ (หลังส่วนลด รวมภาษี) — ใช้ตรวจวงเงินอนุมัติ/ว 804 ตรงกับฝั่ง server
  const total = computeTotals(itemRowsTotal(items), parseFloat(discount) || 0, vatType).net;
  // เลือกร้านค้า → ตั้งค่าภาษีตามสถานะจดทะเบียน VAT ของร้าน (ถ้าบันทึกไว้)
  function onVendorChange(id: string, created?: CreatedVendor) {
    const v = created ?? lookups.vendors.find((x) => x.id === id);
    if (v?.vat_registered === false) setVatType("none");
    else if (v?.vat_registered === true && vatType === "none") setVatType("include");
  }
  /** ลบร้านค้าที่ seq (ว 804) — ร้านถัดไปเลื่อนลำดับขึ้น; ลบร้านที่ 1 = ร้านที่ 2 ขยับขึ้นมาเป็นร้านที่ 1 (ย้ายช่องหลักฐานของร้านที่ 2 เข้าช่องร้านหลัก) */
  async function removeVendor(seq: number, hasData: boolean) {
    if (hasData) {
      const ok = await confirmWarning({
        title: `ลบร้านค้าที่ ${seq}?`,
        text: seq === 1 ? "รายการและใบเสร็จของร้านนี้จะถูกลบไปด้วย และร้านที่ 2 จะขยับขึ้นมาเป็นร้านที่ 1" : "รายการและใบเสร็จของร้านนี้จะถูกลบไปด้วย",
        confirmButtonText: "ลบร้านนี้",
      });
      if (!ok) return;
    }
    if (seq === 1) {
      const next = extraVendors[0];
      if (!next) return;
      setPrimaryVendorId(next.vendorId);
      setPrimaryReceiptDate(next.receiptDate);
      setPrimaryReceiptAmount(next.amount);
      setPrimaryInit({ vendorId: next.vendorId, receiptType: next.receiptType, receiptBook: next.receiptBook, receiptNo: next.receiptNo });
      setPrimaryKey((k) => k + 1);
      if (next.vendorId) onVendorChange(next.vendorId);
      setExtraVendors((rows) => rows.slice(1));
    } else {
      setExtraVendors((rows) => rows.filter((_, i) => i !== seq - 2));
    }
    // ร้านถัดไปเลื่อนลำดับขึ้น รายการ/ใบเสร็จของร้านที่ลบถูกลบด้วย
    setMoreReceipts((rows) => rows.filter((m) => m.vendorSeq !== seq).map((m) => (m.vendorSeq > seq ? { ...m, vendorSeq: m.vendorSeq - 1 } : m)));
    setItems((rows) => {
      const kept = rows.filter((it) => Number(it.vendorSeq || 1) !== seq).map((it) => (Number(it.vendorSeq || 1) > seq ? { ...it, vendorSeq: String(Number(it.vendorSeq) - 1) } : it));
      return kept.length > 0 ? kept : [{ ...EMPTY_ITEM_ROW }];
    });
  }
  // ว 804 ข้อ ๓.๑: รายงานสรุปผลภายใน ๕ วันทำการ นับถัดจากวันที่ดำเนินการจัดซื้อ — นับจากวันที่ในใบเสร็จที่เกิดก่อนสุด (เตือนอย่างเดียว ไม่บล็อก)
  const receiptDates = w804
    ? [primaryReceiptDate, ...extraVendors.map((x) => x.receiptDate), ...moreReceipts.filter((m) => m.vendorSeq <= extraVendors.length + 1).map((m) => m.receiptDate)].filter((d): d is string => !!d)
    : [];
  const earliestReceipt = receiptDates.length > 0 ? [...receiptDates].sort()[0] : null;
  const reportDeadline = earliestReceipt ? addWorkingDays(earliestReceipt, 5) : null;
  const reportDeadlineWarning =
    reportDate && reportDeadline && reportDate > reportDeadline
      ? `วันรายงานผลเกินกำหนด 5 วันทำการนับจากวันที่ในใบเสร็จที่เกิดก่อนสุด (${formatThaiDate(earliestReceipt as string)}) — ครบกำหนดวันที่ ${formatThaiDate(reportDeadline)} (ไม่นับวันหยุดนักขัตฤกษ์ จึงอาจยังไม่เกินจริง) บันทึกได้ตามปกติ`
      : null;
  const days = recordDate && deliveryDate && deliveryDate >= recordDate ? Math.round((Date.parse(deliveryDate) - Date.parse(recordDate)) / 86_400_000) + 1 : null;

  // โครงการเดิมที่ไม่อยู่ในปีปัจจุบัน — ให้ยังเลือกค้างไว้ได้ตอนแก้ไข
  const projectOptions =
    request?.project_id && !lookups.projects.some((p) => p.id === request.project_id)
      ? [{ id: request.project_id, name: request.plan_projects?.name ?? "(โครงการปีก่อน)" }, ...lookups.projects]
      : lookups.projects;
  const activityOptions = lookups.activities.filter((a) => a.project_id === projectId && a.name);

  function loadItems() {
    if (itemsLoaded || !request) return;
    setItemsLoaded(true);
    createClient()
      .from("proc_purchase_items")
      .select("name, qty, unit, unit_price, item_class, vendor_seq")
      .eq("purchase_request_id", request.id)
      .order("seq")
      .then(({ data }) => {
        if (data && data.length > 0)
          setItems(
            data.map((r) => ({
              name: r.name ?? "",
              qty: r.qty != null ? String(r.qty) : "",
              unit: r.unit ?? "",
              unitPrice: r.unit_price != null ? String(r.unit_price) : "",
              note: "",
              // รายการเดิม: null = ยังไม่เคยเลือก (ให้ระบบเสนอ) — งานจ้างที่บันทึกแล้วถือว่าไม่เข้าคลัง
              itemClass: (r.item_class as ItemRow["itemClass"]) ?? "",
              vendorSeq: String(r.vendor_seq ?? 1),
            })),
          );
      });
  }

  async function loadExtraVendors() {
    if (!request || !w804) return;
    const { data } = await createClient()
      .from("proc_purchase_vendors")
      .select("seq, vendor_id, receipt_type, receipt_book, receipt_no, receipt_date, receipt_amount")
      .eq("purchase_request_id", request.id)
      .order("seq");
    const { data: more } = await createClient()
      .from("proc_purchase_receipts")
      .select("id, vendor_seq, receipt_type, receipt_book, receipt_no, receipt_date, amount")
      .eq("purchase_request_id", request.id)
      .order("vendor_seq")
      .order("seq");
    setMoreReceipts(
      (more ?? []).map((r) => ({
        key: `r${r.id}`,
        vendorSeq: r.vendor_seq,
        receiptType: r.receipt_type ?? "ใบเสร็จรับเงิน",
        receiptBook: r.receipt_book ?? "",
        receiptNo: r.receipt_no ?? "",
        receiptDate: r.receipt_date ?? null,
        amount: r.amount != null ? String(r.amount) : "",
      })),
    );
    setExtraVendors(
      (data ?? []).map((r) => ({
        key: `v${r.seq}`,
        vendorId: r.vendor_id,
        receiptType: r.receipt_type ?? "ใบเสร็จรับเงิน",
        receiptBook: r.receipt_book ?? "",
        receiptNo: r.receipt_no ?? "",
        receiptDate: r.receipt_date ?? null,
        amount: r.receipt_amount != null ? String(r.receipt_amount) : "",
      })),
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const filled = items.filter((r) => r.name.trim());
    if (approvalRemaining != null && total > approvalRemaining + 0.005) {
      await toastError(`ยอดรวมรายการเกินวงเงินคงเหลือของบันทึกขออนุมัติ (${formatBaht(approvalRemaining)} บาท)`);
      return;
    }
    if (w804 && total > W804_LIMIT) {
      await toastError(`ซื้อตาม ว 804 ได้ครั้งละไม่เกิน ${formatBaht(W804_LIMIT)} บาท`);
      return;
    }
    if (filled.length === 0 || total <= 0) {
      await toastError("กรุณากรอกรายการอย่างน้อย 1 รายการ และยอดรวมต้องมากกว่า 0");
      return;
    }
    const formData = new FormData(form);
    // บันทึกประเภทที่ใช้จริง (ที่ระบบเสนอหรือผู้ใช้เลือก) — ไม่เข้าคลังเก็บเป็น null
    formData.set("items_json", JSON.stringify(filled.map((r) => ({ ...r, itemClass: effectiveItemClass(r, type === "จ้าง") }))));
    if (w804 && extraVendors.length > 0) {
      if (extraVendors.some((x) => !x.vendorId)) {
        await toastError("กรุณาเลือกร้านค้าให้ครบทุกร้านที่เพิ่ม (หรือลบร้านที่ไม่ได้ใช้ออก)");
        return;
      }
      for (let v = 1; v <= extraVendors.length + 1; v++) {
        if (!filled.some((r) => Number(r.vendorSeq || 1) === v)) {
          await toastError(`ร้านค้าที่ ${v} ยังไม่มีรายการที่ซื้อ — กำหนดร้านของแต่ละรายการในส่วน "รายการที่ซื้อจากแต่ละร้าน"`);
          return;
        }
      }
    }
    // ร้านที่ออกใบเสร็จหลายใบ ต้องระบุจำนวนเงินของทุกใบ (ใบแรก + ใบเพิ่มเติม)
    const receiptsOfSeq = w804 ? moreReceipts.filter((m) => m.vendorSeq <= extraVendors.length + 1) : [];
    for (const seq of new Set(receiptsOfSeq.map((m) => m.vendorSeq))) {
      const firstAmount = seq === 1 ? primaryReceiptAmount : extraVendors[seq - 2]?.amount;
      const group = receiptsOfSeq.filter((m) => m.vendorSeq === seq);
      if (!(Number(firstAmount) > 0) || group.some((m) => !(Number(m.amount) > 0))) {
        await toastError(`ร้านค้าที่ ${seq} มีหลายใบเสร็จ — กรุณากรอกจำนวนเงินของทุกใบเสร็จ (ใบแรกและใบเพิ่มเติม)`);
        return;
      }
    }
    formData.set("receipt_amount", receiptsOfSeq.some((m) => m.vendorSeq === 1) ? primaryReceiptAmount : "");
    formData.set("more_receipts_json", JSON.stringify(receiptsOfSeq.map((m) => ({ vendorSeq: m.vendorSeq, receiptType: m.receiptType, receiptBook: m.receiptBook, receiptNo: m.receiptNo, receiptDate: m.receiptDate ?? "", amount: m.amount }))));
    formData.set("extra_vendors_json", JSON.stringify(w804 ? extraVendors.map((x, i) => ({ vendorId: x.vendorId, receiptType: x.receiptType, receiptBook: x.receiptBook, receiptNo: x.receiptNo, receiptDate: x.receiptDate ?? "", amount: receiptsOfSeq.some((m) => m.vendorSeq === i + 2) ? x.amount : "" })) : []));
    const equipmentNames = filled.filter((r) => effectiveItemClass(r, type === "จ้าง") === "equipment").map((r) => r.name.trim());
    const materialNames = filled.filter((r) => effectiveItemClass(r, type === "จ้าง") === "material").map((r) => r.name.trim());
    setSaving(true);
    try {
      const res = request ? await updateProcurement(request.id, formData) : await createProcurement(formData);
      if (res.error) {
        await toastError(res.error);
        return;
      }
      modalRef.current?.close();
      if (!request) {
        form.reset();
        setItems([{ ...EMPTY_ITEM_ROW }]);
        setExtraVendors([]);
        setMoreReceipts([]);
        setPrimaryReceiptAmount("");
        setPrimaryVendorId("");
        setPrimaryReceiptDate(null);
        setReportDate(null);
        setProjectId("");
        setRecordDate(null);
        setDeliveryDate(null);
      }
      await toastSuccess(request ? "บันทึกการแก้ไขเรียบร้อยแล้ว" : res.docNo ? `บันทึกเรียบร้อยแล้ว — เลขที่ ${res.docNo}` : "บันทึกเรียบร้อยแล้ว");
      onSaved();
      const savedId = request?.id ?? res.id;
      if (savedId && materialNames.length) {
        await offerAutoIssue("purchase", savedId, materialNames, isProcStaff);
        onSaved();
      }
      if (savedId && equipmentNames.length) {
        await offerAssetImport("purchase", savedId, equipmentNames, isAdmin || role === "supply_officer");
        onSaved();
      }
    } catch (err) {
      await toastError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      ref={modalRef}
      title={request ? `แก้ไขรายงานขอ${type}${w804 ? " (ว 804)" : ""} ${request.doc_no}` : `บันทึกรายงานขอ${type}${w804 ? " (ว 804)" : ""}ใหม่`}
      wide
      lazy
      onOpenChange={(open) => {
        if (open) {
          loadItems();
          loadExtraVendors();
        }
      }}
      trigger={
        request ? (
          <span title="แก้ไข" className="btn-secondary btn-sm">
            <PencilIcon className="h-3.5 w-3.5" />
            <span className="btn-label">แก้ไข</span>
          </span>
        ) : (
          <span className="btn-gold inline-flex items-center gap-2">
            <PlusIcon className="h-4 w-4" />
            บันทึกรายงานขอ{type}
          </span>
        )
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <input type="hidden" name="doc_type" value={type} />
        <input type="hidden" name="method" value={w804 ? "w804" : "specific"} />
        {/* ว 804 ไม่มีขั้นสั่งซื้อ/กำหนดส่งมอบ — ใช้วันที่บันทึกเป็นค่าของคอลัมน์ที่ฐานข้อมูลบังคับ */}
        {w804 && <input type="hidden" name="delivery_date" value={recordDate ?? ""} />}
        <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-navy-800">บันทึกข้อความ</legend>
          <div className="sm:col-span-2">
            <label className="label">
              อ้างอิงบันทึกขออนุมัติ <span className="text-red-600">*</span>
            </label>
            <select name="approval_id" value={approvalId} onChange={(e) => selectApproval(e.target.value)} required className="input w-full">
              <option value="">-- เลือกบันทึกขออนุมัติ --</option>
              {lookups.approvals.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.doc_number ?? "(ไม่มีเลขที่)"} · {a.activity_name || a.subject} · {formatBaht(a.requested_amount)} บาท{a.status === "อนุมัติ" ? "" : ` (${a.status})`}
                </option>
              ))}
            </select>
            {approval && approvalRemaining != null && (
              <p className={`mt-1 text-xs ${total > approvalRemaining + 0.005 ? "text-red-600" : "text-slate-500"}`}>
                วงเงินที่ขออนุมัติ {formatBaht(approval.requested_amount)} บาท · ใช้ไปแล้ว {formatBaht(approval.requested_amount - approvalRemaining)} บาท · คงเหลือ{" "}
                {formatBaht(approvalRemaining)} บาท
                {total > approvalRemaining + 0.005 ? " — ยอดรายการเกินวงเงินคงเหลือ" : ""}
              </p>
            )}
            {approval && approval.status !== "อนุมัติ" && (
              <p className="mt-1 rounded-md bg-red-50 px-2 py-1 text-sm text-red-700">
                ⚠ บันทึกขออนุมัตินี้ยัง &quot;{approval.status}&quot; — บันทึกและพิมพ์แผ่นที่ 1 (บันทึกขอ) ได้ แต่แผ่นถัดไปพิมพ์ได้เมื่อผู้อำนวยการอนุมัติแล้ว (วงเงินถูกกันไว้แล้ว)
              </p>
            )}
            {lookups.approvals.length === 0 && <p className="mt-1 text-xs text-red-600">ยังไม่มีบันทึกขออนุมัติในปีงบประมาณนี้ — ต้องทำบันทึกขออนุมัติก่อน</p>}
          </div>
          <DocNoField current={request ? request.doc_no : undefined} suggested={suggestedNo} isAdmin={isAdmin} />
          <div>
            <label className="label">เลข e-GP</label>
            <input name="egp_no" defaultValue={request?.egp_no ?? ""} placeholder="ไม่บังคับ" className="input w-full" />
          </div>
          <div className="">
            <label className="label">หมายเหตุ (แสดงในทะเบียนคุม)</label>
            <input name="register_note" defaultValue={request?.register_note ?? ""} placeholder="ไม่บังคับ — กรณีอื่นๆ ที่ต้องบันทึกไว้ในทะเบียนคุม" className="input w-full" />
          </div>
          <div>
            <label className="label">
              วันที่บันทึกข้อความ <span className="text-red-600">*</span>
            </label>
            <ThaiDatePicker name="record_date" value={recordDate} onChange={(iso) => setRecordDate(iso)} />
          </div>
          <div>
            <label className="label">กลุ่มสาระ/ฝ่าย</label>
            <select name="admin_group" value={adminGroup} onChange={(e) => setAdminGroup(e.target.value)} className="input w-full">
              <option value="">-- ไม่ระบุ --</option>
              {adminGroup && !lookups.groups.some((g) => g.name === adminGroup) && <option value={adminGroup}>{adminGroup}</option>}
              {lookups.groups.map((g) => (
                <option key={g.id} value={g.name}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">โครงการ</label>
            <select
              name="project_id"
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setActivityId("");
              }}
              className="input w-full"
            >
              <option value="">-- ไม่ระบุ --</option>
              {projectOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label">กิจกรรม</label>
            <select name="activity_id" value={activityId} onChange={(e) => setActivityId(e.target.value)} disabled={!projectId} className="input w-full">
              <option value="">{projectId ? "-- ไม่ระบุ --" : "-- เลือกโครงการก่อน --"}</option>
              {activityOptions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label">
              {terms.item} (ชื่อเรื่อง) <span className="text-red-600">*</span>
            </label>
            <input name="item_name" defaultValue={request?.item_name ?? ""} required placeholder={type === "ซื้อ" ? "เช่น เสารั้ว" : "เช่น ซ่อมแซมหลังคาโรงอาหาร"} className="input w-full" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">เพื่อ (เหตุผลและความจำเป็น)</label>
            <input name="reason" defaultValue={request?.reason ?? ""} placeholder={terms.reason} className="input w-full" />
          </div>
        </fieldset>

        {!w804 && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-navy-800">รายการ</legend>
          {type === "ซื้อ" && approvalId && (
            <button type="button" onClick={pullApprovalItems} disabled={pulling} className="btn-secondary btn-sm mb-2">
              {pulling ? "กำลังดึง..." : "ดึงรายการวัสดุจากบันทึกขออนุมัติ"}
            </button>
          )}
          <ItemRowsEditor
            rows={items}
            onChange={setItems}
            idPrefix={`proc-${type}-${request?.id ?? "new"}`}
            nameSuggestions={itemSuggestions?.names}
            unitSuggestions={itemSuggestions?.units}
            itemDefaults={itemSuggestions?.defaults}
            showClass
            hire={type === "จ้าง"}
            totals={{ discount, onDiscountChange: setDiscount, vatType, onVatTypeChange: setVatType }}
          />
          <input type="hidden" name="vat_type" value={vatType} />
          <input type="hidden" name="discount" value={parseFloat(discount) || 0} />
          <p className="mt-1 text-xs text-slate-500">
            ประเภท: ครุภัณฑ์ = คงทนถาวร อายุใช้งานยืนนาน, วัสดุ = สิ้นเปลือง/อายุใช้งานไม่ยืนนาน (ตามหลักการจำแนกประเภทรายจ่าย) — ระบบเสนอให้ (ราคาต่อหน่วยตั้งแต่ 10,000 บาทเสนอเป็นครุภัณฑ์ไว้ก่อน ตามเกณฑ์บันทึกสินทรัพย์ของกรมบัญชีกลาง) เปลี่ยนได้ — วัสดุเข้าบัญชีวัสดุ / ครุภัณฑ์เข้าทะเบียนคุมทรัพย์สิน / ไม่เข้าคลัง (งานจ้าง บริการ)
          </p>
        </fieldset>
        )}

        {w804 && (
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-semibold text-navy-800">ร้านค้า · ใบเสร็จ · รายการที่ซื้อ</legend>
            <p className="text-xs text-slate-500">
              เลือกร้านค้า กรอกหลักฐานการรับเงิน แล้วกรอกรายการที่ซื้อจากร้านนั้นในการ์ดเดียวกัน ถ้าซื้อจากหลายร้านกดปุ่ม &ldquo;+ เพิ่มร้านค้า&rdquo; — ยอดรวมทุกร้านต้องไม่เกิน 50,000 บาท รายงานสรุปผลจะแยกรายการ/จำนวนเงินตามร้าน
            </p>
            {Array.from({ length: extraVendors.length + 1 }, (_, i) => i + 1).map((seq) => {
              const x = seq > 1 ? extraVendors[seq - 2] : null;
              const vendorId = x ? x.vendorId : primaryVendorId;
              const groupRows = items.filter((r) => Number(r.vendorSeq || 1) === seq);
              const shown = groupRows.length > 0 ? groupRows : [{ ...EMPTY_ITEM_ROW, vendorSeq: String(seq) }];
              const patchX = (p: Partial<ExtraVendorRow>) => x && setExtraVendors((rows) => rows.map((r) => (r.key === x.key ? { ...r, ...p } : r)));
              return (
                <div key={x ? x.key : `primary-${primaryKey}`} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-300 bg-slate-50/60 p-3 sm:grid-cols-2">
                  <div className="flex items-center justify-between sm:col-span-2">
                    <span className="text-sm font-semibold text-navy-800">{extraVendors.length > 0 ? `ร้านค้าที่ ${seq}` : "ร้านค้า / ผู้ขาย"}</span>
                    {(x || extraVendors.length > 0) && (
                      <button
                        type="button"
                        onClick={() => removeVendor(seq, groupRows.some((r) => r.name.trim()) || moreReceipts.some((m) => m.vendorSeq === seq))}
                        className="btn-danger btn-sm"
                      >
                        ลบร้านนี้
                      </button>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">ร้านค้า / ผู้ขาย</label>
                    {x ? (
                      <VendorField
                        value={x.vendorId}
                        onChange={(v) => patchX({ vendorId: v })}
                        onVendorCreated={onVendorsChanged}
                        options={lookups.vendors.map((v) => ({ value: v.id, label: v.name, disabled: v.id !== x.vendorId && (v.id === primaryVendorId || extraVendors.some((r) => r.vendorId === v.id)) }))}
                        placeholder="-- เลือกจากรายชื่อร้านค้า/ผู้ขาย (พิมพ์ค้นหาได้) --"
                        searchPlaceholder="พิมพ์ชื่อร้านค้าเพื่อค้นหา..."
                      />
                    ) : (
                      <VendorField
                        name="vendor_id"
                        value={primaryVendorId}
                        onVendorCreated={onVendorsChanged}
                        onChange={(v, created) => {
                          setPrimaryVendorId(v);
                          onVendorChange(v, created);
                        }}
                        options={lookups.vendors.map((v) => ({ value: v.id, label: v.name, disabled: v.id !== primaryVendorId && extraVendors.some((r) => r.vendorId === v.id) }))}
                        placeholder="-- เลือกจากรายชื่อร้านค้า/ผู้ขาย (พิมพ์ค้นหาได้) --"
                        searchPlaceholder="พิมพ์ชื่อร้านค้าเพื่อค้นหา..."
                      />
                    )}
                  </div>
                  <div>
                    <label className="label">หลักฐานการรับเงิน</label>
                    {x ? (
                      <select value={x.receiptType} onChange={(e) => patchX({ receiptType: e.target.value })} className="input w-full">
                        {[...new Set([x.receiptType, ...RECEIPT_TYPES])].map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <>
                        <ReceiptTypeSelect defaultValue={primaryInit.receiptType} />
                        <p className="mt-1 text-xs text-slate-500">งานจ้างบุคคลทั่วไปที่ไม่มีใบเสร็จ ใช้ใบสำคัญรับเงิน</p>
                      </>
                    )}
                  </div>
                  <div>
                    <label className="label">ลงวันที่ (หลักฐาน)</label>
                    {x ? <ThaiDatePicker value={x.receiptDate} onChange={(iso) => patchX({ receiptDate: iso })} /> : <ThaiDatePicker name="receipt_date" value={primaryReceiptDate} onChange={setPrimaryReceiptDate} />}
                  </div>
                  <div>
                    <label className="label">เล่มที่</label>
                    {x ? <input value={x.receiptBook} onChange={(e) => patchX({ receiptBook: e.target.value })} className="input w-full" /> : <input name="receipt_book" defaultValue={primaryInit.receiptBook} className="input w-full" />}
                  </div>
                  <div>
                    <label className="label">เลขที่</label>
                    {x ? <input value={x.receiptNo} onChange={(e) => patchX({ receiptNo: e.target.value })} className="input w-full" /> : <input name="receipt_no" defaultValue={primaryInit.receiptNo} className="input w-full" />}
                  </div>
                  <MoreReceiptsEditor
                    vendorSeq={seq}
                    vendorName={vendorLabel(vendorId)}
                    rows={moreReceipts}
                    setRows={setMoreReceipts}
                    firstAmount={x ? x.amount : primaryReceiptAmount}
                    setFirstAmount={(v) => (x ? patchX({ amount: v }) : setPrimaryReceiptAmount(v))}
                    vendorTotal={vendorItemsTotal(items, seq)}
                  />
                  <div className="sm:col-span-2">
                    <p className="mb-1 text-sm font-medium text-slate-700">รายการที่ซื้อจากร้านนี้</p>
                    {seq === 1 && type === "ซื้อ" && approvalId && (
                      <button type="button" onClick={pullApprovalItems} disabled={pulling} className="btn-secondary btn-sm mb-2">
                        {pulling ? "กำลังดึง..." : "ดึงรายการวัสดุจากบันทึกขออนุมัติ (เข้าร้านที่ 1)"}
                      </button>
                    )}
                    <ItemRowsEditor
                      rows={shown}
                      onChange={(next) =>
                        setItems((prev) => {
                          const maxSeq = extraVendors.length + 1;
                          const out: ItemRow[] = [];
                          for (let v = 1; v <= maxSeq; v++) {
                            if (v === seq) out.push(...next.map((r) => ({ ...r, vendorSeq: String(v) })));
                            else out.push(...prev.filter((r) => Number(r.vendorSeq || 1) === v));
                          }
                          return out.length > 0 ? out : [{ ...EMPTY_ITEM_ROW }];
                        })
                      }
                      idPrefix={`proc-${type}-${request?.id ?? "new"}-v${seq}`}
                      nameSuggestions={itemSuggestions?.names}
                      unitSuggestions={itemSuggestions?.units}
                      itemDefaults={itemSuggestions?.defaults}
                      showClass
                      hire={type === "จ้าง"}
                    />
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setExtraVendors((rows) => [...rows, { key: `n${Date.now()}`, vendorId: "", receiptType: "ใบเสร็จรับเงิน", receiptBook: "", receiptNo: "", receiptDate: null, amount: "" }])}
              className="btn-secondary btn-sm"
            >
              + เพิ่มร้านค้า
            </button>
            <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-sm font-semibold text-navy-800">ส่วนลดและภาษี (ทั้งรายงาน)</p>
              <div className="flex flex-wrap items-center gap-2">
                <select value={vatType} onChange={(e) => setVatType(e.target.value as VatType)} className="input py-1 text-sm">
                  <option value="none">ไม่มีภาษีมูลค่าเพิ่ม</option>
                  <option value="exclude">ราคายังไม่รวมภาษี (บวก 7%)</option>
                  <option value="include">ราคารวมภาษีแล้ว (7%)</option>
                </select>
                <input type="number" inputMode="decimal" step="0.01" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="ส่วนลด (บาท)" aria-label="ส่วนลด (บาท)" className="input w-36 py-1 text-right" />
              </div>
              <p className="text-sm text-slate-700">
                รวมรายการทุกร้าน {formatBaht(itemRowsTotal(items))} บาท · ยอดสุทธิ <span className="font-semibold tabular-nums">{formatBaht(total)}</span> บาท
                {total > W804_LIMIT && <span className="ml-2 text-red-600">เกินวงเงิน {formatBaht(W804_LIMIT)} บาท</span>}
              </p>
              <input type="hidden" name="vat_type" value={vatType} />
              <input type="hidden" name="discount" value={parseFloat(discount) || 0} />
            </div>
          </fieldset>
        )}

        {w804 ? (
          <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-navy-800">ผู้รับผิดชอบ / ผลการจัดซื้อ</legend>
            <div>
              <label className="label">ผู้รับผิดชอบจัดซื้อและตรวจรับ (ผู้ได้รับมอบหมาย)</label>
              <input
                name="inspector_name"
                list={`proc-teachers-w804`}
                defaultValue={request?.inspector_name ?? ""}
                onChange={(e) => {
                  const pos = lookups.positions[e.target.value.trim()];
                  if (pos) setInspectorPosition(pos);
                }}
                className="input w-full"
              />
              <datalist id={`proc-teachers-w804`}>
                {lookups.teachers.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="label">ตำแหน่ง</label>
              <select name="inspector_position" value={inspectorPosition} onChange={(e) => setInspectorPosition(e.target.value)} className="input w-full">
                <option value="">-- เลือกตำแหน่ง --</option>
                {inspectorPosition && !POSITIONS.includes(inspectorPosition) && <option value={inspectorPosition}>{inspectorPosition}</option>}
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label">ผู้รับผิดชอบจัดทำคุณลักษณะเฉพาะ</label>
              <input name="spec_author" list={`proc-teachers-w804`} defaultValue={request?.spec_author ?? ""} placeholder="ว่างไว้ = ใช้ชื่อผู้รับผิดชอบจัดซื้อ" className="input w-full" />
            </div>
            <div>
              <label className="label">ชำระเงินโดย</label>
              <select name="funding" value={funding} onChange={(e) => setFunding(e.target.value)} className="input w-full">
                <option value="advance">เงินสดสำรองจ่าย / ทดรองจ่าย</option>
                <option value="loan">เงินยืม (ตามสัญญายืมเงิน)</option>
              </select>
            </div>
            <div>
              <label className="label">วันรายงานสรุปผล / ขอเบิกจ่าย</label>
              <ThaiDatePicker name="report_date" value={reportDate} onChange={setReportDate} />
              {reportDeadlineWarning && <p className="mt-1 text-xs text-amber-700">{reportDeadlineWarning}</p>}
            </div>
            {/* กรอกได้เฉพาะเมื่อเลือกเงินยืม — fieldset disabled ไม่ส่งค่าช่องข้างในไปกับฟอร์ม */}
            <fieldset disabled={funding !== "loan"} className="contents [&:disabled_.input]:cursor-not-allowed [&:disabled_.input]:opacity-50 [&:disabled_label]:opacity-50">
            <div>
              <label className="label">สัญญายืมเงิน เลขที่ (ถ้ายืม)</label>
              <input
                name="loan_contract_no"
                list="proc-loan-contracts"
                defaultValue={request?.loan_contract_no ?? ""}
                onChange={(e) => {
                  const loan = lookups.loans.find((l) => l.doc_no === e.target.value.trim());
                  if (loan) setLoanDate(loan.request_date);
                }}
                placeholder="เลือกจากเมนูสัญญายืมเงิน หรือพิมพ์เอง"
                className="input w-full"
              />
              <datalist id="proc-loan-contracts">
                {lookups.loans.map((l) => (
                  <option key={l.doc_no} value={l.doc_no}>
                    {`${l.borrower_name} · ${l.amount.toLocaleString("th-TH")} บาท`}
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="label">ลงวันที่ (สัญญายืม)</label>
              <ThaiDatePicker name="loan_date" value={loanDate} onChange={setLoanDate} />
            </div>
            </fieldset>
          </fieldset>
        ) : (
          <>
        <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-navy-800">{terms.party} / การส่งมอบ</legend>
          <div className="sm:col-span-2">
            <label className="label">{terms.party} (ร้านค้า)</label>
            <VendorField
              name="vendor_id"
              value={primaryVendorId}
              onVendorCreated={onVendorsChanged}
              onChange={(v, created) => {
                setPrimaryVendorId(v);
                onVendorChange(v, created);
              }}
              options={lookups.vendors.map((v) => ({ value: v.id, label: v.name }))}
              placeholder={`-- เลือกจากรายชื่อร้านค้า/ผู้ขาย (พิมพ์ค้นหาได้) --`}
              searchPlaceholder={`พิมพ์ชื่อ${terms.party}หรือร้านค้าเพื่อค้นหา...`}
            />
            <p className="mt-1 text-xs text-slate-500">ไม่มีร้านที่ต้องการ กด “+ เพิ่มร้านค้าใหม่” เพื่อเพิ่มและเลือกจากในฟอร์มนี้ได้เลย</p>
          </div>
          <div>
            <label className="label">
              ครบกำหนดส่งมอบ <span className="text-red-600">*</span>
            </label>
            <ThaiDatePicker name="delivery_date" value={deliveryDate} onChange={(iso) => setDeliveryDate(iso)} />
            {days != null && <p className="mt-1 text-xs text-slate-500">กำหนดส่งมอบภายใน {days} วัน</p>}
          </div>
          <div>
            <label className="label">ค่าปรับต่อวัน (ร้อยละ)</label>
            <input type="number" inputMode="decimal" step="0.01" min="0" name="penalty_rate" defaultValue={request?.penalty_rate ?? terms.penalty} className="input w-full text-right" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">ผู้ลงนามใบสั่ง{type}</label>
            <select name="order_signer" defaultValue={request?.order_signer ?? "head"} className="input w-full">
              <option value="head">หัวหน้าเจ้าหน้าที่</option>
              <option value="director">ผู้อำนวยการโรงเรียน</option>
            </select>
          </div>
          <div>
            <label className="label">ผู้ตรวจรับพัสดุ</label>
            <input
              name="inspector_name"
              list={`proc-teachers-${type}`}
              defaultValue={request?.inspector_name ?? ""}
              onChange={(e) => {
                const pos = lookups.positions[e.target.value.trim()];
                if (pos) setInspectorPosition(pos);
              }}
              className="input w-full"
            />
            <datalist id={`proc-teachers-${type}`}>
              {lookups.teachers.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="label">ตำแหน่งผู้ตรวจรับ</label>
            <select name="inspector_position" value={inspectorPosition} onChange={(e) => setInspectorPosition(e.target.value)} className="input w-full">
              <option value="">-- เลือกตำแหน่ง --</option>
              {inspectorPosition && !POSITIONS.includes(inspectorPosition) && <option value={inspectorPosition}>{inspectorPosition}</option>}
              {POSITIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </fieldset>

        <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-semibold text-navy-800">วันที่แต่ละขั้นตอน</legend>
          <p className="text-xs text-slate-500 sm:col-span-2">ไม่บังคับ — กรอกเมื่อถึงขั้นนั้น ถ้าเว้นว่าง เอกสารจะใช้วันที่บันทึกข้อความ · ส่งมอบช้ากว่าวันครบกำหนด ระบบคำนวณค่าปรับในใบตรวจรับให้อัตโนมัติ</p>
          <div>
            <label className="label">วันสั่ง{type} (ลงนามใบสั่ง{type})</label>
            <ThaiDatePicker name="order_date" defaultValue={request?.order_date ?? null} />
          </div>
          <div>
            <label className="label">วันส่งมอบ{type === "จ้าง" ? "งาน" : "พัสดุ"}</label>
            <ThaiDatePicker name="delivered_date" defaultValue={request?.delivered_date ?? null} />
          </div>
          <div>
            <label className="label">วันตรวจรับ</label>
            <ThaiDatePicker name="inspected_date" defaultValue={request?.inspected_date ?? null} />
          </div>
          <div>
            <label className="label">วันรายงานผลการตรวจรับ / ขอเบิกจ่าย</label>
            <ThaiDatePicker name="report_date" defaultValue={request?.report_date ?? null} />
          </div>
        </fieldset>

          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-sm text-slate-600">
            วงเงินที่ขอ{type} <span className="text-base font-semibold text-slate-900">{formatBaht(total)}</span> บาท
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => modalRef.current?.close()} className="btn-secondary">
              ยกเลิก
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "กำลังบันทึก..." : "บันทึก"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

type ExtraVendorRow = { key: string; vendorId: string; receiptType: string; receiptBook: string; receiptNo: string; receiptDate: string | null; amount: string };
type MoreReceiptRow = { key: string; vendorSeq: number; receiptType: string; receiptBook: string; receiptNo: string; receiptDate: string | null; amount: string };

function vendorItemsTotal(items: ItemRow[], seq: number) {
  return items.filter((r) => r.name.trim() && Number(r.vendorSeq || 1) === seq).reduce((s, r) => s + (parseFloat(r.qty) || 0) * (parseFloat(r.unitPrice) || 0), 0);
}

/** ใบเสร็จเพิ่มเติมของร้านหนึ่ง (ร้านเดียวออกหลายใบ) — ใบแรกกรอกในช่องปกติของร้าน ใบที่ 2 ขึ้นไปกรอกที่นี่ */
function MoreReceiptsEditor({
  vendorSeq,
  vendorName,
  rows,
  setRows,
  firstAmount,
  setFirstAmount,
  vendorTotal,
}: {
  vendorSeq: number;
  vendorName: string;
  rows: MoreReceiptRow[];
  setRows: React.Dispatch<React.SetStateAction<MoreReceiptRow[]>>;
  firstAmount: string;
  setFirstAmount: (v: string) => void;
  vendorTotal: number;
}) {
  const mine = rows.filter((r) => r.vendorSeq === vendorSeq);
  const sum = (Number(firstAmount) || 0) + mine.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const patch = (key: string, p: Partial<MoreReceiptRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  return (
    <div className="space-y-2 rounded-md border border-dashed border-slate-300 bg-white p-3 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">ร้านนี้ออกใบเสร็จหลายใบ?{vendorName ? ` (${vendorName})` : ""}</span>
        <button
          type="button"
          onClick={() => setRows((rs) => [...rs, { key: `m${Date.now()}${rs.length}`, vendorSeq, receiptType: "ใบเสร็จรับเงิน", receiptBook: "", receiptNo: "", receiptDate: null, amount: "" }])}
          className="btn-secondary btn-sm"
        >
          + เพิ่มใบเสร็จของร้านนี้
        </button>
      </div>
      {mine.length > 0 && (
        <>
          <div>
            <label className="label">จำนวนเงินของใบเสร็จใบที่ 1 (บาท)</label>
            <input type="number" min="0" step="0.01" value={firstAmount} onChange={(e) => setFirstAmount(e.target.value)} className="input w-full sm:w-56" />
          </div>
          {mine.map((m, i) => (
            <div key={m.key} className="grid grid-cols-1 gap-2 rounded-md border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2">
              <div className="flex items-center justify-between sm:col-span-2">
                <span className="text-sm font-medium text-slate-700">ใบเสร็จใบที่ {i + 2}</span>
                <button type="button" onClick={() => setRows((rs) => rs.filter((r) => r.key !== m.key))} className="btn-danger btn-sm">
                  ลบใบนี้
                </button>
              </div>
              <div>
                <label className="label">หลักฐานการรับเงิน</label>
                <select value={m.receiptType} onChange={(e) => patch(m.key, { receiptType: e.target.value })} className="input w-full">
                  {[...new Set([m.receiptType, ...RECEIPT_TYPES])].map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">ลงวันที่ (หลักฐาน)</label>
                <ThaiDatePicker value={m.receiptDate} onChange={(iso) => patch(m.key, { receiptDate: iso })} />
              </div>
              <div>
                <label className="label">เล่มที่</label>
                <input value={m.receiptBook} onChange={(e) => patch(m.key, { receiptBook: e.target.value })} className="input w-full" />
              </div>
              <div>
                <label className="label">เลขที่</label>
                <input value={m.receiptNo} onChange={(e) => patch(m.key, { receiptNo: e.target.value })} className="input w-full" />
              </div>
              <div>
                <label className="label">จำนวนเงิน (บาท)</label>
                <input type="number" min="0" step="0.01" value={m.amount} onChange={(e) => patch(m.key, { amount: e.target.value })} className="input w-full" />
              </div>
            </div>
          ))}
          <p className={`text-xs ${Math.abs(sum - vendorTotal) < 0.005 ? "text-emerald-700" : "text-amber-700"}`}>
            รวมทุกใบเสร็จของร้านนี้ {formatBaht(sum)} บาท · ยอดรายการของร้านนี้ (ก่อนส่วนลด/ภาษีรวม) {formatBaht(vendorTotal)} บาท
            {Math.abs(sum - vendorTotal) < 0.005 ? " — ตรงกัน" : " — ยังไม่ตรงกัน ตรวจสอบอีกครั้ง"}
          </p>
        </>
      )}
      {mine.length === 0 && <p className="text-xs text-slate-500">ถ้าร้านนี้ออกใบเสร็จหลายใบ กดปุ่มด้านบน — ใบติดใบเสร็จรับเงินในชุดเอกสารจะพิมพ์ครบทุกใบ ใบละหน้า</p>}
    </div>
  );
}

const PAGE_SIZE = 20;
const W804_LIMIT = 50000;

const NO_PHOTO_BADGE = (
  <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
    ยังไม่ได้อัพรูปอ้างอิง
  </span>
);

/** รายละเอียดรายการ — โหลดตารางรายการเมื่อเปิด */
function DetailModal({ type, request: r }: { type: ProcurementType; request: Request }) {
  const [items, setItems] = useState<{ name: string | null; qty: number | null; unit: string | null; unit_price: number | null; total: number | null }[] | null>(null);
  const [photos, setPhotos] = useState<ProcurementPhoto[] | null>(null);
  function load() {
    if (!photos) loadProcurementPhotos(r.id).then(setPhotos);
    if (items) return;
    createClient()
      .from("proc_purchase_items")
      .select("name, qty, unit, unit_price, total")
      .eq("purchase_request_id", r.id)
      .order("seq")
      .then(({ data }) => setItems(data ?? []));
  }
  const isW804 = r.method === "w804";
  const w804Rows: [string, string][] = [
    ["ร้านค้า / ผู้ขาย", r.proc_vendors?.name ?? "-"],
    ["หลักฐานการรับเงิน", [r.receipt_type || "ใบเสร็จรับเงิน", r.receipt_book && `เล่มที่ ${r.receipt_book}`, r.receipt_no && `เลขที่ ${r.receipt_no}`, r.receipt_date && `ลงวันที่ ${formatThaiDate(r.receipt_date)}`].filter(Boolean).join(" ") || "-"],
    ["วันที่ได้รับมอบพัสดุ", r.delivered_date ? formatThaiDate(r.delivered_date) : "-"],
    ["ชำระเงินโดย", r.funding === "loan" ? `เงินยืม${r.loan_contract_no ? ` สัญญาเลขที่ ${r.loan_contract_no}` : ""}${r.loan_date ? ` ลงวันที่ ${formatThaiDate(r.loan_date)}` : ""}` : "เงินสดสำรองจ่าย / ทดรองจ่าย"],
    ["ผู้รับผิดชอบจัดซื้อ", [r.inspector_name, r.inspector_position].filter(Boolean).join(" · ") || "-"],
    ["ผู้จัดทำคุณลักษณะเฉพาะ", r.spec_author || r.inspector_name || "-"],
    ["วันรายงานสรุปผล", r.report_date ? formatThaiDate(r.report_date) : "-"],
  ];
  const common: [string, string][] = [
    ["เลขที่", r.doc_no],
    ["วันที่บันทึกข้อความ", formatThaiDate(r.record_date)],
    [TERMS[type].item, r.item_name ?? "-"],
    ["เพื่อ", r.reason ?? "-"],
    ["กลุ่มสาระ/ฝ่าย", r.admin_group ?? "-"],
    ["หมายเหตุ (ทะเบียนคุม)", r.register_note || "-"],
    ["โครงการ", r.plan_projects?.name ?? "-"],
    ["กิจกรรม", r.plan_activities?.name ?? "-"],
    ["เลข e-GP", r.egp_no || "-"],
  ];
  const specific: [string, string][] = [
    [TERMS[type].party, r.proc_vendors?.name ?? "-"],
    [`วันสั่ง${type}`, r.order_date ? formatThaiDate(r.order_date) : "-"],
    ["ครบกำหนดส่งมอบ", formatThaiDate(r.delivery_date)],
    ["วันส่งมอบ", r.delivered_date ? formatThaiDate(r.delivered_date) : "-"],
    ["วันตรวจรับ", r.inspected_date ? formatThaiDate(r.inspected_date) : "-"],
    ["วันรายงานผล", r.report_date ? formatThaiDate(r.report_date) : "-"],
    ["ค่าปรับต่อวัน", r.penalty_rate != null ? `ร้อยละ ${r.penalty_rate}` : "-"],
    ["ผู้ตรวจรับพัสดุ", [r.inspector_name, r.inspector_position].filter(Boolean).join(" · ") || "-"],
    [`ผู้ลงนามใบสั่ง${type}`, r.order_signer === "director" ? "ผู้อำนวยการโรงเรียน" : "หัวหน้าเจ้าหน้าที่"],
  ];
  const rows: [string, string][] = [...common, ...(isW804 ? w804Rows : specific), [`วงเงินที่ขอ${type}`, `${formatBaht(Number(r.amount))} บาท`]]
  return (
    <Modal
      title={`รายงานขอ${type}${isW804 ? " (ว 804)" : ""} ${r.doc_no}`}
      wide
      lazy
      onOpenChange={(open) => open && load()}
      trigger={
        <span title="รายละเอียด" className="btn-secondary btn-sm">
          <SearchIcon className="h-3.5 w-3.5" />
          <span className="btn-label">รายละเอียด</span>
        </span>
      }
    >
      <dl className="divide-y divide-slate-100 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3 sm:gap-3">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-slate-900 sm:col-span-2">{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mb-2 mt-4 text-sm font-semibold text-navy-800">รูปอ้างอิง</h3>
      {photos === null ? <p className="text-sm text-slate-500">กำลังโหลด...</p> : <PhotoGroups photos={photos} />}
      <h3 className="mb-2 mt-4 text-sm font-semibold text-navy-800">รายการ</h3>
      {items === null ? (
        <p className="text-sm text-slate-500">กำลังโหลด...</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">ไม่มีรายการ</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-2 py-2">ที่</th>
                <th className="px-2 py-2 text-left">รายการ</th>
                <th className="px-2 py-2 text-right">จำนวน</th>
                <th className="px-2 py-2 text-right">ราคา/หน่วย</th>
                <th className="px-2 py-2 text-right">จำนวนเงิน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it, i) => (
                <tr key={i}>
                  <td className="px-2 py-1 text-center text-slate-400">{i + 1}</td>
                  <td className="px-2 py-1">{it.name}</td>
                  <td className="px-2 py-1 text-right">
                    {it.qty ?? "-"} {it.unit ?? ""}
                  </td>
                  <td className="px-2 py-1 text-right">{it.unit_price != null ? formatBaht(Number(it.unit_price)) : "-"}</td>
                  <td className="px-2 py-1 text-right">{it.total != null ? formatBaht(Number(it.total)) : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

/** เลือกพิมพ์แยกทีละแผ่น */
function SheetsModal({ type, request, approved, issued }: { type: ProcurementType; request: Request; approved: boolean; issued: boolean }) {
  const hasMaterial = request.proc_purchase_items.some((i) => i.item_class === "material");
  const sheets = procurementSheets(type, request.method === "w804", request.proc_purchase_items.length, hasMaterial);
  // ใบเบิกพัสดุ (แผ่นสุดท้าย) พิมพ์ได้เมื่อเบิกวัสดุที่เมนูบัญชีวัสดุแล้ว — ยังไม่เบิก = ไม่นับในพิมพ์ทั้งชุด
  const printable = sheets.filter((x) => x.key !== "requisition" || issued);
  return (
    <Modal
      title={`พิมพ์เอกสาร — ${request.doc_no}`}
      lazy
      trigger={
        <span title="พิมพ์" className="btn-secondary btn-sm">
          <PrinterIcon className="h-3.5 w-3.5" />
          <span className="btn-label">พิมพ์</span>
        </span>
      }
    >
      <div className="grid gap-2">
        {!approved && (
          <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            บันทึกขออนุมัติยังไม่อนุมัติ — พิมพ์ได้เฉพาะแผ่นที่ 1 (บันทึกขอ) แผ่นถัดไปพิมพ์ได้เมื่อผู้อำนวยการอนุมัติแล้ว
          </p>
        )}
        {approved && (
        <a href={pdfHref(request.id)} target="_blank" rel="noopener" className="btn-primary justify-center">
          <PrinterIcon className="h-4 w-4" />
          พิมพ์ทั้งชุด ({printable.length} แผ่น)
        </a>
        )}
        <p className="mt-2 text-sm font-medium text-slate-600">หรือเลือกพิมพ์แยกแผ่น</p>
        {sheets.map((s) =>
          s.key === "requisition" && !issued ? (
            <div key={s.no} className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
              <div className="flex items-center gap-2 opacity-60">
                <PrinterIcon className="h-4 w-4" />
                แผ่นที่ {s.no} · {s.label}
              </div>
              <p className="mt-1">
                ยังไม่ได้เบิกวัสดุ — ทำรายการที่เมนู{" "}
                <Link href="/supplies/stock" className="font-semibold underline">
                  บัญชีวัสดุ
                </Link>{" "}
                (ดึงจากรายการจัดซื้อ) ก่อน จึงพิมพ์ใบเบิกได้
              </p>
            </div>
          ) : !approved && s.no !== 1 ? (
            <span key={s.no} className="btn-secondary justify-start cursor-not-allowed opacity-50" title="รอบันทึกขออนุมัติได้รับอนุมัติ">
              <PrinterIcon className="h-4 w-4" />
              แผ่นที่ {s.no} · {s.label} (รออนุมัติ)
            </span>
          ) : s.key === "payment_receipt" ? (
          // ใบสำคัญรับเงิน: เลือกพิมพ์ยอดเต็ม หรือแบบหักภาษี ณ ที่จ่าย/ค่าปรับ (ยอดสุทธิ ตรงกับใบเบิกจ่าย)
          <div key={s.no} className="grid gap-1 rounded-md border border-slate-200 p-2">
            <span className="text-sm text-slate-700">
              แผ่นที่ {s.no} · {s.label}
            </span>
            <div className="grid gap-2 sm:grid-cols-2">
              <a href={pdfHref(request.id, s.no)} target="_blank" rel="noopener" className="btn-secondary justify-start">
                <PrinterIcon className="h-4 w-4" />
                ยอดเต็ม (ไม่หักภาษี)
              </a>
              <a href={pdfHref(request.id, s.no, true)} target="_blank" rel="noopener" className="btn-secondary justify-start">
                <PrinterIcon className="h-4 w-4" />
                หักภาษี ณ ที่จ่าย (ยอดสุทธิ)
              </a>
            </div>
            <p className="text-xs text-slate-500">แบบหักภาษีจะหักค่าปรับ (ถ้ามี) ด้วย ให้ยอดตรงกับใบเบิกจ่าย · ร้านที่ยังไม่ระบุประเภทผู้รับเงินและยอด 500–9,999 บาท ระบบคำนวณภาษีให้ไม่ได้ — ตั้งประเภทที่หน้าข้อมูลผู้ขาย/ผู้รับจ้างก่อน</p>
          </div>
          ) : (
          <a key={s.no} href={pdfHref(request.id, s.no)} target="_blank" rel="noopener" className="btn-secondary justify-start">
            <PrinterIcon className="h-4 w-4" />
            แผ่นที่ {s.no} · {s.label}
          </a>
          ),
        )}
      </div>
    </Modal>
  );
}

export function ProcurementList({ type, title, subtitle, w804 = false }: { type: ProcurementType; title: string; subtitle: string; w804?: boolean }) {
  const method = w804 ? "w804" : "specific";
  const { isAdmin, isProcStaff } = useAuth();
  const [requests, setRequests] = useState<Request[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [lookups, setLookups] = useState<Lookups>({ projects: [], activities: [], groups: [], vendors: [], teachers: [], positions: {}, approvals: [], loans: [] });
  const [itemSuggestions, setItemSuggestions] = useState<ItemSuggestions | null>(null);
  // รายการจัดซื้อที่ออกใบเบิกวัสดุแล้ว (บัญชีวัสดุ)
  const [issuedIds, setIssuedIds] = useState<Set<string>>(new Set());
  const [fiscalYear, setFiscalYear] = useState<number | null>(null);
  const [allDocNos, setAllDocNos] = useState<string[]>([]);
  const [numberFormats, setNumberFormats] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    const supabase = createClient();
    const { data: years } = await supabase.from("plan_budget_years").select("id, is_open, year").order("year", { ascending: false });
    const currentYear = years?.find((y) => y.is_open) ?? years?.[0] ?? null;
    setFiscalYear(currentYear?.year ?? null);
    supabase
      .from("proc_stock_requisitions")
      .select("source_id")
      .eq("source_type", "purchase")
      .then(({ data }) => setIssuedIds(new Set((data ?? []).map((r) => r.source_id).filter((x): x is string => !!x))));
    // แสดงเฉพาะรายการของปีงบประมาณปัจจุบันที่ตั้งไว้ (1 ต.ค. – 30 ก.ย.)
    let listQuery = supabase
      .from("proc_purchase_requests")
      .select(
        "id, doc_no, record_date, delivery_date, order_date, delivered_date, inspected_date, report_date, admin_group, register_note, project_id, activity_id, approval_id, item_name, reason, vendor_id, inspector_name, inspector_position, penalty_rate, order_signer, egp_no, method, receipt_type, receipt_book, receipt_no, receipt_date, funding, loan_contract_no, loan_date, spec_author, amount, vat_type, discount, plan_projects(name), plan_activities(name), proc_vendors(name), proc_purchase_photos(id), proc_purchase_items(id, item_class), proc_approvals(status)",
      )
      .eq("doc_type", type)
      .eq("method", method);
    if (currentYear) {
      const ce = currentYear.year - 543;
      listQuery = listQuery.gte("record_date", `${ce - 1}-10-01`).lte("record_date", `${ce}-09-30`);
    }
    let approvalQuery = supabase
      .from("proc_approvals")
      .select("id, doc_number, subject, activity_name, department, project_id, requested_amount, status")
      .neq("status", "ไม่อนุมัติ");
    if (currentYear) {
      const ce = currentYear.year - 543;
      approvalQuery = approvalQuery.gte("doc_date", `${ce - 1}-10-01`).lte("doc_date", `${ce}-09-30`);
    }
    const [
      { data, error },
      { data: nos },
      { data: projects },
      { data: activities },
      { data: groups },
      { data: vendors },
      { data: teachers },
      { data: positions },
      { data: approvals },
      usage,
      { data: loans },
    ] = await Promise.all([
      listQuery.order("record_date", { ascending: false }).order("created_at", { ascending: false }),
      // ว 804 เป็นงานซื้อ — นับเลขที่ต่อเนื่องร่วมกับงานซื้อปกติ (งานจ้างนับแยก)
      supabase.from("proc_purchase_requests").select("doc_no").eq("doc_type", type),
      currentYear
        ? supabase.from("plan_projects").select("id, name").eq("budget_year_id", currentYear.id).order("sort_order")
        : Promise.resolve({ data: [] as Option[] }),
      supabase.from("plan_activities").select("id, name, project_id").order("sort_order"),
      supabase.from("plan_admin_groups").select("id, name").eq("is_active", true).order("sort_order"),
      supabase.from("proc_vendors").select("id, name, vat_registered").order("name"),
      supabase.from("plan_teachers").select("name").eq("is_active", true).order("sort_order"),
      supabase.from("proc_teacher_positions").select("teacher_name, position"),
      approvalQuery.order("doc_date", { ascending: false }),
      approvalUsage(supabase),
      supabase.from("proc_loan_contracts").select("doc_no, request_date, borrower_name, amount").not("doc_no", "is", null).order("request_date", { ascending: false }),
    ]);
    const usedBy = usage;
    setError(error?.message ?? null);
    setRequests((data as unknown as Request[]) ?? []);
    setAllDocNos((nos ?? []).map((r) => r.doc_no));
    const { data: formats } = await supabase.from("proc_app_settings").select("key, value").in("key", DOC_NUMBER_KINDS.map((k) => k.key));
    setNumberFormats(Object.fromEntries((formats ?? []).map((f) => [f.key, f.value ?? ""])));
    setLookups({
      projects: projects ?? [],
      activities: (activities as Activity[]) ?? [],
      groups: groups ?? [],
      vendors: vendors ?? [],
      teachers: (teachers ?? []).map((t) => t.name),
      positions: Object.fromEntries((positions ?? []).map((p) => [p.teacher_name, p.position])),
      approvals: (approvals ?? []).map((a) => ({ ...a, requested_amount: Number(a.requested_amount), used: usedBy.get(a.id) ?? 0 })),
      loans: (loans ?? []).map((l) => ({ doc_no: l.doc_no!, request_date: l.request_date, borrower_name: l.borrower_name, amount: Number(l.amount) })),
    });
  }, [type, method]);

  // เพิ่มร้านค้าใหม่จากในฟอร์ม → โหลดเฉพาะรายชื่อร้านค้าใหม่ (ไม่รีโหลดทั้งหน้า ไม่กระทบข้อมูลที่กำลังกรอก)
  const refreshVendors = useCallback(async () => {
    const { data } = await createClient().from("proc_vendors").select("id, name, vat_registered").order("name");
    setLookups((l) => ({ ...l, vendors: data ?? l.vendors }));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const supabase = createClient();
    Promise.all([loadItemSuggestions(supabase), loadUnitSuggestions(supabase)]).then(([items, units]) =>
      setItemSuggestions({ names: items.names, units, defaults: items.defaults }),
    );
  }, [reload]);

  // เลขที่ถัดไป <ลำดับที่>/<ปีงบประมาณ> — งานซื้อและงานจ้างนับลำดับแยกกัน (แก้เองได้)
  const nextDocNo = useMemo(() => nextDocNumber(docNumberTemplate(docNumberKind(type), numberFormats), fiscalYear, allDocNos), [allDocNos, fiscalYear, numberFormats, type]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!requests || !q) return requests ?? [];
    return requests.filter((r) => [r.doc_no, r.item_name, r.proc_vendors?.name, r.plan_projects?.name].some((v) => v?.toLowerCase().includes(q)));
  }, [requests, query]);
  const total = filtered.reduce((s, r) => s + Number(r.amount), 0);
  // แสดงทีละ PAGE_SIZE รายการ กด "โหลดเพิ่ม" เพื่อดูต่อ (เปลี่ยนคำค้นแล้วเริ่มนับใหม่)
  const [shown, setShown] = useState(PAGE_SIZE);
  const visible = filtered.slice(0, shown);

  async function handleDelete(r: Request) {
    const ok = await confirmDelete({ title: `ลบรายงานขอ${type} ${r.doc_no}?`, text: r.item_name ?? "" });
    if (!ok) return;
    const res = await deleteProcurement(r.id);
    if (res.error) {
      await toastError(res.error);
      return;
    }
    await toastSuccess("ลบเรียบร้อยแล้ว");
    reload();
  }

  const approvedOf = (r: Request) => r.proc_approvals?.status === "อนุมัติ";

  function actions(r: Request) {
    return (
      <div className="flex flex-wrap items-center gap-2 [td_&]:flex-nowrap [td_&]:justify-end [td_&]:gap-1">
        <DetailModal type={type} request={r} />
        <ProcurementPhotosButton requestId={r.id} count={r.proc_purchase_photos?.length ?? 0} canEdit={isProcStaff} onChanged={reload} />
        {!approvedOf(r) && <span className="badge-amber !text-sm whitespace-nowrap">บันทึกขออนุมัติยังไม่อนุมัติ</span>}
        <SheetsModal type={type} request={r} approved={approvedOf(r)} issued={issuedIds.has(r.id)} />
        {isProcStaff && (
          <ProcurementModal type={type} w804={w804} request={r} lookups={lookups} onVendorsChanged={refreshVendors} itemSuggestions={itemSuggestions} suggestedNo="" onSaved={reload} />
        )}
        {isAdmin && (
          <button type="button" onClick={() => handleDelete(r)} title="ลบ" className="btn-danger btn-sm">
            <TrashIcon className="h-3.5 w-3.5" />
            <span className="btn-label">ลบ</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <Link href="/supplies/procurement" className="back-link mb-2">
            <ChevronLeftIcon className="h-4 w-4" />
            การจัดซื้อจัดจ้าง
          </Link>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">
            {subtitle}
            {fiscalYear ? ` · ปีงบประมาณ ${fiscalYear}` : ""}
          </p>
        </div>
        {isProcStaff && (
          <ProcurementModal type={type} w804={w804} request={null} lookups={lookups} onVendorsChanged={refreshVendors} itemSuggestions={itemSuggestions} suggestedNo={nextDocNo} onSaved={reload} />
        )}
      </div>

      {requests === null ? (
        <PageLoadingSkeleton />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(e) => {
                  setQuery(e.target.value);
                  setShown(PAGE_SIZE);
                }}
                placeholder={`ค้นหาเลขที่ รายการ ${TERMS[type].party} โครงการ`} className="input w-full pl-9" />
            </div>
            <p className="text-sm text-slate-500">
              {filtered.length} รายการ · รวม <span className="font-semibold text-slate-800">{formatBaht(total)}</span> บาท
            </p>
          </div>

          <div className="table-shell @container">
            {error && <p className="p-4 text-sm text-red-600">โหลดข้อมูลไม่สำเร็จ: {error}</p>}

            {/* พื้นที่แคบ: การ์ด */}
            <div className="divide-y divide-slate-100 @min-[56rem]:hidden">
              {visible.map((r) => (
                <div key={r.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{r.doc_no}</span>
                    <span className="text-sm text-slate-700">{r.item_name}</span>
                    {!r.proc_purchase_photos?.length && NO_PHOTO_BADGE}
                  </div>
                  <p className="mt-0.5 text-sm text-slate-700">{r.proc_vendors?.name ?? `ยังไม่ระบุ${TERMS[type].party}`}</p>
                  <p className="text-xs text-slate-500">{r.plan_projects?.name ?? "ไม่ระบุโครงการ"}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    บันทึก {formatThaiDate(r.record_date)} · ส่งมอบ {formatThaiDate(r.delivery_date)}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{formatBaht(Number(r.amount))} บาท</p>
                  <div className="mt-2">{actions(r)}</div>
                </div>
              ))}
              {filtered.length === 0 && <p className="table-empty">{query ? "ไม่พบรายการที่ค้นหา" : "ยังไม่มีข้อมูล"}</p>}
            </div>

            {/* พื้นที่กว้าง: ตาราง */}
            <table className="hidden table-base w-full min-w-0 @min-[56rem]:table [&_td]:px-3 [&_th]:px-3">
              <thead>
                <tr>
                  <th>เลขที่</th>
                  <th>วันที่บันทึก</th>
                  <th>รายการ</th>
                  <th>{TERMS[type].party}</th>
                  <th className="text-right">จำนวนเงิน</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium text-slate-900">{r.doc_no}</td>
                    <td>{formatThaiDate(r.record_date)}</td>
                    <td>
                      <div>{r.item_name}</div>
                      {!r.proc_purchase_photos?.length && <div className="mt-1 [&>span]:text-sm">{NO_PHOTO_BADGE}</div>}
                      <div className="text-sm text-slate-500">{r.plan_projects?.name ?? ""}</div>
                    </td>
                    <td>{r.proc_vendors?.name ?? "-"}</td>
                    <td className="text-right font-semibold text-slate-900">{formatBaht(Number(r.amount))}</td>
                    {/* จอกว้าง: ปุ่มเหลือแค่ไอคอน (ชื่อปุ่มยังอยู่ให้โปรแกรมอ่านหน้าจอ + ขึ้น tooltip) ไม่ให้เบียดคอลัมน์ข้อมูล */}
                    <td className="whitespace-nowrap text-right [&_.btn-label]:sr-only [&_.btn-sm]:px-2">{actions(r)}</td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="table-empty">
                      {query ? "ไม่พบรายการที่ค้นหา" : "ยังไม่มีข้อมูล"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {filtered.length > shown && (
              <div className="border-t border-slate-100 p-3 text-center">
                <button type="button" onClick={() => setShown((n) => n + PAGE_SIZE)} className="btn-secondary">
                  โหลดเพิ่ม (แสดง {shown} จาก {filtered.length} รายการ)
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
