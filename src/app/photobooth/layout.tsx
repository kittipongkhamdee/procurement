// ตู้ถ่ายภาพสติ๊กเกอร์ออนไลน์ — หน้าสาธารณะ อยู่นอก (dashboard) จึงไม่ต้องล็อกอิน (เหมือน /survey)
import type { Metadata, Viewport } from "next";
import { Mitr } from "next/font/google";
import "./photobooth.css";

const mitr = Mitr({ variable: "--font-mitr", subsets: ["latin", "thai"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "ตู้ถ่ายภาพสติ๊กเกอร์ออนไลน์",
  description: "ถ่ายภาพ เลือกกรอบ ตกแต่ง แล้วรับภาพผ่าน QR หรือพิมพ์เป็นสติ๊กเกอร์",
  robots: { index: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#d5efe2" };

export default function PhotoboothLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${mitr.variable} booth flex min-h-dvh flex-1 flex-col`}>{children}</div>;
}
