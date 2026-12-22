"use client";

// จัดการตู้ถ่ายภาพสติ๊กเกอร์ (แอดมิน): สร้าง/เปิด/ปิดงาน ดู พิมพ์ ลบภาพ — สิทธิ์จริงบังคับด้วย RLS (docs/photobooth-setup.sql)
import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, type ModalHandle } from "@/components/modal";
import { PhotoboothPrintPanel } from "@/components/photobooth-print-panel";
import { useAuth } from "@/lib/AuthContext";
import { BUCKET, photoPageUrl, photoPath, photoUrl, type BoothPhoto } from "@/lib/photobooth/cloud";
import { layoutById, sizeMm } from "@/lib/photobooth/layouts";
import { UI_THEMES } from "@/lib/photobooth/ui-themes";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/database.types";
import { alertError, confirmDelete, toastSuccess } from "@/lib/swal";

type EventRow = Database["public"]["Tables"]["booth_events"]["Row"];
const PAGE = 60;

function EventForm({ event, onSaved }: { event?: EventRow; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const row = {
          title: String(f.get("title")).trim(),
          subtitle: String(f.get("subtitle")).trim(),
          max_photos: Number(f.get("max_photos")),
          allow_print: f.get("allow_print") === "on",
          theme: String(f.get("theme")),
        };
        setBusy(true);
        const db = createClient();
        const { error } = event ? await db.from("booth_events").update(row).eq("id", event.id) : await db.from("booth_events").insert(row);
        setBusy(false);
        if (error) return void alertError({ title: "บันทึกไม่สำเร็จ", text: error.message });
        void toastSuccess("บันทึกงานแล้ว");
        if (!event) form.reset();
        onSaved();
      }}
    >
      <label className="block">
        <span className="label">ข้อความบรรทัดแรก (ชื่อโรงเรียนหรือชื่องาน)</span>
        <input name="title" required maxLength={120} defaultValue={event?.title ?? "โรงเรียนตาเบาวิทยา"} className="input" />
      </label>
      <label className="block">
        <span className="label">ข้อความบรรทัดสอง</span>
        <input name="subtitle" maxLength={120} defaultValue={event?.subtitle} placeholder="เช่น วันปัจฉิมนิเทศ ปีการศึกษา 2569" className="input" />
      </label>
      <label className="block">
        <span className="label">รับภาพสูงสุด</span>
        <input name="max_photos" type="number" min={1} max={5000} required defaultValue={event?.max_photos ?? 1000} className="input" />
      </label>
      <label className="block">
        <span className="label">ธีมหน้าตาระบบ</span>
        <select name="theme" defaultValue={event?.theme ?? "mint"} className="input">
          {UI_THEMES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input name="allow_print" type="checkbox" defaultChecked={event?.allow_print ?? true} /> ให้ผู้ถ่ายสั่งพิมพ์จากหน้าตู้ได้
      </label>
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? "กำลังบันทึก…" : "บันทึก"}
      </button>
    </form>
  );
}

