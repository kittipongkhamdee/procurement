"use client";

// รายละเอียดรอบตรวจสอบพัสดุประจำปี 1 รอบ — 3 แท็บ: ตรวจนับ / สรุปผลต่าง / รายงานสรุป
// สิทธิ์แก้ไขผลตรวจนับ (แท็บ "ตรวจนับ") เปิดให้ทั้งเจ้าหน้าที่พัสดุ (canManage) และผู้ตรวจสอบที่ได้รับ
// แต่งตั้งในรอบนี้ (isInspector) — RLS (asset_audit_items_write) เป็นด่านจริง ฝั่งนี้แค่ซ่อน/แสดงปุ่ม
// ให้สอดคล้องกัน ส่วนแท็บ "รายงานสรุป" (ส่งรายงาน/แก้ข้อเสนอแนะ) จำกัดเฉพาะ canManage เท่านั้น

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/AuthContext";
import { createClient } from "@/lib/supabase/client";
import { PageLoadingSkeleton } from "@/components/loading-skeleton";
import { Modal, type ModalHandle } from "@/components/modal";
import { errorMessage, toastError, toastSuccess, confirmDelete, confirmWarning } from "@/lib/swal";
import { AdminProxyPanel } from "@/components/admin-proxy-panel";
import { formatThaiDate } from "@/lib/thai";
import { buildExcelBuffer } from "@/lib/excel";
import { ArchiveIcon, BellIcon, CheckIcon, ChevronRightIcon, ExcelFileIcon, LightbulbIcon, PrinterIcon, UsersIcon } from "@/components/icons";
import { QrScanButton } from "../../asset-register/qr-scan-button";
import { AuditMemoDialog } from "./memo-dialog";
import {
  acknowledgeAuditReport,
  adminProxyAcknowledgeAudit,
  bulkConfirmAuditItems,
  bulkSetAuditResult,
  deleteAuditRound,
  reopenAuditRound,
  saveAuditReportNote,
  submitAuditReport,
  updateAuditItemResult,
} from "../actions";
import { thumbPathFor } from "@/lib/storage/asset-photo";

const ALL = "__all__";
const INSPECT_STATUS = {
  pending: "ยังไม่ตรวจ",
  match: "พบตรงบัญชี",
  diff: "พบสภาพต่างจากบัญชี",
  notFound: "ตรวจไม่พบ",
} as const;

type Round = {
  id: string;
  fiscal_year: number;
  appointment_doc_ref: string | null;
  appointment_date: string | null;
  start_date: string;
  due_date: string;
  status: string;
  report_note: string | null;
  submitted_at: string | null;
  deputy_acknowledged_at: string | null;
  acknowledged_at: string | null;
  /** แอดมินบันทึกการรับทราบแทน (ชื่อแอดมิน + เหตุผล) — null = ท่านกดเอง */
  deputy_ack_proxy: string | null;
  acknowledged_proxy: string | null;
};

type Inspector = { user_id: string; full_name_snapshot: string; role_in_committee: string | null };

type Condition = { id: string; name: string; badge_color: string };

type AuditItemRow = {
  id: string;
  item_id: string;
  book_condition_id: string;
  found: boolean | null;
  actual_condition_id: string | null;
  actual_location: string | null;
  note: string | null;
  // จาก asset_items (join ด้วย Map ฝั่ง client ตามแพทเทิร์น register-tab.tsx/summary-tab.tsx)
  name: string;
  asset_code: string | null;
  category_id: string | null;
  location: string;
  photo_path: string | null;
};

function inspectStatus(row: AuditItemRow): keyof typeof INSPECT_STATUS {
  if (row.found === null) return "pending";
  if (row.found === false) return "notFound";
  if (row.actual_condition_id !== row.book_condition_id) return "diff";
  return "match";
}

function statusBadge(status: string) {
  if (status === "submitted") return { cls: "badge-amber", label: "ส่งรายงานแล้ว" };
  if (status === "acknowledged_deputy") return { cls: "badge-amber", label: "รองผู้อำนวยการรับทราบแล้ว" };
  if (status === "acknowledged") return { cls: "badge-emerald", label: "รับทราบผลแล้ว" };
  if (status === "in_progress") return { cls: "badge-slate", label: "กำลังตรวจนับ" };
  return { cls: "badge-slate", label: "แบบร่าง" };
}

