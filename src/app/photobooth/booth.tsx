"use client";

// ตู้ถ่ายภาพสติ๊กเกอร์ — ลำดับ: ตั้งค่า → ถ่าย → เลือกภาพ → ตกแต่ง → รับภาพ
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSchoolSettings } from "@/lib/school-settings";
import { fetchOpenEvent, flushQueue, type BoothEvent } from "@/lib/photobooth/cloud";
import { exportJpeg, type Decor, type Sheet } from "@/lib/photobooth/compose";
import { layoutById, slotAspect } from "@/lib/photobooth/layouts";
import { LOOKS, LookRenderer, centerCrop, lookById, type Look } from "@/lib/photobooth/looks";
import { beep, shutter, unlockSound } from "@/lib/photobooth/sound";
import { loadStickers } from "@/lib/photobooth/stickers";
import type { Theme } from "@/lib/photobooth/themes";
import { defaultFrame } from "@/lib/photobooth/ui-themes";
import { CameraIcon, CloseIcon, SettingsIcon, UploadIcon } from "@/components/icons";
import { Editor } from "./editor";
import { Finish, type Output } from "./finish";
import { LayoutPanel, LookPanel, ThemeDialog } from "./setup-panels";
import { ThemeShell, stickerUrl, useUiTheme } from "./theme-shell";
import { useCamera } from "./use-camera";
import { useBoothSettings, type BoothSettings } from "./use-settings";

type Step = "setup" | "shoot" | "pick" | "decorate" | "done";
const STEPS: { id: Step; name: string }[] = [
  { id: "shoot", name: "ถ่าย" },
  { id: "pick", name: "เลือกภาพ" },
  { id: "decorate", name: "ตกแต่ง" },
  { id: "done", name: "รับภาพ" },
];
const RAW_MAX = 1600;
const IDLE_SEC = 90;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ตัวปรับสีภาพนิ่ง 1 ตัวใช้ร่วมกัน + จำผลล่าสุดของแต่ละภาพ (เปลี่ยนกรอบไม่ต้องคำนวณใหม่)
// เครื่องช้า: ลดความละเอียดภาพสดทีละขั้น ขั้นสุดท้ายงดปรับผิวเฉพาะภาพสด (ไม่กระทบภาพที่ถ่าย)
const LIVE_MAX = [1080, 720, 480, 480];
let liveTier = 0;

let still: LookRenderer | null = null;
const processed = new WeakMap<HTMLCanvasElement, { key: string; out: HTMLCanvasElement }>();
function processShot(raw: HTMLCanvasElement, look: Look, smooth: number) {
  const key = `${look.id}:${smooth}`;
  const hit = processed.get(raw);
  if (hit?.key === key) return hit.out;
  still ??= new LookRenderer();
  const full = { x: 0, y: 0, w: raw.width, h: raw.height };
  if (!still.render(raw, raw.width, raw.height, full, false, raw.width, raw.height, look, smooth)) {
    still = null; // GPU หลุด: ใช้ภาพดิบไปก่อน ครั้งหน้าสร้างตัวใหม่
    return raw;
  }
  const out = document.createElement("canvas");
  out.width = raw.width;
  out.height = raw.height;
  out.getContext("2d")!.drawImage(still.canvas, 0, 0);
  processed.set(raw, { key, out });
  return out;
}

function grab(src: CanvasImageSource, sw: number, sh: number, aspect: number, mirror: boolean) {
  const c = centerCrop(sw, sh, aspect);
  const k = Math.min(1, RAW_MAX / Math.max(c.w, c.h));
  const out = document.createElement("canvas");
  out.width = Math.round(c.w * k);
  out.height = Math.round(c.h * k);
  const ctx = out.getContext("2d")!;
  if (mirror) {
    ctx.translate(out.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, c.x, c.y, c.w, c.h, 0, 0, out.width, out.height);
  return out;
}

/** แสดง canvas ที่มีอยู่แล้วเป็นภาพย่อ */
function Thumb({ source, className }: { source: HTMLCanvasElement; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const k = Math.min(1, 480 / source.width);
    c.width = source.width * k;
    c.height = source.height * k;
    c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
  }, [source]);
  return <canvas ref={ref} className={className} />;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-6 w-6 accent-[var(--pink)]" />
    </label>
  );
}

