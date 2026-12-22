// เชื่อมต่อฐานข้อมูล/ที่เก็บไฟล์ของตู้ถ่ายภาพ + คิวส่งภาพค้างเมื่อเน็ตหลุด (IndexedDB ในเครื่อง)
// ถ้ายังไม่ได้ติดตั้งตาราง (docs/photobooth-setup.sql) หรือไม่มีงานที่เปิดอยู่ ตู้ยังถ่าย/บันทึก/แชร์/พิมพ์ได้ครบ แค่ไม่มี QR และจอรวมภาพ

import { createClient } from "@/lib/supabase/client";

export const BUCKET = "photobooth";
export type BoothEvent = { id: string; title: string; subtitle: string; allow_print: boolean; theme: string };
export type BoothPhoto = { id: string; event_id: string; layout: string; shared: boolean; created_at: string };

const EVENT_CACHE = "booth-event";
const client = () => (process.env.NEXT_PUBLIC_SUPABASE_URL ? createClient() : null);

export const photoPath = (eventId: string, id: string) => `${eventId}/${id}.jpg`;
export const photoUrl = (eventId: string, id: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${photoPath(eventId, id)}`;
export const photoPageUrl = (eventId: string, id: string) => `${window.location.origin}/photobooth/p/${eventId}/${id}`;

/** งานที่เปิดอยู่ — เน็ตหลุดใช้ค่าที่จำไว้ล่าสุด, ไม่มีงานเปิด/ยังไม่ติดตั้ง = null */
export async function fetchOpenEvent(): Promise<BoothEvent | null> {
  const db = client();
  if (!db) return null;
  const { data, error, status } = await db.from("booth_events").select("id, title, subtitle, allow_print, theme").eq("is_open", true).maybeSingle();
  if (error && status === 0) {
    try {
      return JSON.parse(localStorage.getItem(EVENT_CACHE) ?? "null") as BoothEvent | null;
    } catch {
      return null;
    }
  }
  if (data) localStorage.setItem(EVENT_CACHE, JSON.stringify(data));
  else localStorage.removeItem(EVENT_CACHE);
  return data;
}

export async function fetchSharedPhotos(eventId: string, limit = 40): Promise<BoothPhoto[] | null> {
  const db = client();
  if (!db) return null;
  const { data } = await db.from("booth_photos").select("*").eq("event_id", eventId).eq("shared", true).order("created_at", { ascending: false }).limit(limit);
  return data;
}

type Job = { id: string; eventId: string; layout: string; shared: boolean; blob: Blob };
export type SendResult = "sent" | "queued" | "rejected";

async function send(job: Job): Promise<SendResult> {
  const db = client();
  if (!db) return "rejected";
  const up = await db.storage.from(BUCKET).upload(photoPath(job.eventId, job.id), job.blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (up.error) {
    // ส่งซ้ำหลังเน็ตหลุดกลางคัน ไฟล์อาจขึ้นไปแล้ว = ผ่าน
    const code = Number((up.error as { statusCode?: string }).statusCode ?? 0);
    if (code !== 409) return code >= 400 && code < 500 && code !== 429 ? "rejected" : "queued";
  }
  const { error, status } = await db.from("booth_photos").insert({ id: job.id, event_id: job.eventId, layout: job.layout, shared: job.shared });
  if (!error || error.code === "23505") return "sent";
  return status >= 400 && status < 500 && status !== 429 ? "rejected" : "queued";
}

function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    const open = indexedDB.open("photobooth", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("queue", { keyPath: "id" });
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("queue", mode);
      const rq = run(tx.objectStore("queue"));
      tx.oncomplete = () => {
        open.result.close();
        res(rq.result);
      };
      tx.onerror = () => rej(tx.error);
    };
  });
}

/** เก็บลงคิวก่อนส่งเสมอ แล้วลบเมื่อสำเร็จ — ปิดเครื่อง/เน็ตหลุดกลางคันภาพไม่หาย และไม่ทิ้งภาพค้างในเครื่องส่วนกลาง */
export async function submitPhoto(job: Job): Promise<SendResult> {
  let saved = true;
  try {
    await store("readwrite", (s) => s.put(job));
  } catch {
    saved = false; // โหมดส่วนตัวของบางเบราว์เซอร์ไม่มี IndexedDB
  }
  const r = await send(job);
  if (saved && r !== "queued") await store("readwrite", (s) => s.delete(job.id));
  return r === "queued" && !saved ? "rejected" : r;
}

let flushing = false;
/** ส่งภาพที่ค้างในคิว คืนจำนวนที่ยังเหลือ */
export async function flushQueue(): Promise<number> {
  if (flushing) return -1;
  flushing = true;
  try {
    const jobs = (await store("readonly", (s) => s.getAll())) as Job[];
    let left = jobs.length;
    for (const j of jobs) {
      if ((await send(j)) === "queued") break;
      await store("readwrite", (s) => s.delete(j.id));
      left--;
    }
    return left;
  } catch {
    return 0;
  } finally {
    flushing = false;
  }
}