export default function PhotoboothAdminPage() {
  const { isAdmin, loading } = useAuth();
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [problem, setProblem] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const [photos, setPhotos] = useState<BoothPhoto[]>([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState("");
  const createModal = useRef<ModalHandle>(null);
  const editModal = useRef<ModalHandle>(null);

  const loadEvents = useCallback(async () => {
    const { data, error } = await createClient().from("booth_events").select("*").order("created_at", { ascending: false });
    if (error) {
      setProblem(["42P01", "PGRST205"].includes(error.code) ? "setup" : error.message);
      return;
    }
    setProblem("");
    setEvents(data);
    setCurrent((c) => (c && data.some((e) => e.id === c) ? c : (data.find((e) => e.is_open)?.id ?? data[0]?.id ?? null)));
  }, []);

  const loadPhotos = useCallback(async (eventId: string, count: number) => {
    const { data, count: n, error } = await createClient()
      .from("booth_photos")
      .select("*", { count: "exact" })
      .eq("event_id", eventId)
      .order("created_at", { ascending: false })
      .limit(count);
    if (error) return void alertError({ title: "โหลดภาพไม่สำเร็จ", text: error.message });
    setPhotos(data);
    setTotal(n ?? data.length);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadEvents();
    void QRCode.toDataURL(`${window.location.origin}/photobooth`, { width: 320, margin: 1 }).then(setQr);
  }, [isAdmin, loadEvents]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (current) void loadPhotos(current, PAGE);
  }, [current, loadPhotos]);

  if (loading) return <p className="text-sm text-slate-500">กำลังโหลด…</p>;
  if (!isAdmin) return <p className="card text-sm">เฉพาะผู้ดูแลระบบเท่านั้น</p>;

  const event = events?.find((e) => e.id === current);
  const chosen = selected.flatMap((id) => photos.find((p) => p.id === id) ?? []);

  async function setOpen(ev: EventRow, open: boolean) {
    setBusy(true);
    const db = createClient();
    // เปิดได้ทีละงาน — ปิดงานเดิมก่อน
    const closed = open ? await db.from("booth_events").update({ is_open: false }).eq("is_open", true) : null;
    const { error } = closed?.error ? closed : await db.from("booth_events").update({ is_open: open }).eq("id", ev.id);
    setBusy(false);
    if (error) void alertError({ title: "เปลี่ยนสถานะงานไม่สำเร็จ", text: error.message });
    else void toastSuccess(open ? "เปิดรับภาพแล้ว" : "ปิดรับภาพแล้ว");
    void loadEvents();
  }

  /** ลบไฟล์ก่อนแล้วค่อยลบรายการ — ถ้าลบไฟล์ไม่สำเร็จ รายการยังอยู่ให้ลองใหม่ */
  async function removePhotos(ev: EventRow, ids: string[]) {
    const db = createClient();
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100);
      const files = await db.storage.from(BUCKET).remove(part.map((id) => photoPath(ev.id, id)));
      if (files.error) throw files.error;
      const rows = await db.from("booth_photos").delete().in("id", part);
      if (rows.error) throw rows.error;
    }
  }

  async function removeSelected(ev: EventRow) {
    if (!(await confirmDelete({ title: `ลบ ${chosen.length} ภาพ?`, text: "ลิงก์และ QR ของภาพเหล่านี้จะเปิดไม่ได้อีก" }))) return;
    setBusy(true);
    try {
      await removePhotos(ev, chosen.map((p) => p.id));
      setSelected([]);
      void toastSuccess("ลบภาพแล้ว");
    } catch (e) {
      void alertError({ title: "ลบภาพไม่สำเร็จ", text: e instanceof Error ? e.message : undefined });
    }
    setBusy(false);
    void loadPhotos(ev.id, PAGE);
  }

  async function removeEvent(ev: EventRow) {
    if (!(await confirmDelete({ title: `ลบงาน “${ev.title}”?`, text: `ภาพทั้งหมด ${total} ภาพจะถูกลบถาวร` }))) return;
    setBusy(true);
    try {
      const db = createClient();
      // ปิดงานก่อน กันภาพใหม่เข้ามาระหว่างลบ แล้วไล่จากไฟล์จริง เผื่อมีไฟล์ที่ยังไม่ได้ลงทะเบียน
      const off = await db.from("booth_events").update({ is_open: false }).eq("id", ev.id);
      if (off.error) throw off.error;
      for (;;) {
        const { data, error } = await db.storage.from(BUCKET).list(ev.id, { limit: 100 });
        if (error) throw error;
        if (!data.length) break;
        const gone = await db.storage.from(BUCKET).remove(data.map((f) => `${ev.id}/${f.name}`));
        if (gone.error) throw gone.error;
        if (!gone.data.length) throw new Error("ไม่มีสิทธิ์ลบไฟล์ภาพ");
      }
      const { error } = await db.from("booth_events").delete().eq("id", ev.id);
      if (error) throw error;
      setPhotos([]);
      setSelected([]);
      setCurrent(null);
      void toastSuccess("ลบงานแล้ว");
    } catch (e) {
      void alertError({ title: "ลบงานไม่สำเร็จ", text: e instanceof Error ? e.message : undefined });
    }
    setBusy(false);
    void loadEvents();
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">ตู้ถ่ายภาพสติ๊กเกอร์</h1>
          <p className="page-subtitle">เปิดงาน รับภาพ พิมพ์ และดูแลจอรวมภาพ</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/photobooth" target="_blank" className="btn-secondary">
            เปิดหน้าตู้
          </Link>
          <Link href="/photobooth/wall" target="_blank" className="btn-secondary">
            เปิดจอรวมภาพ
          </Link>
          {!problem && (
            <Modal ref={createModal} trigger="สร้างงาน" triggerClassName="btn-primary" title="สร้างงาน">
              <EventForm
                onSaved={() => {
                  createModal.current?.close();
                  void loadEvents();
                }}
              />
            </Modal>
          )}
        </div>
      </div>

      {problem === "setup" && (
        <div className="card text-sm leading-relaxed">
          <p className="font-semibold">ยังไม่ได้ติดตั้งฐานข้อมูลของตู้ถ่ายภาพ</p>
          <p className="mt-1">
            เปิด Supabase ของระบบนี้ ไปที่ SQL Editor แล้วรันไฟล์ <code>docs/photobooth-setup.sql</code> หนึ่งครั้ง จากนั้นรีเฟรชหน้านี้ ระหว่างนี้หน้าตู้ถ่าย บันทึก และพิมพ์ได้ แต่ยังไม่มี QR และจอรวมภาพ
          </p>
        </div>
      )}
      {problem && problem !== "setup" && <p className="card text-sm text-red-700">โหลดข้อมูลไม่สำเร็จ: {problem}</p>}
      {events?.length === 0 && <p className="card text-sm">ยังไม่มีงาน กด “สร้างงาน” แล้วเปิดรับภาพ เพื่อให้ผู้ถ่ายรับ QR ได้</p>}

      {event && events && (
        <>
          <div className="card mb-5 flex flex-col gap-5 md:flex-row md:items-center">
            <div className="min-w-0 flex-1 space-y-3">
              <label className="block max-w-md">
                <span className="label">งาน</span>
                <select
                  className="input"
                  value={event.id}
                  onChange={(e) => {
                    setCurrent(e.target.value);
                    setSelected([]);
                  }}
                >
                  {events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {[e.title, e.subtitle].filter(Boolean).join(" — ")}
                      {e.is_open ? " (เปิดรับภาพ)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-sm text-slate-700">
                {event.is_open ? "กำลังเปิดรับภาพ" : "ปิดรับภาพอยู่"} มีภาพ {total.toLocaleString("th-TH")} จาก {event.max_photos.toLocaleString("th-TH")}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={event.is_open ? "btn-secondary" : "btn-primary"} disabled={busy} onClick={() => setOpen(event, !event.is_open)}>
                  {event.is_open ? "ปิดรับภาพ" : "เปิดรับภาพ"}
                </button>
                <Modal ref={editModal} trigger="แก้ไขงาน" triggerClassName="btn-secondary" title="แก้ไขงาน">
                  <EventForm
                    key={event.id}
                    event={event}
                    onSaved={() => {
                      editModal.current?.close();
                      void loadEvents();
                    }}
                  />
                </Modal>
                <button type="button" className="btn-danger" disabled={busy} onClick={() => removeEvent(event)}>
                  ลบงานและภาพทั้งหมด
                </button>
              </div>
            </div>
            {qr && (
              <figure className="shrink-0 text-center text-sm text-slate-600">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt="QR เปิดหน้าตู้ถ่ายภาพ" className="mx-auto h-32 w-32" />
                <figcaption>สแกนเพื่อถ่ายด้วยมือถือ</figcaption>
              </figure>
            )}
          </div>

          <div className="sticky top-14 z-10 mb-4 flex flex-wrap items-center gap-2 bg-[var(--background)] py-2">
            <span className="mr-auto text-sm">{chosen.length ? `เลือกแล้ว ${chosen.length} ภาพ` : "แตะภาพเพื่อเลือกพิมพ์หรือลบ"}</span>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => loadPhotos(event.id, Math.max(PAGE, photos.length))}>
              รีเฟรช
            </button>
            {chosen.length > 0 && (
              <>
                <button type="button" className="btn-secondary" onClick={() => setSelected([])}>
                  ล้างที่เลือก
                </button>
                <button type="button" className="btn-danger" disabled={busy} onClick={() => removeSelected(event)}>
                  ลบ
                </button>
                <Modal trigger="พิมพ์" triggerClassName="btn-primary" title={`พิมพ์ ${chosen.length} ภาพ`}>
                  <PhotoboothPrintPanel items={chosen.map((p) => ({ url: photoUrl(p.event_id, p.id), ...sizeMm(layoutById(p.layout)) }))} />
                </Modal>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {photos.map((p) => {
              const n = selected.indexOf(p.id);
              return (
                <div key={p.id} className="space-y-1">
                  <button
                    type="button"
                    aria-pressed={n >= 0}
                    aria-label="เลือกภาพ"
                    className={`relative flex h-64 w-full items-center justify-center rounded-lg border-2 bg-white p-2 ${n >= 0 ? "border-navy-800" : "border-slate-200"}`}
                    onClick={() => setSelected(n >= 0 ? selected.filter((i) => i !== p.id) : [...selected, p.id])}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photoUrl(p.event_id, p.id)} alt="" loading="lazy" className="max-h-full max-w-full" />
                    {n >= 0 && <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-navy-800 text-sm font-bold text-white">{n + 1}</span>}
                  </button>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      {new Date(p.created_at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} {p.shared ? "ขึ้นจอ" : "ส่วนตัว"}
                    </span>
                    <a href={photoPageUrl(p.event_id, p.id)} target="_blank" rel="noreferrer" className="underline">
                      เปิดดู
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
          {photos.length < total && (
            <button type="button" className="btn-secondary mx-auto mt-5 block" onClick={() => loadPhotos(event.id, photos.length + PAGE)}>
              แสดงเพิ่ม
            </button>
          )}
        </>
      )}
    </div>
  );
}
