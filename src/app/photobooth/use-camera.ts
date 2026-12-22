"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CameraState = { status: "starting" | "ready" | "error"; message?: string; help?: string };

function explain(err: unknown): CameraState {
  const name = err instanceof Error ? err.name : "";
  if (!navigator.mediaDevices) return { status: "error", message: "เบราว์เซอร์นี้เปิดกล้องไม่ได้", help: "เปิดหน้านี้ด้วย Chrome หรือ Safari ผ่านลิงก์ที่ขึ้นต้นด้วย https" };
  if (name === "NotAllowedError") return { status: "error", message: "ยังไม่ได้อนุญาตให้ใช้กล้อง", help: "กดไอคอนหน้าช่องที่อยู่เว็บ เลือก “อนุญาต” กล้อง แล้วลองอีกครั้ง" };
  if (name === "NotReadableError") return { status: "error", message: "กล้องถูกแอปอื่นใช้อยู่", help: "ปิดแอปที่ใช้กล้อง เช่น Zoom หรือ LINE แล้วลองอีกครั้ง" };
  if (name === "NotFoundError") return { status: "error", message: "ไม่พบกล้องในเครื่องนี้", help: "เสียบกล้องแล้วลองอีกครั้ง หรือเลือกภาพจากเครื่องแทน" };
  return { status: "error", message: "เปิดกล้องไม่สำเร็จ", help: "ลองอีกครั้ง หรือเลือกภาพจากเครื่องแทน" };
}

export function useCamera() {
  // ต้องวาง <video ref={videoRef}> ไว้ในหน้าจริง (ซ่อนได้) — Safari หยุดส่งภาพให้ video ที่ไม่ได้อยู่ในหน้า
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CameraState>({ status: "starting" });
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>();
  const [isFront, setIsFront] = useState(true);
  const stream = useRef<MediaStream | null>(null);
  const ticket = useRef(0);

  const start = useCallback(
    async (want?: { deviceId?: string; facing?: "user" | "environment" }) => {
      const my = ++ticket.current;
      stream.current?.getTracks().forEach((t) => t.stop());
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            ...(want?.deviceId ? { deviceId: { exact: want.deviceId } } : { facingMode: want?.facing ?? "user" }),
            width: { ideal: 1920 },
            height: { ideal: 1440 },
            frameRate: { ideal: 30 },
          },
        });
        const video = videoRef.current;
        if (my !== ticket.current || !video) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        const track = s.getVideoTracks()[0];
        const cfg = track.getSettings();
        // ถอดสายกล้อง/ระบบยึดกล้องคืน
        track.onended = () => setState({ status: "error", message: "สัญญาณกล้องหลุด", help: "ตรวจสายกล้องแล้วกดลองอีกครั้ง" });
        video.srcObject = s;
        await video.play();
        const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
        if (my !== ticket.current) return;
        setDevices(list);
        setDeviceId(cfg.deviceId);
        setIsFront(cfg.facingMode ? cfg.facingMode !== "environment" : !/back|rear|หลัง/i.test(track.label));
        setState({ status: "ready" });
      } catch (e) {
        if (my === ticket.current) setState(explain(e));
      }
    },
    [],
  );

  useEffect(() => {
    // เปิดกล้องครั้งแรกเมื่อเข้าหน้า (ผลลัพธ์ตั้ง state หลัง await)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start();
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- ตัวนับ ไม่ใช่ node: ต้องใช้ค่าล่าสุดเพื่อยกเลิกคำขอที่ค้าง
      ticket.current++;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [start]);

  /** สลับไปกล้องถัดไป (มือถือ = หน้า/หลัง) */
  const next = useCallback(() => {
    if (devices.length < 2) return;
    if (devices.length > 2 && /android|iphone|ipad/i.test(navigator.userAgent)) return void start({ facing: isFront ? "environment" : "user" });
    const i = devices.findIndex((d) => d.deviceId === deviceId);
    void start({ deviceId: devices[(i + 1) % devices.length].deviceId });
  }, [devices, deviceId, isFront, start]);

  return { videoRef, state, isFront, canSwitch: devices.length > 1, next, retry: () => start() };
}