// รูปย่อทรัพย์สิน แสดงในการ์ดมือถือแท็บตรวจนับ (size="md" ค่าเริ่มต้น) และในคอลัมน์ตารางจอกว้าง
// (size="sm") ให้ผู้ตรวจนับเทียบรูปกับของจริงได้ง่ายขึ้นโดยไม่ต้องเปิดดูรายละเอียดทีละรายการ —
// placeholder ไอคอนกล่องถ้ายังไม่มีรูป (item ไม่ได้อัปโหลดรูปไว้)
function ItemThumbnail({
  photoPath,
  photoUrls,
  alt,
  size = "md",
}: {
  photoPath: string | null;
  photoUrls: Map<string, string>;
  alt: string;
  size?: "sm" | "md";
}) {
  const url = photoPath ? photoUrls.get(photoPath) : null;
  const sizeCls = size === "sm" ? "h-10 w-10" : "h-16 w-16";
  return (
    <div className={`${sizeCls} shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-slate-300">
          <ArchiveIcon className={size === "sm" ? "h-4 w-4" : "h-6 w-6"} />
        </div>
      )}
    </div>
  );
}

function ResultModal({
  row,
  roundId,
  conditions,
  conditionLookup,
  canEdit,
  onSaved,
  photoUrls,
}: {
  row: AuditItemRow;
  roundId: string;
  conditions: Condition[];
  conditionLookup: Map<string, Condition>;
  canEdit: boolean;
  onSaved: () => void;
  photoUrls: Map<string, string>;
}) {
  const photoUrl = row.photo_path ? photoUrls.get(row.photo_path) : null;
  const modalRef = useRef<ModalHandle>(null);
  const [found, setFound] = useState(row.found ?? true);
  const [submitting, setSubmitting] = useState(false);

  function handleOpen() {
    setFound(row.found ?? true);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("found", String(found));
    if (found) {
      const actualConditionId = String(formData.get("actual_condition_id") ?? "");
      const note = String(formData.get("note") ?? "").trim();
      if (actualConditionId !== row.book_condition_id && !note) {
        await toastError("กรุณาระบุหมายเหตุ/เหตุผล เมื่อสภาพที่พบต่างจากบัญชี");
        return;
      }
    } else if (!String(formData.get("note") ?? "").trim()) {
      await toastError("กรุณาระบุหมายเหตุ/เหตุผล เมื่อตรวจไม่พบรายการนี้");
      return;
    }
    setSubmitting(true);
    try {
      await updateAuditItemResult(row.id, roundId, formData);
      await toastSuccess("บันทึกผลตรวจนับเรียบร้อยแล้ว");
      modalRef.current?.close();
      onSaved();
    } catch (err) {
      await toastError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const st = inspectStatus(row);
  const stCls = st === "match" ? "badge-emerald" : st === "pending" ? "badge-slate" : st === "diff" ? "badge-amber" : "badge-red";

  return (
    <Modal
      ref={modalRef}
      trigger={<span onClick={handleOpen}>{canEdit ? "บันทึกผลตรวจนับ" : "ดูรายละเอียด"}</span>}
      triggerClassName="btn-secondary btn-sm"
      title={row.name}
    >
      <div>
        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- รูปจาก signed URL ชั่วคราว ไม่เหมาะกับ next/image ที่ต้อง whitelist โดเมน
          <img src={photoUrl} alt={row.name} loading="lazy" decoding="async" className="mb-3 max-h-56 w-full rounded-lg border border-slate-200 object-contain" />
        )}
        <p className="mb-3 text-sm text-slate-500">
          {row.asset_code ?? "ยังไม่ติดป้าย"} · {row.location} · สภาพตามบัญชี:{" "}
          <span className={`badge-${conditionLookup.get(row.book_condition_id)?.badge_color ?? "slate"}`}>
            {conditionLookup.get(row.book_condition_id)?.name ?? "-"}
          </span>{" "}
          <span className={stCls}>{INSPECT_STATUS[st]}</span>
        </p>
        {canEdit ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex gap-4">
              <label className="flex items-center gap-2">
                <input type="radio" checked={found} onChange={() => setFound(true)} />
                พบตัวจริง
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={!found} onChange={() => setFound(false)} />
                ตรวจไม่พบ
              </label>
            </div>
            {found && (
              <>
                <div>
                  <label className="label">สภาพที่พบจริง</label>
                  <select name="actual_condition_id" defaultValue={row.actual_condition_id ?? row.book_condition_id} className="input">
                    {conditions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">สถานที่พบจริง (ถ้าต่างจากทะเบียน)</label>
                  <input name="actual_location" defaultValue={row.actual_location ?? ""} className="input" />
                </div>
              </>
            )}
            <div>
              <label className="label">หมายเหตุ/เหตุผล {!found && <span className="text-red-600">*</span>}</label>
              <textarea name="note" defaultValue={row.note ?? ""} rows={2} className="input" />
            </div>
            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting ? "กำลังบันทึก..." : "บันทึกผลตรวจนับ"}
            </button>
          </form>
        ) : (
          <p className="text-sm text-slate-500">หมายเหตุ: {row.note ?? "-"}</p>
        )}
      </div>
    </Modal>
  );
}

// ช่องติ๊กเลือกรายการสำหรับบันทึกผลตรวจนับหลายรายการ
function RowCheck({ checked, onChange, label }: { checked: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      onClick={(e) => e.stopPropagation()}
      aria-label={label}
      className="h-4 w-4 shrink-0 cursor-pointer accent-navy-800"
    />
  );
}

type BulkResult = { mode: "match" } | { mode: "diff"; conditionId: string; note: string } | { mode: "notFound"; note: string };

// กล่องบันทึกผลตรวจนับให้ทุกรายการที่ติ๊กเลือก — พบตรงบัญชี / พบแต่สภาพต่างจากบัญชี / ตรวจไม่พบ
function BulkResultModal({
  count,
  conditions,
  saving,
  onSubmit,
}: {
  count: number;
  conditions: Condition[];
  saving: boolean;
  onSubmit: (result: BulkResult, close: () => void) => void;
}) {
  const modalRef = useRef<ModalHandle>(null);
  const [mode, setMode] = useState<BulkResult["mode"]>("match");
  const [conditionId, setConditionId] = useState("");
  const [note, setNote] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "diff" && !conditionId) {
      await toastError("กรุณาเลือกสภาพที่พบจริง");
      return;
    }
    if (mode !== "match" && !note.trim()) {
      await toastError(mode === "diff" ? "กรุณาระบุหมายเหตุ/เหตุผล เมื่อสภาพที่พบต่างจากบัญชี" : "กรุณาระบุหมายเหตุ/เหตุผล เมื่อตรวจไม่พบ");
      return;
    }
    const result: BulkResult = mode === "match" ? { mode } : mode === "diff" ? { mode, conditionId, note } : { mode, note };
    onSubmit(result, () => modalRef.current?.close());
  }

  return (
    <Modal
      ref={modalRef}
      trigger={<span>บันทึกผลที่เลือก ({count.toLocaleString("th-TH")})</span>}
      triggerClassName="btn-primary btn-sm"
      title={`บันทึกผลตรวจนับ ${count.toLocaleString("th-TH")} รายการที่เลือก`}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="space-y-2">
          <label className="flex items-center gap-2">
            <input type="radio" checked={mode === "match"} onChange={() => setMode("match")} />
            พบตรงบัญชี (สภาพที่พบ = สภาพตามบัญชีของแต่ละรายการ)
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={mode === "diff"} onChange={() => setMode("diff")} />
            พบแต่สภาพต่างจากบัญชี
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={mode === "notFound"} onChange={() => setMode("notFound")} />
            ตรวจไม่พบ
          </label>
        </div>
        {mode === "diff" && (
          <div>
            <label className="label">สภาพที่พบจริง (ใช้กับทุกรายการที่เลือก)</label>
            <select value={conditionId} onChange={(e) => setConditionId(e.target.value)} className="input">
              <option value="">— เลือกสภาพ —</option>
              {conditions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {mode !== "match" && (
          <div>
            <label className="label">
              หมายเหตุ/เหตุผล <span className="text-red-600">*</span>
            </label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input" />
          </div>
        )}
        <p className="text-xs text-slate-500">ผลที่บันทึกจะเขียนทับผลตรวจนับเดิมของรายการที่เลือก (ถ้ามี)</p>
        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? "กำลังบันทึก..." : "บันทึกผลตรวจนับ"}
        </button>
      </form>
    </Modal>
  );
}

// ตารางตรวจนับแบบจัดกลุ่มตาม "ชื่อทรัพย์สิน" — ใช้เมื่อกรองสถานที่แล้ว เพราะรายการซ้ำชนิดเดียวกันจำนวน
// มาก (เช่น โต๊ะนักเรียน 30 ตัวในห้องเดียวกัน) ไม่ควรแสดงเป็น 30 แถวแยกกันเมื่อดูทีละสถานที่ — พับกลุ่ม
// ไว้เป็นแถวเดียว (จำนวน + สรุปผลตรวจนับ) กดแถวเพื่อกางดู/แก้ไขผลตรวจนับรายชิ้นได้ตามเดิม
function GroupedItemsTable({
  rows,
  conditions,
  conditionLookup,
  canEditResults,
  roundId,
  onSaved,
  photoUrls,
  selected,
  onSelect,
}: {
  rows: AuditItemRow[];
  conditions: Condition[];
  conditionLookup: Map<string, Condition>;
  canEditResults: boolean;
  roundId: string;
  onSaved: () => void;
  photoUrls: Map<string, string>;
  selected: Set<string>;
  onSelect: (ids: string[], on: boolean) => void;
}) {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  function toggleGroup(name: string) {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  const groups = new Map<string, AuditItemRow[]>();
  for (const r of rows) {
    const list = groups.get(r.name) ?? [];
    list.push(r);
    groups.set(r.name, list);
  }
  const groupEntries = Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], "th"));

  return (
    <div className="table-shell">
      {/* มือถือ/จอแคบกว่า md: การ์ดกลุ่ม+รายการ แทนตารางกว้างที่เลื่อนดูยาก */}
      <div className="divide-y divide-slate-100 md:hidden">
        {groupEntries.map(([name, items], groupIndex) => {
          const isOpen = expandedGroups.has(name) || items.length === 1;
          const counts = {
            pending: items.filter((r) => inspectStatus(r) === "pending").length,
            match: items.filter((r) => inspectStatus(r) === "match").length,
            diff: items.filter((r) => inspectStatus(r) === "diff").length,
            notFound: items.filter((r) => inspectStatus(r) === "notFound").length,
          };
          return (
            <Fragment key={name}>
              {items.length > 1 && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleGroup(name)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleGroup(name);
                    }
                  }}
                  className="flex w-full cursor-pointer items-start justify-between gap-2 bg-slate-50/60 px-4 py-3 text-left"
                >
                  {canEditResults && (
                    <RowCheck
                      checked={items.every((r) => selected.has(r.id))}
                      onChange={(on) => onSelect(items.map((r) => r.id), on)}
                      label={`เลือกทั้งกลุ่ม ${name}`}
                    />
                  )}
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-400">#{groupIndex + 1}</span>
                      <span className="font-medium text-slate-900">{name}</span>
                      <span className="badge-slate">{items.length.toLocaleString("th-TH")} รายการ</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {counts.match > 0 && <span className="badge-emerald">{counts.match} ตรง</span>}
                      {counts.diff > 0 && <span className="badge-amber">{counts.diff} ต่าง</span>}
                      {counts.notFound > 0 && <span className="badge-red">{counts.notFound} ไม่พบ</span>}
                      {counts.pending > 0 && <span className="badge-slate">{counts.pending} ยังไม่ตรวจ</span>}
                    </div>
                  </div>
                  <ChevronRightIcon className={`mt-1 h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                </div>
              )}
              {isOpen &&
                items.map((r, itemIndex) => {
                  const st = inspectStatus(r);
                  const stCls = st === "match" ? "badge-emerald" : st === "pending" ? "badge-slate" : st === "diff" ? "badge-amber" : "badge-red";
                  const bookCondition = conditionLookup.get(r.book_condition_id);
                  return (
                    <div key={r.id} className={`flex items-start justify-between gap-3 px-4 py-3 ${items.length > 1 ? "bg-slate-50/30 pl-8" : ""}`}>
                      {canEditResults && <RowCheck checked={selected.has(r.id)} onChange={(on) => onSelect([r.id], on)} label={`เลือก ${r.asset_code ?? r.name}`} />}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs text-slate-400">
                            #{items.length > 1 ? `${groupIndex + 1}.${itemIndex + 1}` : groupIndex + 1}
                          </span>
                          <span className="font-medium text-slate-900">{items.length > 1 ? r.asset_code ?? "ยังไม่ติดป้าย" : r.name}</span>
                        </div>
                        {items.length === 1 && <p className="mt-0.5 text-xs text-slate-500">{r.asset_code ?? "ยังไม่ติดป้าย"}</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className={`badge-${bookCondition?.badge_color ?? "slate"}`}>{bookCondition?.name ?? "-"}</span>
                          <span className={stCls}>{INSPECT_STATUS[st]}</span>
                        </div>
                        <div className="mt-2">
                          <ResultModal row={r} roundId={roundId} conditions={conditions} conditionLookup={conditionLookup} canEdit={canEditResults} onSaved={onSaved} photoUrls={photoUrls} />
                        </div>
                      </div>
                      <ItemThumbnail photoPath={r.photo_path} photoUrls={photoUrls} alt={r.name} />
                    </div>
                  );
                })}
            </Fragment>
          );
        })}
        {groupEntries.length === 0 && <p className="table-empty">ไม่พบรายการที่ตรงกับตัวกรอง</p>}
      </div>

      {/* จอกว้าง md ขึ้นไป: ตาราง */}
      <table className="hidden table-base md:table">
        <thead>
          <tr>
            {canEditResults && <th className="w-10"></th>}
            <th className="w-14 text-center">ลำดับ</th>
            <th className="w-14"></th>
            <th>ชื่อทรัพย์สิน / รหัสครุภัณฑ์</th>
            <th className="text-center">สภาพตามบัญชี</th>
            <th className="text-center">ผลตรวจนับ</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {groupEntries.map(([name, items], groupIndex) => {
            const isOpen = expandedGroups.has(name) || items.length === 1;
            const counts = {
              pending: items.filter((r) => inspectStatus(r) === "pending").length,
              match: items.filter((r) => inspectStatus(r) === "match").length,
              diff: items.filter((r) => inspectStatus(r) === "diff").length,
              notFound: items.filter((r) => inspectStatus(r) === "notFound").length,
            };
            return (
              <Fragment key={name}>
                {items.length > 1 && (
                  <tr className="cursor-pointer bg-slate-50/60 hover:bg-slate-100" onClick={() => toggleGroup(name)}>
                    {canEditResults && (
                      <td className="text-center">
                        <RowCheck
                          checked={items.every((r) => selected.has(r.id))}
                          onChange={(on) => onSelect(items.map((r) => r.id), on)}
                          label={`เลือกทั้งกลุ่ม ${name}`}
                        />
                      </td>
                    )}
                    <td className="text-center tabular-nums text-slate-500">{groupIndex + 1}</td>
                    <td></td>
                    <td>
                      <span className="inline-flex items-center gap-2 font-medium text-slate-900">
                        <ChevronRightIcon className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                        {name}
                        <span className="badge-slate">{items.length.toLocaleString("th-TH")} รายการ</span>
                      </span>
                    </td>
                    <td className="text-center text-slate-400">-</td>
                    <td className="text-center">
                      <div className="flex flex-wrap justify-center gap-1">
                        {counts.match > 0 && <span className="badge-emerald">{counts.match} ตรง</span>}
                        {counts.diff > 0 && <span className="badge-amber">{counts.diff} ต่าง</span>}
                        {counts.notFound > 0 && <span className="badge-red">{counts.notFound} ไม่พบ</span>}
                        {counts.pending > 0 && <span className="badge-slate">{counts.pending} ยังไม่ตรวจ</span>}
                      </div>
                    </td>
                    <td></td>
                  </tr>
                )}
                {isOpen &&
                  items.map((r, itemIndex) => {
                    const st = inspectStatus(r);
                    const stCls = st === "match" ? "badge-emerald" : st === "pending" ? "badge-slate" : st === "diff" ? "badge-amber" : "badge-red";
                    const bookCondition = conditionLookup.get(r.book_condition_id);
                    return (
                      <tr key={r.id}>
                        {canEditResults && (
                          <td className="text-center">
                            <RowCheck checked={selected.has(r.id)} onChange={(on) => onSelect([r.id], on)} label={`เลือก ${r.asset_code ?? r.name}`} />
                          </td>
                        )}
                        <td className="text-center tabular-nums text-slate-500">
                          {items.length > 1 ? `${groupIndex + 1}.${itemIndex + 1}` : groupIndex + 1}
                        </td>
                        <td>
                          <ItemThumbnail photoPath={r.photo_path} photoUrls={photoUrls} alt={r.name} size="sm" />
                        </td>
                        <td className={items.length > 1 ? "pl-8 text-slate-600" : ""}>
                          {items.length > 1 ? r.asset_code ?? "ยังไม่ติดป้าย" : `${r.name} · ${r.asset_code ?? "ยังไม่ติดป้าย"}`}
                        </td>
                        <td className="text-center">
                          <span className={`badge-${bookCondition?.badge_color ?? "slate"}`}>{bookCondition?.name ?? "-"}</span>
                        </td>
                        <td className="text-center">
                          <span className={stCls}>{INSPECT_STATUS[st]}</span>
                        </td>
                        <td className="whitespace-nowrap text-right">
                          <ResultModal row={r} roundId={roundId} conditions={conditions} conditionLookup={conditionLookup} canEdit={canEditResults} onSaved={onSaved} photoUrls={photoUrls} />
                        </td>
                      </tr>
                    );
                  })}
              </Fragment>
            );
          })}
          {groupEntries.length === 0 && (
            <tr>
              <td colSpan={7} className="table-empty">
                ไม่พบรายการที่ตรงกับตัวกรอง
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// การ์ดพับ/กางได้ ใช้สำหรับหน้าสรุปข้อมูลของรองผู้อำนวยการ/ผู้อำนวยการ (ExecutiveOverview) —
// กางเฉพาะหัวข้อที่คลิก กันหน้ายาวเกินไปเมื่อมีทั้งตารางรายการและข้อเสนอแนะในหน้าเดียว
function AccordionSection({
  title,
  icon,
  badge,
  defaultOpen = false,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="card !p-0 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-800/10 text-navy-800">{icon}</span>
          <span className="font-semibold text-slate-900">{title}</span>
          {badge}
        </div>
        <ChevronRightIcon className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && <div className="border-t border-slate-100 px-5 py-4">{children}</div>}
    </div>
  );
}

function AuditProgressBar({ inspected, total }: { inspected: number; total: number }) {
  const pct = total > 0 ? Math.round((inspected / total) * 100) : 0;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500">
        <span>
          ตรวจนับแล้ว {inspected.toLocaleString("th-TH")} จาก {total.toLocaleString("th-TH")} รายการ
        </span>
        <span className="font-semibold text-slate-700">{pct}%</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-navy-800 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// สเต็ปเปอร์แสดงลำดับขั้นส่ง/รับทราบผล (ส่งรายงาน -> รองผู้อำนวยการรับทราบ -> ผู้อำนวยการรับทราบ)
// ให้ผู้บริหารเห็นภาพรวมว่าอยู่ขั้นไหนโดยไม่ต้องอ่านสถานะเป็นตัวหนังสือ
function AcknowledgeTimeline({ round }: { round: Round }) {
  const steps = [
    { label: "ส่งรายงานผลการตรวจสอบ", at: round.submitted_at },
    { label: "รองผู้อำนวยการรับทราบ", at: round.deputy_acknowledged_at, proxy: round.deputy_ack_proxy },
    { label: "ผู้อำนวยการรับทราบ", at: round.acknowledged_at, proxy: round.acknowledged_proxy },
  ];
  const currentIndex = steps.findIndex((s) => !s.at);

  return (
    <div>
      <div className="flex items-center">
        {steps.map((s, i) => {
          const done = !!s.at;
          const isCurrent = !done && i === currentIndex;
          return (
            <div key={s.label} className="contents">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                  done
                    ? "border-emerald-500 bg-emerald-500 text-white"
                    : isCurrent
                      ? "border-amber-400 bg-amber-50 text-amber-700"
                      : "border-slate-200 bg-slate-50 text-slate-400"
                }`}
              >
                {done ? <CheckIcon className="h-4 w-4" /> : i + 1}
              </span>
              {i < steps.length - 1 && (
                <div className={`mx-1 h-0.5 flex-1 ${done ? "bg-emerald-400" : "bg-slate-200"}`} />
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        {steps.map((s) => (
          <div key={s.label}>
            <p className={`text-xs font-medium ${s.at ? "text-emerald-700" : "text-slate-400"}`}>{s.label}</p>
            {s.at && <p className="text-[11px] text-slate-400">{formatThaiDate(s.at)}</p>}
            {"proxy" in s && s.proxy && <p className="text-[11px] text-amber-700">({s.proxy})</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** การ์ดสรุปผลตรวจนับ (ทั้งหมด/ตรงบัญชี/ต่างจากบัญชี/ไม่พบ) + แถบความคืบหน้า — ทุกคนที่เปิดรอบตรวจเห็นเหมือนกัน */
function AuditTotalsCards({ totals, inspectedCount }: { totals: { total: number; match: number; diff: number; notFound: number }; inspectedCount: number }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="stat-card" style={{ "--accent": "#1b4177" } as React.CSSProperties}>
          <p className="stat-label">รายการทั้งหมด</p>
          <p className="stat-value">{totals.total.toLocaleString("th-TH")}</p>
        </div>
        <div className="stat-card" style={{ "--accent": "#059669" } as React.CSSProperties}>
          <p className="stat-label">พบตรงบัญชี</p>
          <p className="stat-value">{totals.match.toLocaleString("th-TH")}</p>
        </div>
        <div className="stat-card" style={{ "--accent": "#d97706" } as React.CSSProperties}>
          <p className="stat-label">สภาพต่างจากบัญชี</p>
          <p className="stat-value">{totals.diff.toLocaleString("th-TH")}</p>
        </div>
        <div className="stat-card" style={{ "--accent": "#dc2626" } as React.CSSProperties}>
          <p className="stat-label">ตรวจไม่พบ</p>
          <p className="stat-value">{totals.notFound.toLocaleString("th-TH")}</p>
        </div>
      </div>
      <div className="card mt-4">
        <AuditProgressBar inspected={inspectedCount} total={totals.total} />
  </div>
    </>
  );
}

// หน้าสรุปข้อมูลสำหรับรองผู้อำนวยการ/ผู้อำนวยการ (ไม่ใช่เจ้าหน้าที่พัสดุ/ผู้ตรวจสอบ) — แทนที่หน้าแท็บ
// ตรวจนับแบบละเอียดที่ออกแบบมาสำหรับครู/เจ้าหน้าที่พัสดุ ด้วยภาพรวมสารสนเทศอ่านง่าย + การ์ดพับได้
// ให้กดดูรายละเอียดเพิ่มเติมทีละส่วน (คณะผู้ตรวจสอบ/รายการผลต่าง/ข้อเสนอแนะ) แทนการยัดทุกอย่างไว้
// หน้าเดียว
function ExecutiveOverview({
  round,
  inspectors,
  totals,
  inspectedCount,
  diffRows,
  conditionLookup,
  handleExportDiff,
  canAcknowledgeNow,
  acknowledgeRoleLabel,
  saving,
  handleAcknowledge,
}: {
  round: Round;
  inspectors: Inspector[];
  totals: { total: number; pending: number; match: number; diff: number; notFound: number };
  inspectedCount: number;
  diffRows: AuditItemRow[];
  conditionLookup: Map<string, Condition>;
  handleExportDiff: () => void;
  canAcknowledgeNow: boolean;
  acknowledgeRoleLabel: string;
  saving: boolean;
  handleAcknowledge: () => void;
}) {
  return (
    <div className="mt-6 space-y-6">
      {canAcknowledgeNow && (
        <div className="flex flex-col items-start gap-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100">
              <BellIcon className="h-5 w-5 text-amber-700" />
            </span>
            <div>
              <p className="font-semibold text-amber-900">รอการรับทราบจากท่าน</p>
              <p className="text-sm text-amber-700">รายงานผลการตรวจสอบพัสดุประจำปีนี้พร้อมให้{acknowledgeRoleLabel}รับทราบแล้ว</p>
            </div>
          </div>
          <button type="button" onClick={handleAcknowledge} disabled={saving} className="btn-primary w-full shrink-0 sm:w-auto">
            <CheckIcon className="h-4 w-4" />
            รับทราบผลการตรวจสอบ
          </button>
        </div>
      )}

      <div className="card">
        <div className="card-title">ความคืบหน้าการดำเนินการ</div>
        <AcknowledgeTimeline round={round} />
      </div>

      <div>
        <div className="mb-3 text-sm font-semibold text-slate-700">ภาพรวมผลตรวจนับ</div>
        <AuditTotalsCards totals={totals} inspectedCount={inspectedCount} />
      </div>

      <AccordionSection title="คณะผู้ตรวจสอบพัสดุ" icon={<UsersIcon className="h-4 w-4" />} defaultOpen>
        {inspectors.length > 0 ? (
          <ul className="space-y-1.5 text-sm text-slate-700">
            {inspectors.map((i) => (
              <li key={i.user_id}>
                {i.full_name_snapshot}
                {i.role_in_committee && <span className="text-slate-400"> — {i.role_in_committee}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">ยังไม่ได้ระบุคณะผู้ตรวจสอบ</p>
        )}
      </AccordionSection>

      <AccordionSection
        title="รายการที่มีผลต่างจากบัญชี"
        icon={<ArchiveIcon className="h-4 w-4" />}
        badge={diffRows.length > 0 ? <span className="badge-amber">{diffRows.length} รายการ</span> : <span className="badge-emerald">ไม่พบผลต่าง</span>}
      >
        {diffRows.length > 0 && (
          <div className="mb-3 flex justify-end">
            <button type="button" onClick={handleExportDiff} className="btn-secondary btn-sm">
              <ExcelFileIcon className="h-3.5 w-3.5" />
              ส่งออก Excel
            </button>
          </div>
        )}
        <div className="table-shell">
          <table className="table-base">
            <thead>
              <tr>
                <th>รหัสครุภัณฑ์</th>
                <th>ชื่อทรัพย์สิน</th>
                <th>สถานที่ตามทะเบียน</th>
                <th className="text-center">สภาพตามบัญชี</th>
                <th className="text-center">ผลตรวจนับ</th>
                <th>หมายเหตุ</th>
              </tr>
            </thead>
            <tbody>
              {diffRows.map((r) => {
                const st = inspectStatus(r);
                const bookCondition = conditionLookup.get(r.book_condition_id);
                return (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{r.asset_code ?? "ยังไม่ติดป้าย"}</td>
                    <td>{r.name}</td>
                    <td>{r.location}</td>
                    <td className="text-center">
                      <span className={`badge-${bookCondition?.badge_color ?? "slate"}`}>{bookCondition?.name ?? "-"}</span>
                    </td>
                    <td className="text-center">
                      <span className={st === "diff" ? "badge-amber" : "badge-red"}>{INSPECT_STATUS[st]}</span>
                    </td>
                    <td>{r.note ?? "-"}</td>
                  </tr>
                );
              })}
              {diffRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="table-empty">
                    ยังไม่พบรายการที่มีผลต่างจากบัญชี
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </AccordionSection>

      <AccordionSection title="สรุปผล/ข้อเสนอแนะ" icon={<LightbulbIcon className="h-4 w-4" />} defaultOpen>
        <p className="whitespace-pre-wrap text-sm text-slate-700">{round.report_note || "ยังไม่มีข้อเสนอแนะจากเจ้าหน้าที่พัสดุ"}</p>
      </AccordionSection>
    </div>
  );
}

export default function AssetAuditDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const roundId = params.id;
  const { user, isAdmin, loading: authLoading } = useAuth();
  const canManage = isAdmin || user?.role === "supply_officer";

  const [loading, setLoading] = useState(true);
  const [round, setRound] = useState<Round | null>(null);
  const [inspectors, setInspectors] = useState<Inspector[]>([]);
  const [rows, setRows] = useState<AuditItemRow[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Map<string, string>>(new Map());
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [tab, setTab] = useState<"count" | "diff" | "report">("count");
  const [categoryFilter, setCategoryFilter] = useState(ALL);
  const [locationFilter, setLocationFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [search, setSearch] = useState("");
  const [reportNote, setReportNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const pageSize = 50;

  function selectIds(ids: string[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function updateFilter(setter: (v: string) => void, value: string) {
    setter(value);
    setPage(1);
  }

  const isInspector = inspectors.some((i) => i.user_id === user?.userId);
  const canEditResults = (canManage || isInspector) && round?.status === "in_progress";
  const isDirector = user?.role === "director";
  const isDeputyDirector = user?.role === "deputy_director";
  // รองผู้อำนวยการ/ผู้อำนวยการที่ไม่ได้เป็นเจ้าหน้าที่พัสดุ/ผู้ตรวจสอบด้วย ไม่ต้องเห็นหน้าตรวจนับแบบ
  // ละเอียดที่ครู/เจ้าหน้าที่พัสดุใช้ — ให้เห็นหน้าสรุปข้อมูลสารสนเทศที่อ่านง่ายกว่าแทน (ExecutiveOverview)
  const isExecutiveViewer = (isDirector || isDeputyDirector) && !canManage && !isInspector;

  const reload = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();
    const [{ data: roundData }, { data: inspectorsData }, { data: auditItemsData }, { data: conditionsData }, { data: categoriesData }] =
      await Promise.all([
        supabase.from("asset_audit_rounds").select("*").eq("id", roundId).maybeSingle(),
        supabase.from("asset_audit_inspectors").select("user_id, full_name_snapshot, role_in_committee").eq("audit_round_id", roundId).order("sort_order"),
        supabase.from("asset_audit_items").select("*").eq("audit_round_id", roundId),
        supabase.from("asset_conditions").select("id, name, badge_color"),
        supabase.from("asset_categories").select("id, name"),
      ]);

    const itemIds = (auditItemsData ?? []).map((r) => r.item_id);
    // ดึงเป็นชุดละ 100 รหัส — รอบที่มีรายการหลายร้อยรายการ ถ้าส่ง .in("id", ...) ทีเดียว URL ยาวเกินที่ API รับ
    // คำขอล้มทั้งก้อน ทุกแถวเลยขึ้น "(ไม่พบรายการในทะเบียน)"
    const assetItemsData: { id: string; name: string; asset_code: string | null; category_id: string | null; building: string | null; floor: string | null; room: string | null; photo_path: string | null }[] = [];
    for (let i = 0; i < itemIds.length; i += 100) {
      const { data, error } = await supabase
        .from("asset_items")
        .select("id, name, asset_code, category_id, building, floor, room, photo_path")
        .in("id", itemIds.slice(i, i + 100));
      if (error) console.error("โหลดรายการทะเบียนไม่สำเร็จ", error.message);
      assetItemsData.push(...(data ?? []));
    }
    const assetItemLookup = new Map((assetItemsData ?? []).map((it) => [it.id, it]));

    const joined: AuditItemRow[] = (auditItemsData ?? []).map((r) => {
      const it = assetItemLookup.get(r.item_id);
      const location = it ? [it.building, it.floor ? `ชั้น ${it.floor}` : null, it.room ? `ห้อง ${it.room}` : null].filter(Boolean).join(" ") : "";
      return {
        id: r.id,
        item_id: r.item_id,
        book_condition_id: r.book_condition_id,
        found: r.found,
        actual_condition_id: r.actual_condition_id,
        actual_location: r.actual_location,
        note: r.note,
        name: it?.name ?? "(ไม่พบรายการในทะเบียน)",
        asset_code: it?.asset_code ?? null,
        category_id: it?.category_id ?? null,
        location,
        photo_path: it?.photo_path ?? null,
      };
    });

    // รูปทรัพย์สินเก็บใน private storage bucket ต้อง sign URL สดทุกครั้ง (แพทเทิร์นเดียวกับ
    // purchase-requests/page.tsx) — ขอครั้งเดียวเป็น batch แทนการขอทีละรายการตอน render การ์ด
    const photoPaths = Array.from(new Set((assetItemsData ?? []).map((it) => it.photo_path).filter((p): p is string => !!p)));
    if (photoPaths.length > 0) {
      // ใช้ "รูปย่อ" (thumbs/<path>) แทนรูปเต็ม — รายการนี้แสดงรูปหลายใบ/กรอบเล็ก ลดข้อมูลที่ส่งออกจาก storage ได้มาก
      // รายการที่ยังไม่มีรูปย่อ (รูปเก่าก่อนมีระบบรูปย่อ) ย้อนไปขอรูปหลักแทน
      const map = new Map<string, string>();
      const { data: signedThumbs } = await supabase.storage
        .from("asset-photos")
        .createSignedUrls(photoPaths.map(thumbPathFor), 3600);
      signedThumbs?.forEach((s, i) => {
        if (s.signedUrl && !s.error) map.set(photoPaths[i], s.signedUrl);
      });
      const missing = photoPaths.filter((p) => !map.has(p));
      if (missing.length > 0) {
        const { data: signedFull } = await supabase.storage.from("asset-photos").createSignedUrls(missing, 3600);
        signedFull?.forEach((s) => {
          if (s.signedUrl && !s.error) map.set(s.path ?? "", s.signedUrl);
        });
      }
      setPhotoUrls(map);
    } else {
      setPhotoUrls(new Map());
    }

    setRound(roundData ?? null);
    setInspectors(inspectorsData ?? []);
    setRows(joined);
    setConditions(conditionsData ?? []);
    setCategories(categoriesData ?? []);
    setReportNote(roundData?.report_note ?? "");
    setLoading(false);
  }, [roundId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  if (authLoading || loading) return <PageLoadingSkeleton />;
  if (!round) return <p className="table-empty">ไม่พบรอบตรวจสอบนี้</p>;

  const conditionLookup = new Map(conditions.map((c) => [c.id, c]));

  const locations = Array.from(new Set(rows.map((r) => r.location).filter(Boolean))).sort((a, b) => a.localeCompare(b, "th"));

  const filteredRows = rows.filter((r) => {
    if (categoryFilter !== ALL && r.category_id !== categoryFilter) return false;
    if (locationFilter !== ALL && r.location !== locationFilter) return false;
    if (statusFilter !== ALL && inspectStatus(r) !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      const hay = `${r.name} ${r.asset_code ?? ""} ${r.location} ${r.item_id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totals = {
    total: rows.length,
    pending: rows.filter((r) => inspectStatus(r) === "pending").length,
    match: rows.filter((r) => inspectStatus(r) === "match").length,
    diff: rows.filter((r) => inspectStatus(r) === "diff").length,
    notFound: rows.filter((r) => inspectStatus(r) === "notFound").length,
  };

  const diffRows = rows.filter((r) => inspectStatus(r) === "diff" || inspectStatus(r) === "notFound");

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  async function handleExportDiff() {
    const buffer = await buildExcelBuffer(
      "สรุปผลต่างตรวจสอบพัสดุ",
      [
        { header: "รหัสครุภัณฑ์", key: "assetCode", width: 22 },
        { header: "ชื่อทรัพย์สิน", key: "name", width: 30 },
        { header: "สถานที่ตามทะเบียน", key: "location", width: 22 },
        { header: "สภาพตามบัญชี", key: "bookCondition", width: 18 },
        { header: "ผลตรวจนับ", key: "status", width: 18 },
        { header: "สภาพที่พบจริง", key: "actualCondition", width: 18 },
        { header: "หมายเหตุ", key: "note", width: 30 },
      ],
      diffRows.map((r) => ({
        assetCode: r.asset_code ?? "ยังไม่ติดป้าย",
        name: r.name,
        location: r.location,
        bookCondition: conditionLookup.get(r.book_condition_id)?.name ?? "-",
        status: INSPECT_STATUS[inspectStatus(r)],
        actualCondition: r.actual_condition_id ? (conditionLookup.get(r.actual_condition_id)?.name ?? "-") : "-",
        note: r.note ?? "-",
      })),
    );
    const blob = new Blob([new Uint8Array(buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `สรุปผลต่างตรวจสอบพัสดุ-ปีงบ${round!.fiscal_year}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSaveNote() {
    setSaving(true);
    try {
      const formData = new FormData();
      formData.set("report_note", reportNote);
      await saveAuditReportNote(roundId, formData);
      await toastSuccess("บันทึกข้อเสนอแนะเรียบร้อยแล้ว");
    } catch (err) {
      await toastError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitReport() {
    if (totals.pending > 0) {
      const ok = await confirmWarning({
        title: `ยังตรวจนับไม่ครบ (เหลือ ${totals.pending} รายการ) ยืนยันส่งรายงานเลยหรือไม่?`,
        confirmButtonText: "ส่งรายงาน",
      });
      if (!ok) return;
    }
    setSaving(true);
    try {
      const formData = new FormData();
      formData.set("report_note", reportNote);
      await submitAuditReport(roundId, formData);
      await toastSuccess("ส่งรายงานผลการตรวจสอบเรียบร้อยแล้ว");
      await reload();
    } catch (err) {
      await toastError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleAcknowledge() {
    setSaving(true);
    try {
      await acknowledgeAuditReport(roundId);
      await toastSuccess("รับทราบผลการตรวจสอบเรียบร้อยแล้ว");
      await reload();
    } catch (err) {
      await toastError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleReopen() {
    try {
      await reopenAuditRound(roundId);
      await toastSuccess("เปิดให้แก้ไขต่อได้แล้ว");
      await reload();
    } catch (err) {
      await toastError(errorMessage(err));
    }
  }

  async function handleBulkConfirmLocation() {
    const pendingRows = filteredRows.filter((r) => inspectStatus(r) === "pending");
    if (pendingRows.length === 0) return;
    const ok = await confirmWarning({
      title: `ยืนยันตรวจนับ ${pendingRows.length} รายการที่ยังไม่ตรวจในตัวกรองนี้ ว่าพบตรงบัญชีทั้งหมดหรือไม่?`,
      confirmButtonText: "ยืนยันพบตรงบัญชีทั้งหมด",
    });
    if (!ok) return;
    setSaving(true);
    try {
      await bulkConfirmAuditItems(
        roundId,
        pendingRows.map((r) => ({ auditItemId: r.id, bookConditionId: r.book_condition_id })),
      );
      await toastSuccess("ตรวจนับทั้งหมดในตัวกรองนี้เรียบร้อยแล้ว");
      await reload();
    } catch (err) {
      await toastError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkSet(result: BulkResult, close: () => void) {
    const picked = rows.filter((r) => selected.has(r.id));
    if (picked.length === 0) return;
    const label = result.mode === "match" ? "พบตรงบัญชี" : result.mode === "diff" ? "พบแต่สภาพต่างจากบัญชี" : "ตรวจไม่พบ";
    const ok = await confirmWarning({
      title: `บันทึกผล "${label}" ให้ ${picked.length.toLocaleString("th-TH")} รายการที่เลือกหรือไม่?`,
      confirmButtonText: "ยืนยันบันทึก",
    });
    if (!ok) return;
    setSaving(true);
    try {
      await bulkSetAuditResult(
        roundId,
        picked.map((r) => ({ auditItemId: r.id, bookConditionId: r.book_condition_id })),
        result,
      );
      await toastSuccess(`บันทึกผลตรวจนับ ${picked.length.toLocaleString("th-TH")} รายการเรียบร้อยแล้ว`);
      close();
      setSelected(new Set());
      await reload();
    } catch (err) {
      await toastError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRound() {
    const ok = await confirmDelete({ title: `ลบรอบตรวจสอบปีงบ ${round!.fiscal_year}?` });
    if (!ok) return;
    try {
      await deleteAuditRound(roundId);
      await toastSuccess("ลบรอบตรวจสอบเรียบร้อยแล้ว");
      router.push("/asset-audits");
    } catch (err) {
      await toastError(errorMessage(err));
    }
  }

  const sb = statusBadge(round.status);
  const canAcknowledgeNow =
    ((isDeputyDirector || isAdmin) && round.status === "submitted") ||
    ((isDirector || isAdmin) && round.status === "acknowledged_deputy");
  const acknowledgeRoleLabel = round.status === "submitted" ? "รองผู้อำนวยการ" : "ผู้อำนวยการ";
  const inspectedCount = totals.match + totals.diff + totals.notFound;

  return (
    <div>
      <div className="page-header">
        <div>
          <Link href="/asset-audits" className="text-sm text-navy-800 hover:underline">
            &larr; รอบตรวจสอบทั้งหมด
          </Link>
          <h1 className="page-title">ตรวจสอบพัสดุประจำปีงบประมาณ {round.fiscal_year}</h1>
          <p className="page-subtitle">
            เริ่มตรวจ {formatThaiDate(round.start_date)} · ครบกำหนด {formatThaiDate(round.due_date)} ·{" "}
            <span className={sb.cls}>{sb.label}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href={`/asset-audits/${roundId}/pdf`} target="_blank" className="btn-secondary btn-sm">
            <PrinterIcon className="h-3.5 w-3.5" />
            พิมพ์รายงาน
          </a>
          <AuditMemoDialog roundId={roundId} />
          {canManage && round.status !== "submitted" && round.status !== "acknowledged_deputy" && round.status !== "acknowledged" && (
            <button type="button" onClick={handleDeleteRound} className="btn-danger btn-sm">
              ลบรอบตรวจสอบ
            </button>
          )}
        </div>
      </div>

      {isExecutiveViewer ? (
        <ExecutiveOverview
          round={round}
          inspectors={inspectors}
          totals={totals}
          inspectedCount={inspectedCount}
          diffRows={diffRows}
          conditionLookup={conditionLookup}
          handleExportDiff={handleExportDiff}
          canAcknowledgeNow={canAcknowledgeNow}
          acknowledgeRoleLabel={acknowledgeRoleLabel}
          saving={saving}
          handleAcknowledge={handleAcknowledge}
        />
      ) : (
        <>
      <p className="mt-2 text-sm text-slate-500">
        คณะผู้ตรวจสอบ: {inspectors.map((i) => i.full_name_snapshot).join(", ") || "-"}
      </p>

      <div className="mt-4">
        <AuditTotalsCards totals={totals} inspectedCount={inspectedCount} />
      </div>

      <div className="mt-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {[
          { key: "count" as const, label: "ตรวจนับ" },
          { key: "diff" as const, label: `สรุปผลต่าง (${diffRows.length})` },
          { key: "report" as const, label: "รายงานสรุป" },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`shrink-0 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.key ? "border-navy-800 text-navy-800" : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === "count" && (
          <div>
            <div className="card mb-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                <div>
                  <label className="label">หมวดหมู่</label>
                  <select value={categoryFilter} onChange={(e) => updateFilter(setCategoryFilter, e.target.value)} className="input">
                    <option value={ALL}>ทั้งหมด</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">สถานที่</label>
                  <select value={locationFilter} onChange={(e) => updateFilter(setLocationFilter, e.target.value)} className="input">
                    <option value={ALL}>ทั้งหมด</option>
                    {locations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">ผลตรวจนับ</label>
                  <select value={statusFilter} onChange={(e) => updateFilter(setStatusFilter, e.target.value)} className="input">
                    <option value={ALL}>ทั้งหมด</option>
                    {Object.entries(INSPECT_STATUS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="label">ค้นหา</label>
                  <div className="flex gap-2">
                    <input value={search} onChange={(e) => updateFilter(setSearch, e.target.value)} placeholder="ชื่อ/รหัสครุภัณฑ์/สถานที่/สแกน QR" className="input" />
                    <QrScanButton onScan={(value) => updateFilter(setSearch, value)} />
                  </div>
                </div>
              </div>
            </div>

            {canEditResults && (
              <div className="mb-4 space-y-2 rounded-xl border border-navy-800/20 bg-navy-800/5 p-3">
                <p className="text-sm text-slate-700">
                  บันทึกผลหลายรายการ — ติ๊กเลือกรายการในตาราง หรือเลือกทั้งหมดที่กรองอยู่ตามหมวดหมู่/สถานที่ แล้วกด &quot;บันทึกผลที่เลือก&quot;
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-slate-700">
                    เลือกอยู่ <span className="font-semibold text-slate-900">{selected.size.toLocaleString("th-TH")}</span> รายการ
                  </span>
                  <button
                    type="button"
                    onClick={() => selectIds(filteredRows.map((r) => r.id), true)}
                    disabled={filteredRows.length === 0}
                    className="btn-secondary btn-sm disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    เลือกทั้งหมดที่กรองอยู่ ({filteredRows.length.toLocaleString("th-TH")})
                  </button>
                  <button
                    type="button"
                    onClick={() => selectIds(filteredRows.filter((r) => inspectStatus(r) === "pending").map((r) => r.id), true)}
                    disabled={filteredRows.every((r) => inspectStatus(r) !== "pending")}
                    className="btn-secondary btn-sm disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    เลือกเฉพาะที่ยังไม่ตรวจ ({filteredRows.filter((r) => inspectStatus(r) === "pending").length.toLocaleString("th-TH")})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelected(new Set())}
                    disabled={selected.size === 0}
                    className="btn-secondary btn-sm disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    ล้างที่เลือก
                  </button>
                  {selected.size > 0 ? (
                    <BulkResultModal count={selected.size} conditions={conditions} saving={saving} onSubmit={handleBulkSet} />
                  ) : (
                    <button type="button" disabled className="btn-primary btn-sm disabled:cursor-not-allowed disabled:opacity-40">
                      บันทึกผลที่เลือก
                    </button>
                  )}
                </div>
                {(locationFilter !== ALL || categoryFilter !== ALL) && filteredRows.some((r) => inspectStatus(r) === "pending") && (
                  <div className="flex flex-col items-start gap-2 border-t border-navy-800/10 pt-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-slate-700">
                      ยังไม่ตรวจในตัวกรองนี้อีก{" "}
                      <span className="font-semibold text-slate-900">
                        {filteredRows.filter((r) => inspectStatus(r) === "pending").length.toLocaleString("th-TH")}
                      </span>{" "}
                      รายการ
                    </p>
                    <button type="button" onClick={handleBulkConfirmLocation} disabled={saving} className="btn-primary btn-sm w-full shrink-0 sm:w-auto">
                      <CheckIcon className="h-4 w-4" />
                      ตรวจนับทั้งหมด (พบตรงบัญชี)
                    </button>
                  </div>
                )}
              </div>
            )}

            <p className="mb-3 text-sm text-slate-500">
              พบ <span className="font-semibold text-slate-900">{filteredRows.length.toLocaleString("th-TH")}</span> รายการ
              จากทั้งหมด {totals.total.toLocaleString("th-TH")} รายการ — ตรวจแล้ว{" "}
              {(totals.match + totals.diff + totals.notFound).toLocaleString("th-TH")} ยังไม่ตรวจ {totals.pending.toLocaleString("th-TH")}
            </p>

            {locationFilter !== ALL ? (
              <GroupedItemsTable
                rows={filteredRows}
                conditions={conditions}
                conditionLookup={conditionLookup}
                canEditResults={canEditResults}
                roundId={roundId}
                onSaved={reload}
                photoUrls={photoUrls}
                selected={selected}
                onSelect={selectIds}
              />
            ) : (
              <div className="table-shell">
                {/* มือถือ/จอแคบกว่า md: การ์ดแสดงรายการทีละแถว แทนตารางกว้าง 7 คอลัมน์ที่เลื่อนดูยาก
                    (แพทเทิร์นเดียวกับ asset-register/register-tab.tsx) */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {pageRows.map((r, index) => {
                    const st = inspectStatus(r);
                    const stCls = st === "match" ? "badge-emerald" : st === "pending" ? "badge-slate" : st === "diff" ? "badge-amber" : "badge-red";
                    const bookCondition = conditionLookup.get(r.book_condition_id);
                    return (
                      <div key={r.id} className="flex items-start justify-between gap-3 px-4 py-3">
                        {canEditResults && <RowCheck checked={selected.has(r.id)} onChange={(on) => selectIds([r.id], on)} label={`เลือก ${r.asset_code ?? r.name}`} />}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-slate-400">#{(currentPage - 1) * pageSize + index + 1}</span>
                            <span className="font-medium text-slate-900">{r.name}</span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {r.asset_code ?? "ยังไม่ติดป้าย"} · {r.location}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className={`badge-${bookCondition?.badge_color ?? "slate"}`}>{bookCondition?.name ?? "-"}</span>
                            <span className={stCls}>{INSPECT_STATUS[st]}</span>
                          </div>
                          <div className="mt-2">
                            <ResultModal
                              row={r}
                              roundId={roundId}
                              conditions={conditions}
                              conditionLookup={conditionLookup}
                              canEdit={canEditResults}
                              onSaved={reload}
                              photoUrls={photoUrls}
                            />
                          </div>
                        </div>
                        <ItemThumbnail photoPath={r.photo_path} photoUrls={photoUrls} alt={r.name} />
                      </div>
                    );
                  })}
                  {filteredRows.length === 0 && <p className="table-empty">ไม่พบรายการที่ตรงกับตัวกรอง</p>}
                </div>

                {/* จอกว้าง md ขึ้นไป: ตาราง */}
                <table className="hidden table-base md:table">
                  <thead>
                    <tr>
                      {canEditResults && (
                        <th className="w-10 text-center">
                          <RowCheck
                            checked={pageRows.length > 0 && pageRows.every((r) => selected.has(r.id))}
                            onChange={(on) => selectIds(pageRows.map((r) => r.id), on)}
                            label="เลือกทั้งหน้า"
                          />
                        </th>
                      )}
                      <th className="w-14 text-center">ลำดับ</th>
                      <th className="w-14"></th>
                      <th>รหัสครุภัณฑ์</th>
                      <th>ชื่อทรัพย์สิน</th>
                      <th>สถานที่</th>
                      <th className="text-center">สภาพตามบัญชี</th>
                      <th className="text-center">ผลตรวจนับ</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((r, index) => {
                      const st = inspectStatus(r);
                      const stCls = st === "match" ? "badge-emerald" : st === "pending" ? "badge-slate" : st === "diff" ? "badge-amber" : "badge-red";
                      const bookCondition = conditionLookup.get(r.book_condition_id);
                      return (
                        <tr key={r.id}>
                          {canEditResults && (
                            <td className="text-center">
                              <RowCheck checked={selected.has(r.id)} onChange={(on) => selectIds([r.id], on)} label={`เลือก ${r.asset_code ?? r.name}`} />
                            </td>
                          )}
                          <td className="text-center tabular-nums text-slate-500">{(currentPage - 1) * pageSize + index + 1}</td>
                          <td>
                            <ItemThumbnail photoPath={r.photo_path} photoUrls={photoUrls} alt={r.name} size="sm" />
                          </td>
                          <td className="whitespace-nowrap">{r.asset_code ?? "ยังไม่ติดป้าย"}</td>
                          <td>{r.name}</td>
                          <td>{r.location}</td>
                          <td className="text-center">
                            <span className={`badge-${bookCondition?.badge_color ?? "slate"}`}>{bookCondition?.name ?? "-"}</span>
                          </td>
                          <td className="text-center">
                            <span className={stCls}>{INSPECT_STATUS[st]}</span>
                          </td>
                          <td className="whitespace-nowrap text-right">
                            <ResultModal
                              row={r}
                              roundId={roundId}
                              conditions={conditions}
                              conditionLookup={conditionLookup}
                              canEdit={canEditResults}
                              onSaved={reload}
                              photoUrls={photoUrls}
                            />
                          </td>
                        </tr>
                      );
                    })}
                    {filteredRows.length === 0 && (
                      <tr>
                        <td colSpan={9} className="table-empty">
                          ไม่พบรายการที่ตรงกับตัวกรอง
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {filteredRows.length > 0 && totalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 px-4 py-3 text-sm">
                    <span className="text-slate-500">
                      หน้า {currentPage} จาก {totalPages} ({filteredRows.length.toLocaleString("th-TH")} รายการ)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={currentPage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="btn-secondary btn-sm disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ก่อนหน้า
                      </button>
                      <button
                        type="button"
                        disabled={currentPage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="btn-secondary btn-sm disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ถัดไป
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "diff" && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm text-slate-500">
                รายการที่ตรวจไม่พบหรือสภาพต่างจากบัญชี {diffRows.length.toLocaleString("th-TH")} รายการ
              </p>
              <button type="button" onClick={handleExportDiff} className="btn-secondary btn-sm">
                <ExcelFileIcon className="h-3.5 w-3.5" />
                ส่งออก Excel
              </button>
            </div>
            <div className="table-shell">
              {/* มือถือ/จอแคบกว่า md: การ์ดแสดงรายการทีละแถว */}
              <div className="divide-y divide-slate-100 md:hidden">
                {diffRows.map((r, index) => {
                  const st = inspectStatus(r);
                  const bookCondition = conditionLookup.get(r.book_condition_id);
                  return (
                    <div key={r.id} className="flex items-start justify-between gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs text-slate-400">#{index + 1}</span>
                          <span className="font-medium text-slate-900">{r.name}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {r.asset_code ?? "ยังไม่ติดป้าย"} · {r.location}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className={`badge-${bookCondition?.badge_color ?? "slate"}`}>{bookCondition?.name ?? "-"}</span>
                          <span className={st === "diff" ? "badge-amber" : "badge-red"}>{INSPECT_STATUS[st]}</span>
                        </div>
                        {r.note && <p className="mt-1 text-xs text-slate-500">หมายเหตุ: {r.note}</p>}
                      </div>
                      <ItemThumbnail photoPath={r.photo_path} photoUrls={photoUrls} alt={r.name} />
                    </div>
                  );
                })}
                {diffRows.length === 0 && <p className="table-empty">ยังไม่พบรายการที่มีผลต่างจากบัญชี</p>}
              </div>

              {/* จอกว้าง md ขึ้นไป: ตาราง */}
              <table className="hidden table-base md:table">
                <thead>
                  <tr>
                    <th className="w-14 text-center">ลำดับ</th>
                    <th className="w-14"></th>
                    <th>รหัสครุภัณฑ์</th>
                    <th>ชื่อทรัพย์สิน</th>
                    <th>สถานที่ตามทะเบียน</th>
                    <th className="text-center">สภาพตามบัญชี</th>
                    <th className="text-center">ผลตรวจนับ</th>
                    <th>หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody>
                  {diffRows.map((r, index) => {
                    const st = inspectStatus(r);
                    const bookCondition = conditionLookup.get(r.book_condition_id);
                    return (
                      <tr key={r.id}>
                        <td className="text-center tabular-nums text-slate-500">{index + 1}</td>
                        <td>
                          <ItemThumbnail photoPath={r.photo_path} photoUrls={photoUrls} alt={r.name} size="sm" />
                        </td>
                        <td className="whitespace-nowrap">{r.asset_code ?? "ยังไม่ติดป้าย"}</td>
                        <td>{r.name}</td>
                        <td>{r.location}</td>
                        <td className="text-center">
                          <span className={`badge-${bookCondition?.badge_color ?? "slate"}`}>{bookCondition?.name ?? "-"}</span>
                        </td>
                        <td className="text-center">
                          <span className={st === "diff" ? "badge-amber" : "badge-red"}>{INSPECT_STATUS[st]}</span>
                        </td>
                        <td>{r.note ?? "-"}</td>
                      </tr>
                    );
                  })}
                  {diffRows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="table-empty">
                        ยังไม่พบรายการที่มีผลต่างจากบัญชี
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "report" && (
          <div className="card space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 p-3 text-center">
                <p className="text-2xl font-semibold text-slate-900">{totals.total}</p>
                <p className="text-xs text-slate-500">รายการทั้งหมด</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 text-center">
                <p className="text-2xl font-semibold text-emerald-700">{totals.match}</p>
                <p className="text-xs text-slate-500">พบตรงบัญชี</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 text-center">
                <p className="text-2xl font-semibold text-amber-700">{totals.diff}</p>
                <p className="text-xs text-slate-500">สภาพต่างจากบัญชี</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 text-center">
                <p className="text-2xl font-semibold text-red-700">{totals.notFound}</p>
                <p className="text-xs text-slate-500">ตรวจไม่พบ</p>
              </div>
            </div>

            <div>
              <label className="label">สรุปผล/ข้อเสนอแนะ (สำหรับรายงานเสนอผู้แต่งตั้ง)</label>
              <textarea
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                readOnly={!canManage}
                rows={5}
                className="input"
              />
            </div>

            {canManage && (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={handleSaveNote} disabled={saving} className="btn-secondary btn-sm">
                  บันทึกข้อเสนอแนะ
                </button>
                {round.status !== "submitted" && round.status !== "acknowledged_deputy" && round.status !== "acknowledged" ? (
                  <button type="button" onClick={handleSubmitReport} disabled={saving} className="btn-primary btn-sm">
                    ส่งรายงานผลการตรวจสอบ
                  </button>
                ) : (
                  <button type="button" onClick={handleReopen} className="btn-secondary btn-sm">
                    เปิดให้แก้ไขต่อ
                  </button>
                )}
              </div>
            )}
            {canAcknowledgeNow && (
              <div className="flex flex-col items-start gap-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100">
                    <BellIcon className="h-5 w-5 text-amber-700" />
                  </span>
                  <div>
                    <p className="font-semibold text-amber-900">รอการรับทราบจากท่าน</p>
                    <p className="text-sm text-amber-700">รายงานผลการตรวจสอบพัสดุประจำปีนี้พร้อมให้{acknowledgeRoleLabel}รับทราบแล้ว</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAcknowledge}
                  disabled={saving}
                  className="btn-primary w-full shrink-0 sm:w-auto"
                >
                  <CheckIcon className="h-4 w-4" />
                  รับทราบผลการตรวจสอบ
                </button>
              </div>
            )}
            {isAdmin && (round.status === "submitted" || round.status === "acknowledged_deputy") && (
              <AdminProxyPanel
                steps={[
                  ...(round.status === "submitted"
                    ? [{ key: "deputy", label: "บันทึกแทนรองผู้อำนวยการ (รับทราบ)", options: [{ value: "ack", label: "รับทราบผล" }] }]
                    : []),
                  { key: "director", label: "บันทึกแทนผู้อำนวยการ (รับทราบ)", options: [{ value: "ack", label: "รับทราบผล" }] },
                ]}
                onSubmit={async (step, _value, _note, reason) => {
                  const who = step === "deputy" ? "รองผู้อำนวยการ" : "ผู้อำนวยการ";
                  const ok = await confirmWarning({ title: `บันทึกการรับทราบผลแทน${who}?`, text: "ระบบจะบันทึกว่าแอดมินเป็นผู้บันทึกแทน", confirmButtonText: "บันทึกแทน" });
                  if (!ok) throw new Error("ยกเลิก");
                  try {
                    await adminProxyAcknowledgeAudit(roundId, step as "deputy" | "director", reason);
                    await toastSuccess(`บันทึกการรับทราบแทน${who}แล้ว`);
                    await reload();
                  } catch (err) {
                    await toastError(errorMessage(err));
                    throw err;
                  }
                }}
              />
            )}
            {round.submitted_at && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <p className="mb-3 text-sm font-semibold text-slate-700">สถานะการรับทราบผล</p>
                <AcknowledgeTimeline round={round} />
              </div>
            )}
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}
