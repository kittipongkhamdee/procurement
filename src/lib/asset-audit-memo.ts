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
  /** วันเริ่มตรวจนับ / วันที่ตรวจเสร็จ (ISO) */
  start_date: string;
  finish_date: string;
  /** วันที่ยอดคงเหลือที่ตรวจนับ ("ณ วันที่ ๓๐ กันยายน …") (ISO) */
  balance_date: string;
  /** ครุภัณฑ์ที่ควบคุมในระบบ GFMIS: รวม / ถูกต้อง / ชำรุด-เสื่อมคุณภาพ-สูญไป-ไม่จำเป็นต้องใช้ */
  g_total: string;
  g_ok: string;
  g_bad: string;
  /** ครุภัณฑ์ที่ควบคุมนอกระบบ GFMIS (ทะเบียนคุมเดิม) */
  n_total: string;
  n_ok: string;
  n_bad: string;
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
