import React from "react";
import { Page, Text, View } from "@react-pdf/renderer";
import { thaiBahtText } from "@/lib/thai";
import { t } from "./thai-pdf";
import { wrapByWidth } from "./thai-measure";
import { SignBody } from "./sign-block";

// ใบสำคัญรับเงิน — ตามแบบที่โรงเรียนใช้ (ไฟล์ Word "ใบสำคัญรับเงิน"): หัวเรื่องกึ่งกลาง, เขียนที่ชิดขวา ๓ บรรทัด,
// วันที่/เดือน/พ.ศ. เว้นเขียนมือ, "ข้าพเจ้า … อยู่บ้านเลขที่ … หมู่ที่ … ถนน … ตำบล … อำเภอ … จังหวัด …", ตารางลำดับที่/รายการ/จำนวนเงิน (บาท ส.ต.)
// มีแถวว่างเส้นประต่อท้าย, รวมเงิน, (ตัวอักษร), ผู้รับเงิน/ผู้จ่ายเงิน — ใช้ร่วมกันทั้งชุดจัดจ้างและใบส่งมอบงานตามสัญญา (หน้า ๔)
// ฟอนต์ TH Sarabun New ๑๖pt ขอบเดียวกับเอกสารชุดนั้น (ต้องลงทะเบียนฟอนต์ THSarabunNew ในไฟล์ที่เรียกใช้)

const FAMILY = "THSarabunNew";
const CM = 28.3465;
const PAGE_W = 595.28;
const PAD_LEFT = 2.5 * CM;
const PAD_RIGHT = 2 * CM;
const CONTENT_W = PAGE_W - PAD_LEFT - PAD_RIGHT;
const FS = 16;
const SLACK = 10;
const MIN_ROWS = 10;

export type PaymentReceiptData = {
  school_name: string;
  school_address: string | null;
  payee: {
    name: string | null;
    house_no?: string | null;
    moo?: string | null;
    road?: string | null;
    soi?: string | null;
    tambon?: string | null;
    amphoe?: string | null;
    province?: string | null;
  };
  /** รายการและจำนวนเงิน (บาท) — ว่างได้ (พิมพ์เป็นแบบฟอร์มเปล่า) */
  items: { label: string; amount: number }[];
  /** รายการหักที่แสดงต่อจากรายการ (เช่น ภาษีหัก ณ ที่จ่าย ค่าปรับ) — ใส่แล้วยอดรวมเป็น "รวมเงินสุทธิ" (ส่ง total = ยอดสุทธิมาด้วย) */
  deductions?: { label: string; amount: number }[];
  /** ยอดรวม — ไม่ส่ง = รวมจากรายการ; ไม่มีรายการ = เว้นว่าง */
  total?: number | null;
  payer_name: string | null;
};

const dots = (n: number) => ".".repeat(n);
const split = (n: number) => {
  const cents = Math.round(n * 100);
  return { baht: Math.floor(cents / 100).toLocaleString("th-TH"), satang: String(cents % 100).padStart(2, "0") };
};

/** "เลขที่ 99 หมู่ที่ 10 ตำบลตาเบา อำเภอปราสาท จังหวัดสุรินทร์" → บรรทัดที่อยู่โรงเรียน ๓ บรรทัดตามแบบ: ตำบล+อำเภอ / จังหวัด */
function schoolLines(address: string | null) {
  const a = address ?? "";
  const tam = a.match(/(ตำบล\S+|แขวง\S+)/)?.[1];
  const amp = a.match(/(อำเภอ\S+|เขต\S+)/)?.[1];
  const prov = a.match(/(จังหวัด\S+)/)?.[1];
  return { line1: [tam, amp].filter(Boolean).join(" "), line2: prov ?? "" };
}

function PlainPara({ text, keep }: { text: string; keep?: string[] }) {
  const lines = wrapByWidth(text, FS, CONTENT_W - 30 - SLACK, CONTENT_W - SLACK, false, FAMILY, keep ?? []);
  return (
    <View style={{ marginBottom: 6 }}>
      {lines.map((l, i) => (
        <Text key={i} style={i === 0 ? { marginLeft: 30 } : undefined}>
          {t(l)}
        </Text>
      ))}
    </View>
  );
}