function SettingsDialog({
  open,
  onClose,
  settings,
  update,
  event,
  schoolName,
}: {
  open: boolean;
  onClose: () => void;
  settings: BoothSettings;
  update: (p: Partial<BoothSettings>) => void;
  event: BoothEvent | null;
  schoolName: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()} className="m-auto max-h-[90dvh] w-full max-w-md rounded-3xl bg-white p-6 text-[var(--ink)] backdrop:bg-black/60">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl">ตั้งค่าเครื่องนี้</h2>
        <button type="button" aria-label="ปิด" className="bt bt-ghost min-h-11 px-3" onClick={() => ref.current?.close()}>
          <CloseIcon className="h-5 w-5" />
        </button>
      </div>
      <Toggle label="ถ่ายเผื่อเลือก 2 ภาพ" checked={settings.extra} onChange={(extra) => update({ extra })} />
      <Toggle label="แฟลชจากหน้าจอ" checked={settings.flash} onChange={(flash) => update({ flash })} />
      <Toggle label="เสียงนับถอยหลัง" checked={settings.sound} onChange={(sound) => update({ sound })} />
      <Toggle label="กลับซ้ายขวาแบบกระจก (กล้องหน้า)" checked={settings.mirror} onChange={(mirror) => update({ mirror })} />
      <Toggle label={`โหมดตู้: เริ่มใหม่เองเมื่อไม่มีคนใช้ ${IDLE_SEC} วินาที`} checked={settings.kiosk} onChange={(kiosk) => update({ kiosk })} />
      <div className="mt-3 border-t border-[var(--mint)] pt-3">
        {event ? (
          <p className="text-sm">ข้อความบนแผ่นภาพมาจากงานที่เปิดอยู่: {event.title}</p>
        ) : (
          <div className="space-y-3 text-sm">
            <label className="block">
              ข้อความบรรทัดแรก
              <input value={settings.title} placeholder={schoolName} maxLength={120} className="mt-1 min-h-12 w-full rounded-xl border border-[var(--leaf)] px-3 text-base" onChange={(e) => update({ title: e.target.value })} />
            </label>
            <label className="block">
              ข้อความบรรทัดสอง
              <input
                value={settings.subtitle}
                placeholder="ชื่องานหรือกิจกรรม"
                maxLength={120}
                className="mt-1 min-h-12 w-full rounded-xl border border-[var(--leaf)] px-3 text-base"
                onChange={(e) => update({ subtitle: e.target.value })}
              />
            </label>
          </div>
        )}
      </div>
      {open && document.fullscreenEnabled && (
        <button type="button" className="bt bt-ink mt-4 w-full" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
          เปิด/ปิดเต็มจอ
        </button>
      )}
    </dialog>
  );
}

