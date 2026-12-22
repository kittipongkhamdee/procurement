"use client";

// ขั้นรับภาพ: QR / ขึ้นจอรวมภาพ (ต้องกดยินยอมเอง) / บันทึก / แชร์ / พิมพ์
import QRCode from "qrcode";
import { useRef, useState } from "react";
import { photoPageUrl, submitPhoto, type BoothEvent, type SendResult } from "@/lib/photobooth/cloud";
import { sizeMm, type Layout } from "@/lib/photobooth/layouts";
import { PhotoboothPrintPanel } from "@/components/photobooth-print-panel";
import { DownloadIcon, PrinterIcon, QrCodeIcon } from "@/components/icons";

export type Output = { file: File; url: string };

export function Finish({ file, url, layout, event, onRestart, onEdit }: Output & { layout: Layout; event: BoothEvent | null; onRestart: () => void; onEdit: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [shared, setShared] = useState(false);
  const [result, setResult] = useState<SendResult | "sending" | null>(null);
  const [canShare] = useState(() => !!navigator.canShare?.({ files: [file] }));
  const printBox = useRef<HTMLDialogElement>(null);
  const mm = sizeMm(layout);

  async function send(share: boolean) {
    if (!event) return;
    setShared(share);
    setResult("sending");
    const id = crypto.randomUUID();
    const r = await submitPhoto({ id, eventId: event.id, layout: layout.id, shared: share, blob: file });
    if (r !== "rejected") setQr(await QRCode.toDataURL(photoPageUrl(event.id, id), { width: 480, margin: 1, color: { dark: "#14302a" } }));
    setResult(r);
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center gap-8 py-4 md:flex-row md:justify-center md:gap-16">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="แผ่นภาพของคุณ" className="booth-stick max-h-[58dvh] max-w-full bg-white p-2 shadow-[0_18px_40px_rgb(20_48_42/.28)] md:max-h-[78dvh]" />

      <div className="flex w-full max-w-sm flex-col gap-3">
        <h1 className="text-3xl">ภาพเสร็จแล้ว!</h1>

        {event && !qr && (
          <>
            <button type="button" className="bt bt-main" disabled={result === "sending"} onClick={() => send(false)}>
              <QrCodeIcon className="h-6 w-6" /> {result === "sending" ? "กำลังส่งภาพ…" : "รับภาพด้วย QR"}
            </button>
            <button type="button" className="bt" disabled={result === "sending"} onClick={() => send(true)}>
              รับ QR และขึ้นจอรวมภาพ
            </button>
            <p className="text-sm">แบบแรก เฉพาะคนที่มี QR เปิดดูได้ แบบที่สอง ทุกคนในงานเห็นภาพบนจอ</p>
            {result === "rejected" && (
              <p role="alert" className="rounded-2xl bg-white p-3 text-sm">
                ส่งภาพไม่สำเร็จ งานอาจปิดรับภาพหรือเต็มแล้ว กดบันทึกลงเครื่องแทนได้
              </p>
            )}
          </>
        )}
        {qr && (
          <div className="flex items-center gap-4 rounded-3xl bg-white p-4" role="status">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR สำหรับรับภาพ" className="h-40 w-40" />
            <div>
              <p className="display text-lg">สแกนรับภาพ</p>
              <p className="text-sm">{result === "queued" ? "เน็ตหลุดอยู่ ภาพจะเปิดได้เมื่อเครื่องนี้ต่อเน็ตแล้วส่งสำเร็จ" : shared ? "ภาพขึ้นจอรวมภาพแล้ว" : "เฉพาะคนที่มี QR นี้เปิดดูได้"}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <a href={url} download={file.name} className="bt">
            <DownloadIcon className="h-5 w-5" /> บันทึก
          </a>
          {canShare && (
            <button type="button" className="bt" onClick={() => void navigator.share({ files: [file] }).catch(() => {})}>
              แชร์
            </button>
          )}
          {(!event || event.allow_print) && (
            <button type="button" className="bt" onClick={() => printBox.current?.showModal()}>
              <PrinterIcon className="h-5 w-5" /> พิมพ์
            </button>
          )}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" className="bt bt-ghost" onClick={onEdit}>
            แก้ไขต่อ
          </button>
          <button type="button" className="bt bt-ink" onClick={onRestart}>
            ถ่ายชุดใหม่
          </button>
        </div>
      </div>

      <dialog ref={printBox} className="m-auto w-full max-w-md rounded-3xl p-6 backdrop:bg-[#14302a]/60" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl">พิมพ์ภาพ</h2>
          <button type="button" className="bt bt-ghost min-h-10 px-3 text-sm" onClick={() => printBox.current?.close()}>
            ปิด
          </button>
        </div>
        <PhotoboothPrintPanel items={[{ url, ...mm }]} />
      </dialog>
    </div>
  );
}