export function PaymentReceiptPage({ data: d }: { data: PaymentReceiptData }) {
  const p = d.payee;
  const { line1, line2 } = schoolLines(d.school_address);
  const total = d.total ?? (d.items.length ? d.items.reduce((s, i) => s + i.amount, 0) : null);
  const deductions = d.deductions ?? [];
  // รายการ + รายการหัก (ต่อท้ายรายการ ไม่ใส่เลขลำดับ) แล้วเติมแถวว่างเส้นประให้ครบ
  const lines = [...d.items.map((it) => ({ ...it, no: true })), ...deductions.map((it) => ({ ...it, no: false }))];
  const rows = Math.max(MIN_ROWS, lines.length);
  const col = { no: 52, baht: 78, sat: 40 };
  const border = { borderBottomWidth: 0.6, borderBottomStyle: "dashed" as const };
  const cell = { paddingHorizontal: 3, paddingTop: 1, paddingBottom: 2 };
  const keep = [p.name ?? "", p.tambon ?? "", p.amphoe ?? "", p.province ?? "", d.school_name.replace(/^โรงเรียน/, ""), line1.split(" ")[0], line1.split(" ")[1], line2, "ได้รับเงินจาก"].filter((x): x is string => !!x);
  // ช่องที่ไม่มีข้อมูลไม่แสดง (ไม่ทำเส้นจุดให้เขียนมือ) — ยกเว้นชื่อผู้รับเงินที่ต้องมีเสมอ
  const addr = [
    p.house_no ? `อยู่บ้านเลขที่ ${p.house_no}` : "",
    p.moo ? `หมู่ที่ ${p.moo}` : "",
    p.soi ? `ซอย${p.soi}` : "",
    p.road ? `ถนน${p.road}` : "",
    p.tambon ? `ตำบล${p.tambon}` : "",
    p.amphoe ? `อำเภอ${p.amphoe}` : "",
    p.province ? `จังหวัด${p.province}` : "",
  ].filter(Boolean);
  const text = `ข้าพเจ้า ${p.name ?? dots(40)}${addr.length ? ` ${addr.join(" ")}` : ""} ได้รับเงินจาก ${d.school_name}${line1 ? ` ${line1}` : ""}${line2 ? ` ${line2}` : ""} ดังรายการต่อไปนี้`;
  return (
    <Page size="A4" style={{ fontFamily: FAMILY, fontSize: FS, lineHeight: 1.25, paddingTop: 2.5 * CM, paddingBottom: 1 * CM, paddingLeft: PAD_LEFT, paddingRight: PAD_RIGHT }}>
      <Text style={{ fontSize: 20, fontWeight: "bold", textAlign: "center", marginBottom: 8 }}>{t("ใบสำคัญรับเงิน")}</Text>
      <View style={{ alignItems: "flex-end", marginBottom: 6 }}>
        <Text>{t(`เขียนที่ ${d.school_name}`)}</Text>
        {line1 ? <Text>{t(line1)}</Text> : null}
        {line2 ? <Text>{t(line2)}</Text> : null}
      </View>
      <Text style={{ marginLeft: PAGE_W / 2 - PAD_LEFT, marginBottom: 8 }}>{t(`วันที่${dots(9)}เดือน${dots(25)}พ.ศ.${dots(13)}`)}</Text>
      <PlainPara text={text} keep={keep} />

      <View style={{ borderWidth: 0.8, marginTop: 4 }}>
        {/* หัวตาราง */}
        <View style={{ flexDirection: "row", borderBottomWidth: 0.8 }}>
          <View style={{ width: col.no, borderRightWidth: 0.8, justifyContent: "center" }}>
            <Text style={[{ fontWeight: "bold", textAlign: "center" }, cell]}>{t("ลำดับที่")}</Text>
          </View>
          <View style={{ flex: 1, borderRightWidth: 0.8, justifyContent: "center" }}>
            <Text style={[{ fontWeight: "bold", textAlign: "center" }, cell]}>{t("รายการ")}</Text>
          </View>
          <View style={{ width: col.baht + col.sat }}>
            <Text style={[{ fontWeight: "bold", textAlign: "center", borderBottomWidth: 0.8 }, cell]}>{t("จำนวนเงิน")}</Text>
            <View style={{ flexDirection: "row" }}>
              <Text style={[{ fontWeight: "bold", textAlign: "center", width: col.baht, borderRightWidth: 0.8 }, cell]}>{t("บาท")}</Text>
              <Text style={[{ fontWeight: "bold", textAlign: "center", width: col.sat }, cell]}>{t("ส.ต.")}</Text>
            </View>
          </View>
        </View>
        {/* รายการ + แถวว่างเส้นประ */}
        {Array.from({ length: rows }).map((_, i) => {
          const it = lines[i];
          const a = it ? split(it.amount) : null;
          const itemNo = it?.no ? lines.slice(0, i + 1).filter((l) => l.no).length : 0;
          return (
            <View key={i} style={[{ flexDirection: "row", minHeight: 24 }, border]} wrap={false}>
              <Text style={[{ width: col.no, textAlign: "center", borderRightWidth: 0.8 }, cell]}>{it?.no ? `${itemNo}.` : ""}</Text>
              <Text style={[{ flex: 1, borderRightWidth: 0.8 }, cell]}>{it ? t(it.label) : ""}</Text>
              <Text style={[{ width: col.baht, textAlign: "right", borderRightWidth: 0.8 }, cell]}>{a?.baht ?? ""}</Text>
              <Text style={[{ width: col.sat, textAlign: "center" }, cell]}>{a?.satang ?? ""}</Text>
            </View>
          );
        })}
        {/* รวมเงิน */}
        <View style={{ flexDirection: "row", borderBottomWidth: 0.8 }} wrap={false}>
          <Text style={[{ flex: 1, textAlign: "right", fontWeight: "bold", borderRightWidth: 0.8 }, cell]}>{t(deductions.length > 0 ? "รวมเงินสุทธิ" : "รวมเงิน")}</Text>
          <Text style={[{ width: col.baht, textAlign: "right", fontWeight: "bold", borderRightWidth: 0.8 }, cell]}>{total != null ? split(total).baht : ""}</Text>
          <Text style={[{ width: col.sat, textAlign: "center", fontWeight: "bold" }, cell]}>{total != null ? split(total).satang : ""}</Text>
        </View>
        <Text style={[{ textAlign: "center" }, cell]}>
          {t(`(ตัวอักษร) ${total != null ? thaiBahtText(total).replace(/^\(|\)$/g, "") : dots(60)}`)}
        </Text>
      </View>

      <View style={{ alignSelf: "flex-end", alignItems: "flex-start", marginRight: 10 }} wrap={false}>
        <View style={{ marginTop: 24 }}>
          <SignBody role="ผู้รับเงิน" name={p.name} size={FS} />
        </View>
        <View style={{ marginTop: 14 }}>
          <SignBody role="ผู้จ่ายเงิน" name={d.payer_name} size={FS} />
        </View>
      </View>
    </Page>
  );
}