export function Booth() {
  const { schoolName, logoUrl } = useSchoolSettings();
  const [settings, update] = useBoothSettings();
  const cam = useCamera();
  const { videoRef } = cam;
  const [event, setEvent] = useState<BoothEvent | null>(null);
  const [step, setStep] = useState<Step>("setup");
  const [layoutId, setLayoutId] = useState("strip4");
  const [lookId, setLookId] = useState("natural");
  const [smooth, setSmooth] = useState(0.4);
  const ui = useUiTheme(event);
  const [frame, setFrame] = useState<Theme | null>(null); // null = กรอบเริ่มต้นของธีมงาน
  const theme = frame ?? defaultFrame(ui);
  const [showThemes, setShowThemes] = useState(false);
  const [raws, setRaws] = useState<HTMLCanvasElement[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [decor, setDecor] = useState<Decor[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [shotNo, setShotNo] = useState(0);
  const [flash, setFlash] = useState<"off" | "on" | "fade">("off");
  const [output, setOutput] = useState<Output | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [font, setFont] = useState("sans-serif");
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const liveCanvas = useRef<HTMLCanvasElement>(null);
  const lookThumbs = useRef<(HTMLCanvasElement | null)[]>([]);
  const run = useRef(0);

  const layout = layoutById(layoutId);
  const look = lookById(lookId);
  const aspect = slotAspect(layout);
  const total = layout.shots + (settings.extra ? 2 : 0);
  const mirror = cam.isFront && settings.mirror;
  const live = step === "setup" || step === "shoot";
  const [today] = useState(() => new Date().toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" }));

  // ฟอนต์สำหรับวาดลง canvas ต้องโหลดเสร็จก่อน ไม่งั้นข้อความบนแผ่นภาพเป็นฟอนต์สำรอง
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // เอาเฉพาะชื่อแรก: ตัวถัดไปคือฟอนต์สำรองของ next/font ที่อิง Arial ในเครื่อง ซึ่ง Android/Linux ไม่มี แล้ว fonts.load จะล้มทั้งชุด
    const family = getComputedStyle(el).getPropertyValue("--font-mitr").split(",")[0].trim();
    if (family) {
      const use = () => setFont(`${family}, sans-serif`);
      void Promise.all([400, 500, 600].map((w) => document.fonts.load(`${w} 40px ${family}`, "กขAB12"))).then(use, use);
    }
    void loadStickers();
  }, []);

  useEffect(() => {
    if (!logoUrl) return;
    const img = new Image();
    img.crossOrigin = "anonymous"; // ไม่งั้น canvas ถูกล็อกแล้วส่งออกไฟล์ไม่ได้
    img.onload = () => setLogo(img);
    img.src = logoUrl;
  }, [logoUrl]);

  useEffect(() => {
    const tick = () => {
      void fetchOpenEvent().then(setEvent, () => {});
      void flushQueue();
    };
    tick();
    const t = setInterval(tick, 60_000);
    window.addEventListener("online", tick);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", tick);
    };
  }, []);

  // กันจอดับระหว่างตั้งตู้ทิ้งไว้
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const ask = () => {
      if (document.visibilityState === "visible")
        navigator.wakeLock?.request("screen").then(
          (l) => (lock = l),
          () => {},
        );
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);

  // ภาพสดผ่านตัวปรับสีเดียวกับภาพจริง + ภาพย่อของแต่ละโทนสี
  useEffect(() => {
    const canvas = liveCanvas.current;
    const video = videoRef.current;
    if (!live || !canvas || !video) return;
    const r = new LookRenderer(canvas);
    const small = new LookRenderer();
    const lk = lookById(lookId);
    let raf = 0;
    let frame = 0;
    let last = 0;
    let slow = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = now - last;
      last = now;
      slow = dt > 45 && dt < 1500 ? slow + 1 : 0;
      if (slow > 8 && liveTier < LIVE_MAX.length - 1) {
        liveTier++;
        slow = 0;
      }
      const [vw, vh] = [video.videoWidth, video.videoHeight];
      if (video.readyState < 2 || !vw) return;
      const crop = centerCrop(vw, vh, aspect);
      const k = Math.min(1, LIVE_MAX[liveTier] / Math.max(crop.w, crop.h));
      r.render(video, vw, vh, crop, mirror, Math.round(crop.w * k), Math.round(crop.h * k), lk, liveTier === LIVE_MAX.length - 1 ? 0 : smooth);
      if (frame++ % 6 === 0) {
        const i = ((frame / 6) | 0) % LOOKS.length;
        const ctx = lookThumbs.current[i]?.getContext("2d");
        if (ctx && small.render(video, vw, vh, centerCrop(vw, vh, 1), mirror, 160, 160, LOOKS[i], 0)) ctx.drawImage(small.canvas, 0, 0);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [live, videoRef, aspect, mirror, lookId, smooth]);

  const reset = useCallback(() => {
    run.current++;
    setRaws([]);
    setPicked([]);
    setDecor([]);
    setOutput(null);
    setCount(null);
    setFlash("off");
    setNotice("");
    setFrame(null);
    setStep("setup");
  }, []);

  /** ถ่ายตามจำนวนช่อง — only = ถ่ายซ้ำเฉพาะภาพนั้น */
  const shoot = useCallback(
    async (only?: number) => {
      const video = videoRef.current;
      if (!video || cam.state.status !== "ready") return;
      unlockSound();
      const my = ++run.current;
      const list = only === undefined ? [] : [...raws];
      if (only === undefined) {
        setRaws([]);
        setDecor([]);
      }
      setStep("shoot");
      const targets = only === undefined ? Array.from({ length: total }, (_, i) => i) : [only];
      for (const i of targets) {
        setShotNo(i + 1);
        for (let c: number = settings.countdown; c > 0; c--) {
          setCount(c);
          if (settings.sound) beep(c === 1 ? 1320 : 880);
          await sleep(1000);
          if (my !== run.current) return;
        }
        setCount(null);
        if (settings.flash) {
          setFlash("on"); // เปิดจอขาวก่อนเก็บภาพ ให้แสงตกหน้าและกล้องปรับแสงทัน
          await sleep(220);
          if (my !== run.current) return;
        }
        if (!video.videoWidth) {
          setNotice("กล้องหยุดทำงานระหว่างถ่าย");
          setFlash("off");
          return setStep("setup");
        }
        list[i] = grab(video, video.videoWidth, video.videoHeight, aspect, mirror);
        if (settings.sound) shutter();
        setFlash("fade");
        setRaws([...list]);
        await sleep(only === undefined ? 1100 : 600);
        if (my !== run.current) return;
      }
      setFlash("off");
      if (only === undefined) setPicked(list.length === layout.shots ? list.map((_, i) => i) : []);
      setStep("pick");
    },
    [videoRef, cam.state.status, raws, total, settings, aspect, mirror, layout.shots],
  );

  async function importFiles(files: FileList | null) {
    if (!files?.length) return;
    setNotice("");
    const out: HTMLCanvasElement[] = [];
    for (const f of [...files].slice(0, 12)) {
      const url = URL.createObjectURL(f);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        out.push(grab(img, img.naturalWidth, img.naturalHeight, aspect, false));
      } catch {
        setNotice("บางไฟล์เปิดไม่ได้ ใช้ภาพ JPG หรือ PNG");
      }
      URL.revokeObjectURL(url);
    }
    if (out.length < layout.shots) return setNotice(`แบบนี้ใช้ ${layout.shots} ภาพ เลือกมาได้ ${out.length} ภาพ`);
    setRaws(out);
    setPicked(out.length === layout.shots ? out.map((_, i) => i) : []);
    setDecor([]);
    setStep("pick");
  }

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // รีโมตเลื่อนสไลด์/คีย์บอร์ดเป็นปุ่มชัตเตอร์
  useEffect(() => {
    if (step !== "setup" || showSettings || showThemes) return;
    const on = (e: KeyboardEvent) => {
      if (![" ", "Enter", "PageDown"].includes(e.key) || (e.target as HTMLElement).closest("button,input,a,select,summary,label")) return;
      e.preventDefault();
      void shoot();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [step, showSettings, showThemes, shoot]);

  // โหมดตู้: ล้างภาพของคนก่อนหน้าเมื่อไม่มีคนใช้
  useEffect(() => {
    if (!settings.kiosk || step === "setup" || step === "shoot") return;
    let t = setTimeout(reset, IDLE_SEC * 1000);
    const poke = () => {
      clearTimeout(t);
      t = setTimeout(reset, IDLE_SEC * 1000);
    };
    window.addEventListener("pointerdown", poke);
    window.addEventListener("keydown", poke);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", poke);
      window.removeEventListener("keydown", poke);
    };
  }, [settings.kiosk, step, reset]);

  const title = event?.title ?? (settings.title.trim() || schoolName);
  const subtitle = event ? event.subtitle : settings.subtitle.trim();
  const sheet = useMemo<Sheet>(
    () => ({ layout, theme, shots: step === "decorate" ? picked.map((i) => processShot(raws[i], look, smooth)) : [], title, subtitle, date: today, logo, font }),
    [layout, theme, step, picked, raws, look, smooth, title, subtitle, today, logo, font],
  );

  async function finish() {
    setBusy(true);
    setNotice("");
    try {
      await loadStickers();
      const file = new File([await exportJpeg(sheet, decor)], `photobooth-${Date.now()}.jpg`, { type: "image/jpeg" });
      setOutput({ file, url: URL.createObjectURL(file) });
      setStep("done");
    } catch {
      setNotice("สร้างไฟล์ภาพไม่สำเร็จ ลองกดอีกครั้ง");
    }
    setBusy(false);
  }

  useEffect(() => {
    if (output) return () => URL.revokeObjectURL(output.url);
  }, [output]);

  const stepIndex = step === "setup" ? 0 : STEPS.findIndex((s) => s.id === step);
  const inLine = typeof navigator !== "undefined" && /\bLine\//i.test(navigator.userAgent);

  return (
    <ThemeShell theme={ui} calm={step !== "setup"}>
      <div ref={root} className={`flex flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:px-8 ${step === "decorate" ? "fixed inset-0 overflow-hidden" : "flex-1"}`}>
        <header className={`mb-3 flex shrink-0 items-center gap-3 ${ui.lights ? "pt-4" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={stickerUrl(ui.stickers[0])} alt="" className="h-11 shrink-0 md:h-14" />
          <div className="min-w-0 flex-1">
            <p className="display truncate text-lg leading-snug md:text-2xl">{title}</p>
            {subtitle && <p className="truncate text-sm">{subtitle}</p>}
          </div>
          {step !== "setup" && (
            <ol className="hidden items-center gap-1 text-sm lg:flex" aria-label="ขั้นตอน">
              {STEPS.map((s, i) => (
                <li
                  key={s.id}
                  aria-current={i === stepIndex ? "step" : undefined}
                  className={`rounded-full px-3 py-1.5 ${i === stepIndex ? "bg-[var(--on)] text-[var(--page)]" : i < stepIndex ? "bg-[var(--leaf)] text-[var(--ink)]" : ""}`}
                >
                  {s.name}
                </li>
              ))}
            </ol>
          )}
          {step === "setup" ? (
            <>
              {event && (
                <Link href="/photobooth/wall" className="bt bt-ghost min-h-11 px-3 text-sm">
                  จอรวมภาพ
                </Link>
              )}
              <button type="button" className="bt min-h-11 px-3 text-sm md:px-4" onClick={() => setShowThemes(true)}>
                <span className="h-5 w-5 rounded-full border-2 border-white shadow-[0_0_0_1px_var(--leaf)]" style={{ background: `linear-gradient(135deg, ${ui.page} 50%, ${ui.main} 50%)` }} aria-hidden />
                <span className="max-sm:sr-only">ธีม{ui.name}</span>
              </button>
              <button type="button" aria-label="ตั้งค่า" className="bt min-h-11 w-11 px-0" onClick={() => setShowSettings(true)}>
                <SettingsIcon className="h-5 w-5" />
              </button>
            </>
          ) : (
            step !== "done" && (
              <button type="button" className="bt bt-ghost min-h-11 px-3 text-sm" onClick={reset}>
                เริ่มใหม่
              </button>
            )
          )}
        </header>

        {notice && (
          <p role="alert" className="mb-3 rounded-2xl bg-white px-4 py-3 text-sm">
            {notice}
          </p>
        )}

        {live && (
          <main
            className={
              step === "setup"
                ? "mx-auto grid w-full max-w-[120rem] flex-1 content-start gap-4 lg:grid-cols-[clamp(13.5rem,18vw,21rem)_minmax(0,1fr)_clamp(13.5rem,18vw,21rem)] lg:content-center lg:items-center lg:gap-6 xl:gap-8"
                : "flex flex-1 flex-col gap-4 lg:flex-row lg:gap-8"
            }
          >
            {step === "setup" && <LayoutPanel value={layoutId} onChange={setLayoutId} />}
            <div key="stage" className={step === "setup" ? "max-lg:contents lg:flex lg:flex-col lg:items-center lg:gap-5" : "flex flex-1 items-center justify-center"}>
              <div
                className="relative order-1 mx-auto overflow-hidden rounded-[1.75rem] lg:order-none border-[6px] border-white bg-[var(--ink)] shadow-[0_14px_36px_rgb(0_0_0/.22)]"
                style={{ aspectRatio: aspect, width: `min(100%, calc((100dvh - ${step === "setup" ? "13.5rem" : "9rem"}) * ${aspect}))`, maxHeight: step === "setup" ? undefined : "80dvh" }}
              >
                <canvas ref={liveCanvas} className="h-full w-full object-cover" />
                {cam.state.status === "starting" && <p className="absolute inset-0 grid place-items-center text-white">กำลังเปิดกล้อง…</p>}
                {cam.state.status === "error" && (
                  <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-[var(--ink)] p-5 text-center text-white">
                    <p className="display text-xl">{cam.state.message}</p>
                    <p className="max-w-sm text-sm">{cam.state.help}</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <button type="button" className="bt" onClick={() => void cam.retry()}>
                        ลองอีกครั้ง
                      </button>
                      {inLine && (
                        <a className="bt" href="/photobooth?openExternalBrowser=1">
                          เปิดในเบราว์เซอร์
                        </a>
                      )}
                    </div>
                  </div>
                )}
                {count !== null && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center" role="timer" aria-live="assertive">
                    <span key={`${shotNo}-${count}`} className="booth-count">
                      {count}
                    </span>
                  </div>
                )}
                {step === "shoot" && (
                  <span className="display absolute left-3 top-3 rounded-full bg-[var(--sun)] px-4 py-1.5 text-sm text-[var(--ink)]">
                    ภาพที่ {shotNo} จาก {total}
                  </span>
                )}
                {step === "setup" && cam.canSwitch && (
                  <button type="button" aria-label="สลับกล้อง" className="bt bt-round absolute right-3 top-3" onClick={cam.next}>
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M4 11a8 8 0 0114-4l2 2M20 4v5h-5M20 13a8 8 0 01-14 4l-2-2M4 20v-5h5" />
                    </svg>
                  </button>
                )}
              </div>
              {step === "setup" && (
                <div className="booth-panel sticky bottom-3 z-10 order-4 flex w-full items-center gap-2 !p-2 shadow-[0_8px_24px_rgb(0_0_0/.18)] lg:static lg:order-none lg:w-auto lg:gap-3">
                  <div className="flex shrink-0 rounded-2xl bg-[var(--mint)] p-1" role="group" aria-label="นับถอยหลัง (วินาที)">
                    {([3, 5, 10] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-label={`นับถอยหลัง ${n} วินาที`}
                        aria-pressed={settings.countdown === n}
                        className="display min-h-12 min-w-9 rounded-xl px-2 text-sm aria-pressed:bg-[var(--ink)] aria-pressed:text-white lg:min-w-12 xl:px-3"
                        onClick={() => update({ countdown: n })}
                      >
                        {n}
                        <span className="max-xl:hidden"> วินาที</span>
                      </button>
                    ))}
                  </div>
                  <button type="button" className="bt bt-main min-w-0 flex-1 px-3 lg:min-w-60 lg:text-xl" disabled={cam.state.status !== "ready"} onClick={() => void shoot()}>
                    <CameraIcon className="h-6 w-6 shrink-0" /> ถ่าย {total} ภาพ
                  </button>
                  <label className="bt min-h-14 shrink-0 cursor-pointer bg-[var(--mint)] px-4 text-sm">
                    <UploadIcon className="h-5 w-5" />
                    <span className="max-xl:sr-only">เลือกจากเครื่อง</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        void importFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              )}
            </div>

            {step === "setup" ? (
              <LookPanel value={lookId} onChange={setLookId} smooth={smooth} setSmooth={setSmooth} thumbs={lookThumbs} />
            ) : (
              <div className="flex shrink-0 justify-center gap-2 lg:w-28 lg:flex-col">
                {Array.from({ length: Math.max(total, raws.length) }, (_, i) => (
                  <div key={i} className="max-w-24 flex-1 overflow-hidden rounded-xl border-[3px] border-white bg-[var(--leaf)] lg:flex-none" style={{ aspectRatio: aspect }}>
                    {raws[i] && <Thumb source={raws[i]} className="h-full w-full object-cover" />}
                  </div>
                ))}
              </div>
            )}
          </main>
        )}

        {step === "pick" && (
          <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col">
            <h1 className="text-2xl">{raws.length > layout.shots ? `เลือก ${layout.shots} ภาพที่ชอบ` : "ภาพของคุณ"}</h1>
            <p className="mb-4 text-sm">แตะตามลำดับที่อยากให้เรียงบนแผ่น แตะซ้ำเพื่อเอาออก</p>
            <div className={`grid gap-3 ${raws.length === 1 ? "mx-auto w-full max-w-md grid-cols-1" : "grid-cols-2 sm:grid-cols-3"}`}>
              {raws.map((r, i) => {
                const at = picked.indexOf(i);
                return (
                  <div key={i} className="relative">
                    <button
                      type="button"
                      aria-pressed={at >= 0}
                      aria-label={`ภาพที่ ${i + 1}${at >= 0 ? ` อยู่ช่องที่ ${at + 1}` : ""}`}
                      className="opt block w-full overflow-hidden disabled:opacity-60"
                      disabled={at < 0 && picked.length >= layout.shots}
                      onClick={() => setPicked(at >= 0 ? picked.filter((p) => p !== i) : [...picked, i])}
                    >
                      <Thumb source={processShot(r, look, smooth)} className="block w-full rounded-[.65rem]" />
                    </button>
                    {at >= 0 && <span className="display pointer-events-none absolute left-3 top-3 grid h-10 w-10 place-items-center rounded-full border-[3px] border-white bg-[var(--pink)] text-lg text-white">{at + 1}</span>}
                    {cam.state.status === "ready" && (
                      <button type="button" className="bt bt-ink absolute bottom-3 right-3 min-h-11 px-3 text-sm" onClick={() => void shoot(i)}>
                        ถ่ายซ้ำ
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="sticky bottom-3 mt-auto pt-5">
              <button type="button" className="bt bt-main mx-auto flex w-full max-w-md" disabled={picked.length !== layout.shots} onClick={() => setStep("decorate")}>
                {picked.length === layout.shots ? "ไปตกแต่ง" : `เลือกแล้ว ${picked.length} จาก ${layout.shots}`}
              </button>
            </div>
          </main>
        )}

        {step === "decorate" && (
          <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col">
            <Editor sheet={sheet} decor={decor} setDecor={setDecor} setTheme={setFrame} look={lookId} smooth={smooth} setLook={setLookId} setSmooth={setSmooth} />
            <div className="flex shrink-0 gap-2 pt-3 md:justify-end">
              <button type="button" className="bt" onClick={() => setStep("pick")}>
                กลับไปเลือกภาพ
              </button>
              <button type="button" className="bt bt-main flex-1 md:w-[24rem] md:flex-none" disabled={busy} onClick={finish}>
                {busy ? "กำลังสร้างภาพ…" : "เสร็จแล้ว"}
              </button>
            </div>
          </main>
        )}

        {step === "done" && output && <Finish {...output} layout={layout} event={event} onRestart={reset} onEdit={() => setStep("decorate")} />}

        <video ref={videoRef} muted playsInline autoPlay aria-hidden className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0" />
        {flash !== "off" && <div className={`pointer-events-none fixed inset-0 z-50 bg-white ${flash === "fade" ? "booth-flash" : ""}`} aria-hidden />}
        <SettingsDialog open={showSettings} onClose={() => setShowSettings(false)} settings={settings} update={update} event={event} schoolName={schoolName} />
        <ThemeDialog open={showThemes} onClose={() => setShowThemes(false)} current={ui} chosen={settings.uiTheme} onChoose={(uiTheme) => update({ uiTheme })} event={event} />
      </div>
    </ThemeShell>
  );
}
