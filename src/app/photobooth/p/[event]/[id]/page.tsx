"use client";

// หน้ารับภาพจาก QR
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchOpenEvent, photoUrl, type BoothEvent } from "@/lib/photobooth/cloud";
import { ThemeShell, useUiTheme } from "../../../theme-shell";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export default function PhotoPage() {
  const { event, id } = useParams<{ event: string; id: string }>();
  const valid = UUID.test(event) && UUID.test(id);
  const [missing, setMissing] = useState(!valid);
  const [tryNo, setTryNo] = useState(0);
  const [busy, setBusy] = useState(false);
  const [openEvent, setOpenEvent] = useState<BoothEvent | null>(null);
  const ui = useUiTheme(openEvent);
  useEffect(() => {
    void fetchOpenEvent().then(setOpenEvent, () => {});
  }, []);
  const url = valid ? photoUrl(event, id) : "";

  async function save() {
    setBusy(true);
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], `photobooth-${id.slice(0, 8)}.jpg`, { type: "image/jpeg" });
      // มือถือ: แผ่นแชร์มี "บันทึกรูปภาพ" ลงคลังภาพโดยตรง
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) window.open(url, "_blank");
    }
    setBusy(false);
  }

  return (
    <ThemeShell theme={ui}>
      <main className="flex flex-1 flex-col items-center gap-5 p-5">
        {missing ? (
          <div className="my-auto max-w-sm text-center">
            <h1 className="text-2xl">ยังเปิดภาพนี้ไม่ได้</h1>
            <p className="my-4">ถ้าเพิ่งถ่าย ภาพอาจกำลังส่งขึ้นระบบ รอสักครู่แล้วลองใหม่ ถ้าถ่ายไว้นานแล้ว ภาพอาจถูกผู้ดูแลงานลบ</p>
            {valid && (
              <button
                type="button"
                className="bt bt-main"
                onClick={() => {
                  setTryNo((n) => n + 1);
                  setMissing(false);
                }}
              >
                ลองอีกครั้ง
              </button>
            )}
          </div>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={tryNo ? `${url}?r=${tryNo}` : url} alt="ภาพจากตู้ถ่ายภาพ" onError={() => setMissing(true)} className="booth-stick max-h-[72dvh] max-w-full bg-white p-2 shadow-[0_18px_40px_rgb(20_48_42/.28)]" />
            <button type="button" className="bt bt-main w-full max-w-sm" disabled={busy} onClick={save}>
              {busy ? "กำลังเตรียมภาพ…" : "บันทึกภาพ"}
            </button>
            <Link href="/photobooth" className="bt bt-ghost text-sm">
              ถ่ายภาพของฉันเอง
            </Link>
          </>
        )}
      </main>
    </ThemeShell>
  );
}
