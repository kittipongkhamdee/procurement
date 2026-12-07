import Image from "next/image";
import { login } from "./actions";
import { getSchoolSettings } from "@/lib/school-settings-server";
import { LoginErrorAlert } from "./login-error-alert";
import { GoogleLoginButton } from "./google-login-button";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { error, notice } = await searchParams;
  const { schoolName, logoUrl } = await getSchoolSettings();

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 text-center">
          <div
            className={
              logoUrl
                ? "mx-auto mb-3 flex h-12 w-12 items-center justify-center"
                : "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border-2 border-gold-400 bg-navy-950 text-base font-bold text-gold-400"
            }
          >
            {logoUrl ? (
              <Image src={logoUrl} alt={schoolName} width={48} height={48} unoptimized className="h-full w-full object-contain" />
            ) : (
              schoolName.charAt(0) || "ร"
            )}
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            ระบบบริหารงานงบประมาณ
          </h1>
          <p className="text-sm text-slate-500">{schoolName}</p>
        </div>

        {notice && (
          <div className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {notice}
          </div>
        )}
        {error && <LoginErrorAlert message={error} />}

        <form action={login} className="space-y-4">
          <div>
            <label htmlFor="email" className="label">
              อีเมล
            </label>
            <input id="email" name="email" type="email" required className="input" />
          </div>
          <div>
            <label htmlFor="password" className="label">
              รหัสผ่าน
            </label>
            <input id="password" name="password" type="password" required className="input" />
          </div>
          <button type="submit" className="btn-primary w-full">
            เข้าสู่ระบบ
          </button>
        </form>

        <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          หรือ
          <span className="h-px flex-1 bg-slate-200" />
        </div>
        <GoogleLoginButton />
        <p className="mt-2 text-center text-xs text-slate-500">เข้าได้ทันทีถ้าอีเมล Google ตรงกับอีเมลที่ลงทะเบียนไว้ — ผู้ใช้ใหม่ต้องรอแอดมินอนุมัติก่อนใช้งาน</p>

        <p className="mt-4 text-center text-sm">
          <a href="/login/signup" className="text-navy-800 hover:underline">
            ยังไม่มีบัญชี? ลงทะเบียน
          </a>
        </p>
      </div>
    </div>
  );
}
