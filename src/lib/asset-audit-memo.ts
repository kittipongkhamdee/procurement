// บันทึกข้อความรายงานผลการตรวจสอบพัสดุประจำปี (ตามแบบที่โรงเรียนให้มา) — ค่าที่ระบบเติมในเอกสาร แก้ไขได้ก่อนพิมพ์
// ใช้ร่วมกันทั้งฟอร์มแก้ไข (client) และตัววาด PDF (server) จึงไม่ import อะไรที่เป็นของฝั่งใดฝั่งหนึ่ง

export type AuditMemoForm = {
  school_name: string;
  /** สำนักงานเขตพื้นที่การศึกษา (ข้อเสนอพิจารณาข้อ ๑ ในบันทึกนำส่ง) */
  education_area: string;
  /** จังหวัด (สำนักงานตรวจเงินแผ่นดินจังหวัด…) */
  province: string;
  /** เลขที่หนังสือ (ช่อง "ที่") — เว้นว่าง = เส้นจุดไข่ปลาให้เขียนมือ */
  doc_no: string;
  /** วันที่บันทึกข้อความ (ISO) */
  memo_date: string;
  /** ปีงบประมาณ พ.ศ. */
  fiscal_year: string;
  /** คำสั่งแต่งตั้งคณะกรรมการ: ที่ / ลงวันที่ (ISO) */
  order_no: string;
  order_date: string;
  /** วันที่ยอดคงเหลือที่ตรวจนับ ("ณ วันที่ ๓๐ กันยายน …") (ISO) — ใช้ในบันทึกนำเสนอ */
  balance_date: string;
  /** ผลการตรวจสอบครุภัณฑ์จากทะเบียนคุมทรัพย์สิน: รวมทั้งสิ้น / ปกติ (พิมพ์ข้อ ๒.๑) / ชำรุด เสื่อมสภาพ ไม่จำเป็นต้องใช้ สูญไป
   *  แยกนับในระบบ แต่ในเอกสารพิมพ์รวมเป็นข้อ ๒.๒ ข้อเดียว (ดู issueTotal) */
  total: string;
  c_ok: string;
  c_broken: string;
  c_worn: string;
  c_unneeded: string;
  c_missing: string;
  /** หน่วยงานที่รับผิดชอบด้านพัสดุ (จึงเรียนมาเพื่อโปรดทราบ และมอบหมายให้ …) เช่น ฝ่ายบริหารงานทั่วไป */
  assign_unit: string;
  /** "1" = พิมพ์บันทึกนำเสนอ (แผ่นสุดท้าย) ด้วย, "0" = ไม่พิมพ์ */
  include_cover: string;
  /** คณะกรรมการตรวจสอบพัสดุ (คนแรก = ประธานกรรมการ ที่เหลือ = กรรมการ) */
  committee: string[];
  /** คณะกรรมการสอบหาข้อเท็จจริง (ข้อ ๒๑๔) — ประธาน กรรมการ กรรมการ */
  factfinding: string[];
  officer_name: string;
  head_name: string;
  director_name: string;
};

/** ค่าที่ผู้ใช้แก้ไว้ทับค่าที่ระบบเติม (เฉพาะคีย์ที่ส่งมา) */
export function mergeAuditMemoForm(defaults: AuditMemoForm, overrides: Partial<AuditMemoForm> | null | undefined): AuditMemoForm {
  if (!overrides) return defaults;
  const out: Record<string, unknown> = { ...defaults };
  for (const [k, v] of Object.entries(overrides)) {
    if (!(k in defaults) || v === undefined || v === null) continue;
    const base = (defaults as Record<string, unknown>)[k];
    if (Array.isArray(base)) {
      if (Array.isArray(v)) out[k] = v.map((x) => String(x ?? ""));
    } else if (typeof v === "string") out[k] = v;
  }
  return out as AuditMemoForm;
}

/** ส่งค่าที่แก้ผ่าน URL (?f=) — base64url ของ JSON (UTF-8) */
export function encodeAuditMemoOverrides(form: Partial<AuditMemoForm>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(form));
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeAuditMemoOverrides(encoded: string | null | undefined): Partial<AuditMemoForm> | null {
  if (!encoded) return null;
  try {
    const bin = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return parsed && typeof parsed === "object" ? (parsed as Partial<AuditMemoForm>) : null;
  } catch {
    return null;
  }
}

/** สภาพครุภัณฑ์ (ชื่อสภาพเป็นข้อมูลตั้งต้นที่โรงเรียนกำหนดเอง) → หมวดผลตรวจ: ชำรุด / เสื่อมสภาพ / ไม่จำเป็นต้องใช้ / อื่นๆ = ปกติ
 *  ใช้ทั้งตอนนับค่าเริ่มต้นของบันทึกรายงาน และตารางสรุปในแท็บ "รายงานสรุป" ให้ตัวเลขตรงกัน (ปกติ = ข้อ 2.1, นอกนั้นรวมกับตรวจไม่พบ = ข้อ 2.2) */
export function conditionBucket(name: string | undefined): "broken" | "worn" | "unneeded" | "missing" | "ok" {
  const n = name ?? "";
  if (/สูญ|หาย/.test(n)) return "missing";
  if (/ไม่จำเป็น|ไม่ใช้|เลิกใช้|ไม่ต้องใช้/.test(n)) return "unneeded";
  if (/ชำรุด|เสีย|พัง/.test(n)) return "broken";
  if (/เสื่อม/.test(n)) return "worn";
  return "ok";
}

/** ผลรวมข้อ ๒.๒ ที่พิมพ์ในเอกสาร = ชำรุด + เสื่อมสภาพ + ไม่จำเป็นต้องใช้ + สูญไป/ไม่พบ — ทุกช่องว่าง = "" (ยังไม่ทราบ คงเส้นจุดไว้เขียนมือ) */
export function issueTotal(f: Pick<AuditMemoForm, "c_broken" | "c_worn" | "c_unneeded" | "c_missing">): string {
  const vals = [f.c_broken, f.c_worn, f.c_unneeded, f.c_missing];
  if (vals.every((v) => v.trim() === "")) return "";
  return String(vals.reduce((a, v) => a + (Number(v) || 0), 0));
}
