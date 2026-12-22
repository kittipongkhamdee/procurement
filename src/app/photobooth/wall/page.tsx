"use client";

// จอรวมภาพของงาน — เปิดบนโปรเจกเตอร์/ทีวี แสดงเฉพาะภาพที่เจ้าของกดยินยอม
import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { fetchOpenEvent, fetchSharedPhotos, photoUrl, type BoothEvent, type BoothPhoto } from "@/lib/photobooth/cloud";
import { ThemeShell, useUiTheme } from "../theme-shell";

export default function WallPage() {
  const [event, setEvent] = useState<BoothEvent | null | undefined>();
  const ui = useUiTheme(event);
  const [photos, setPhotos] = useState<BoothPhoto[]>([]);
  const [at, setAt] = useState(0);
  const [qr, setQr] = useState("");

  useEffect(() => {
    let on = true;
    let newest = "";
    const load = async () => {
      if (document.hidden) return;
      const ev = await fetchOpenEvent();
      const list = ev ? await fetchSharedPhotos(ev.id) : [];
      if (!on) return;
      setEvent(ev);
      if (!list) return; // เน็ตสะดุด คงภาพเดิมไว้
      setPhotos(list);
      if (list[0] && list[0].id !== newest) {
        newest = list[0].id;
        setAt(0); // ภาพใหม่ขึ้นเด่นทันที
      }
    };
    void load();
    void QRCode.toDataURL(`${window.location.origin}/photobooth`, { width: 320, margin: 1, color: { dark: "#14302a" } }).then((u) => on && setQr(u));
    const a = setInterval(load, 8000);
    const b = setInterval(() => setAt((n) => n + 1), 7000);
    return () => {
      on = false;
      clearInterval(a);
      clearInterval(b);
    };
  }, []);

  const hero = photos.length ? photos[at % photos.length] : null;

  return (
    <ThemeShell theme={ui}>
      <main className="flex h-dvh flex-col gap-4 overflow-hidden p-5 lg:p-8">
        <header className="flex shrink-0 items-center gap-5">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl lg:text-4xl">{event?.title ?? "จอรวมภาพ"}</h1>
            {event?.subtitle && <p className="truncate lg:text-xl">{event.subtitle}</p>}
          </div>
          <Link href="/photobooth" className="flex items-center gap-3 rounded-2xl bg-white p-2 pr-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img src={qr} alt="" className="h-16 w-16 lg:h-24 lg:w-24" />}
            <span className="display lg:text-lg">ถ่ายภาพ</span>
          </Link>
        </header>
        {hero ? (
          <div className="flex min-h-0 flex-1 gap-6">
            <div className="hidden h-full shrink-0 items-center md:flex">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={hero.id} src={photoUrl(hero.event_id, hero.id)} alt="" className="booth-stick max-h-[94%] bg-white p-2 shadow-[0_18px_40px_rgb(20_48_42/.28)]" />
            </div>
            <div className="min-h-0 flex-1 columns-2 gap-3 overflow-hidden max-md:overflow-y-auto sm:columns-3 lg:columns-5">
              {photos.map((p) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={p.id} src={photoUrl(p.event_id, p.id)} alt="" loading="lazy" className="mb-3 w-full break-inside-avoid rounded-sm bg-white p-1" />
              ))}
            </div>
          </div>
        ) : (
          <div className="grid flex-1 place-items-center text-center">
            <p className="display text-2xl">{event === undefined ? "กำลังโหลด…" : event ? "รอภาพแรกของงาน" : "ยังไม่มีงานที่เปิดอยู่"}</p>
          </div>
        )}
      </main>
    </ThemeShell>
  );
}
