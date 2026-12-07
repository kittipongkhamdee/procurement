// รับผลกลับจาก Google (OAuth) — แลก code เป็น session แล้วพาเข้าระบบ
// - เข้าสู่ระบบด้วย Google: อีเมลตรงกับผู้ใช้เดิม (Google ยืนยันอีเมลแล้ว) → Supabase ผูกเข้ากับผู้ใช้เดิมให้อัตโนมัติ เข้าได้ทันที
//   ไม่เคยมีบัญชี → Supabase สร้างผู้ใช้ใหม่ และตัวกระตุ้นฐานข้อมูล (proc_handle_new_user) สร้างโปรไฟล์ "ครู/รออนุมัติ"
//   ให้เอง — เข้าได้แค่หน้า "รอการอนุมัติ" จนกว่าแอดมินจะอนุมัติที่หน้าจัดการผู้ใช้ (ไม่ต้องปฏิเสธที่นี่)
// - ผูกบัญชีจากหน้าโปรไฟล์ (next=/profile...): ผู้ใช้ล็อกอินอยู่แล้ว ผลคือเพิ่มตัวตน Google เข้าบัญชีเดิม
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

function loginError(origin: string, message: string) {
  return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next") ?? "/?welcome=1";
  // กัน open redirect: อนุญาตเฉพาะเส้นทางภายในเว็บ
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  const oauthError = searchParams.get("error_description") ?? searchParams.get("error");
  if (oauthError) {
    return next.startsWith("/profile")
      ? NextResponse.redirect(`${origin}/profile?google_error=${encodeURIComponent(oauthError)}`)
      : loginError(origin, `เข้าสู่ระบบด้วย Google ไม่สำเร็จ: ${oauthError}`);
  }
  if (!code) return loginError(origin, "ไม่พบข้อมูลยืนยันตัวตนจาก Google กรุณาลองใหม่");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return next.startsWith("/profile")
      ? NextResponse.redirect(`${origin}/profile?google_error=${encodeURIComponent(error?.message ?? "ผูกบัญชีไม่สำเร็จ")}`)
      : loginError(origin, "เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่");
  }

  const identities = data.user.identities ?? [];
  const hasPasswordIdentity = identities.some((i) => i.provider === "email");

  if (!next.startsWith("/profile")) {
    await supabase.rpc("proc_log_activity", { p_action: "login", p_entity: "ระบบ", p_summary: hasPasswordIdentity ? "เข้าสู่ระบบด้วย Google" : "เข้าสู่ระบบด้วย Google (บัญชี Google ล้วน)" }).then(undefined, () => undefined);
  }
  return NextResponse.redirect(`${origin}${next}`);
}
