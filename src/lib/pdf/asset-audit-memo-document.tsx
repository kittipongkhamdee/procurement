import React from "react";
import { Document, Page, StyleSheet, Text, View, type Styles } from "@react-pdf/renderer";
import { THAI_MONTHS } from "@/lib/thai";
import type { AuditMemoForm } from "@/lib/asset-audit-memo";
import { registerThSarabunFont, t } from "./thai-pdf";
import { MemoHeader } from "./approval-document";
import { wrapByWidth as wrapWith, measureText as measureWith } from "./thai-measure";
import { SignBody } from "./sign-block";

// บันทึกข้อความรายงานผลการตรวจสอบพัสดุประจำปี ตามแบบที่โรงเรียนให้มา (ไฟล์ "แบบตรวจสอบประจำปี_2" — ไม่แยกครุภัณฑ์ในระบบ/นอกระบบ GFMIS):
// รายงานของผู้รับผิดชอบ/คณะกรรมการตรวจสอบพัสดุถึงผู้อำนวยการ (ข้อ ๑ วัสดุ, ข้อ ๒ ครุภัณฑ์ ๒.๑–๒.๕, ข้อเสนอแต่งตั้งกรรมการสอบข้อเท็จจริง,
// มอบหมายหน่วยงานพัสดุ, ลายมือชื่อประธาน/กรรมการ) + บันทึกนำเสนอของเจ้าหน้าที่ (เรื่องเดิม ข้อกฎหมายระเบียบฯ ข้อ ๒๑๓ ข้อเสนอพิจารณา ข้อ ๒๑๔ และคำสั่ง ผอ.)
// ซึ่งพิมพ์หรือไม่พิมพ์ก็ได้ (include_cover) — ฟอนต์ TH Sarabun New ๑๖pt ขอบเดียวกับบันทึกข้อความขออนุมัติ; ตัวเลขทั้งเอกสารใช้เลขอารบิก
// ค่าที่ระบบเติม แก้ไขได้ที่ฟอร์ม (AuditMemoForm) ช่องว่าง = เส้นจุดไข่ปลาให้เขียนมือ

registerThSarabunFont();
const FAMILY = "THSarabunNew";
const wrap = (text: string, size: number, first: number, rest: number, keep: string[] = []) => wrapWith(text, size, first, rest, false, FAMILY, keep);
const measure = (text: string, size: number, bold = false) => measureWith(text, size, bold, FAMILY);

const CM = 28.3465;
const PAGE_W = 595.28;
const PAD_LEFT = 2.5 * CM;
const PAD_RIGHT = 2 * CM;
const CONTENT_W = PAGE_W - PAD_LEFT - PAD_RIGHT;
const FS = 16;
const INDENT = 2.5 * CM;
const SLACK = 10;

const styles = StyleSheet.create({
  page: { fontFamily: FAMILY, fontSize: FS, lineHeight: 1.25, paddingTop: 1.5 * CM, paddingBottom: 1 * CM, paddingLeft: PAD_LEFT, paddingRight: PAD_RIGHT },
  gap: { marginBottom: 6 },
});

/** เลขข้อ/ข้อความตามระเบียบ — ใช้เลขอารบิกทั้งเอกสาร (ผู้ใช้กำหนด) */
const td = (s: string | number) => String(s);

const dots = (n: number) => ".".repeat(n);

/** "2025-10-01" → { d: "1", m: "ตุลาคม", y: "2568" } */
function parts(iso: string | null | undefined) {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return { d: String(d), m: THAI_MONTHS[m], y: String(y + 543) };
}
/** "1 ตุลาคม 2568" — ไม่มีวันที่ = เส้นจุดไข่ปลา */
function dateShort(iso: string | null | undefined) {
  const p = parts(iso);
  return p ? `${p.d} ${p.m} ${p.y}` : dots(14);
}

const graphemes = new Intl.Segmenter("th", { granularity: "grapheme" });
function DistributedLine({ text, style }: { text: string; style?: Styles[string] }) {
  const gs = [...graphemes.segment(text)].map((g) => g.segment);
  return (
    <View style={[{ flexDirection: "row", justifyContent: "space-between" }, style ?? {}]}>
      {gs.map((g, i) => (
        <Text key={i}>{g === " " ? "\u00a0" : g}</Text>
      ))}
    </View>
  );
}

/** ย่อหน้า — ตัดบรรทัดเองตามความกว้างจริง ทุกบรรทัดยกเว้นบรรทัดสุดท้ายจัดกระจายแบบไทย; indent = ย่อหน้าบรรทัดแรก, left = เยื้องทั้งย่อหน้า */
function Para({ text, indent = INDENT, left = 0, keep, gap = 6 }: { text: string; indent?: number; left?: number; keep?: string[]; gap?: number }) {
  const w = CONTENT_W - left;
  const lines = wrap(text, FS, w - indent - SLACK, w - SLACK, keep);
  return (
    <View style={{ marginBottom: gap, marginLeft: left }}>
      {lines.map((l, i) => {
        const lineStyle = i === 0 && indent > 0 ? { marginLeft: indent } : undefined;
        return i < lines.length - 1 ? (
          <DistributedLine key={i} text={l} style={lineStyle} />
        ) : (
          <Text key={i} style={lineStyle}>
            {t(l)}
          </Text>
        );
      })}
    </View>
  );
}

/** ย่อหน้าที่ขึ้นต้นด้วยหัวข้อตัวหนาขีดเส้นใต้ เช่น "เรื่องเดิม" "ข้อกฎหมาย" "ข้อเสนอพิจารณา" */
function LabeledPara({ label, text, keep, gap = 6 }: { label: string; text: string; keep?: string[]; gap?: number }) {
  const labelW = measure(label, FS, true) + 8;
  const lines = wrap(text, FS, CONTENT_W - INDENT - labelW - SLACK, CONTENT_W - SLACK, keep);
  return (
    <View style={{ marginBottom: gap }}>
      {lines.map((l, i) => {
        const last = i === lines.length - 1;
        if (i === 0) {
          return (
            <View key={i} style={{ flexDirection: "row", marginLeft: INDENT }}>
              <Text style={{ fontWeight: "bold", textDecoration: "underline", marginRight: 8 }}>{t(label)}</Text>
              <View style={{ flex: 1 }}>{last ? <Text>{t(l)}</Text> : <DistributedLine text={l} />}</View>
            </View>
          );
        }
        return last ? <Text key={i}>{t(l)}</Text> : <DistributedLine key={i} text={l} />;
      })}
    </View>
  );
}

export function AssetAuditMemoDocument({ form: f }: { form: AuditMemoForm }) {
  const school = f.school_name;
  const schoolCore = school.replace(/^โรงเรียน/, "");
  const fy = f.fiscal_year.trim();
  const keep = [schoolCore, f.education_area, f.province].filter(Boolean);
  const subject = `รายงานผลการตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fy || dots(8)}`;
  const orderRef = `ตามคำสั่ง${school} ที่ ${orElse(f.order_no)} ลงวันที่ ${dateShort(f.order_date)}`;
  const committee = padNames(f.committee, 3);
  const fact = padNames(f.factfinding, 3);
  const n = (v: string) => (v.trim() === "" ? dots(8) : v.trim());
  // ข้อ 2.2–2.5: จำนวน 0 พิมพ์เป็น "-" (ว่าง = ยังไม่ทราบ คงเส้นจุดไว้เขียนมือ)
  const nz = (v: string) => (v.trim() !== "" && Number(v) === 0 ? "-" : n(v));
  // ข้อ 2.2–2.5 (ชำรุด/เสื่อมสภาพ/ไม่จำเป็นต้องใช้/ไม่พบ) เป็น 0 ทั้งหมด = ไม่ต้องเสนอแต่งตั้งคณะกรรมการสอบหาข้อเท็จจริง; ปล่อยว่างทั้งหมด (ยังไม่ทราบ/เขียนมือ) = คงข้อเสนอไว้
  const issueVals = [f.c_broken, f.c_worn, f.c_unneeded, f.c_missing];
  const hasIssues = issueVals.every((v) => v.trim() === "") || issueVals.some((v) => (Number(v) || 0) > 0);
  const unit = school;
  // ปีของยอดคงเหลือ "ณ วันที่ ๓๐ กันยายน …"
  const bal = parts(f.balance_date);
  const balText = bal ? `${bal.d} ${bal.m} ${bal.y}` : `30 กันยายน ${dots(8)}`;

  return (
    <Document title={`${subject} ${school}`}>
      {/* ๑–๒. รายงานของคณะกรรมการตรวจสอบพัสดุ (ถึงผู้อำนวยการ) */}
      <Page size="A4" style={styles.page}>
        {/* เลขหน้า "- ๒ -" กึ่งกลางหัวหน้าถัดไป (หน้าแรกไม่แสดง) */}
        <Text
          fixed
          style={{ position: "absolute", top: 0.8 * CM, left: 0, right: 0, textAlign: "center" }}
          render={({ pageNumber }) => (pageNumber > 1 ? t(`- ${td(pageNumber)} -`) : "")}
        />
        <MemoHeader unit={unit} docNumber={f.doc_no.trim() || null} isoDate={f.memo_date || null} subject={subject} />
        <View style={{ marginBottom: 6 }} />
        <Text style={styles.gap}>{t(`เรียน   ผู้อำนวยการ${school}`)}</Text>
        <Para
          keep={keep}
          text={`ตามที่ผู้อำนวยการ${school} ได้มีคำสั่งเลขที่ ${orElse(f.order_no)} ลงวันที่ ${dateShort(f.order_date)} แต่งตั้งผู้รับผิดชอบในการตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fy || dots(8)} โดยให้ผู้รับผิดชอบ ดำเนินการตรวจสอบพัสดุว่าการรับจ่ายถูกต้องหรือไม่ พัสดุคงเหลือมีตัวอยู่ตรงตามบัญชีหรือทะเบียนหรือไม่ มีพัสดุใดชำรุด เสื่อมคุณภาพ หรือสูญไปเพราะเหตุใด หรือพัสดุใดไม่จำเป็นต้องใช้ในหน่วยงานของรัฐต่อไป และรายงานผลการตรวจสอบดังกล่าวต่อผู้แต่งตั้งภายใน ${td(30)} วันทำการ นับแต่วันเริ่มดำเนินการตรวจสอบพัสดุ นั้น`}
        />
        <Para keep={keep} text={`บัดนี้ ผู้รับผิดชอบในการตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fy || dots(8)} ได้ดำเนินการตรวจสอบพัสดุในงวด ${td(1)} ปีที่ผ่านมา และตรวจนับพัสดุประเภทที่คงเหลืออยู่เพียงวันสิ้นงวด เป็นที่เรียบร้อยแล้ว ปรากฏผลดังนี้`} />
        <Para text={`${td(1)}. การตรวจสอบการรับ – จ่าย วัสดุ ผู้รับผิดชอบได้ดำเนินการตรวจสอบบัญชีวัสดุและตรวจสอบเอกสารรับ – จ่าย แล้วปรากฏว่าการรับ – จ่าย วัสดุ มีความถูกต้อง สำหรับการตรวจรับวัสดุทุกรายการมียอดคงเหลือถูกต้องตามบัญชี`} />
        <Para text={`${td(2)}. การตรวจสอบครุภัณฑ์ ผู้รับผิดชอบได้ดำเนินการตรวจสอบจากทะเบียนคุมทรัพย์สิน จำนวนรวมทั้งสิ้น ${n(f.total)} รายการ ปรากฏผลการตรวจสอบ ดังนี้`} gap={2} />
        <Para left={INDENT} indent={0} gap={2} text={`${td("2.1")} ครุภัณฑ์ จำนวน ${n(f.c_ok)} รายการ มีความถูกต้อง ครบถ้วน มีสถานะใช้งานได้ตามปกติ`} />
        <Para left={INDENT} indent={0} gap={2} text={`${td("2.2")} ครุภัณฑ์ จำนวน ${nz(f.c_broken)} รายการ มีความถูกต้อง ครบถ้วน มีสถานะชำรุด ไม่สามารถใช้งานได้ตามปกติ`} />
        <Para left={INDENT} indent={0} gap={2} text={`${td("2.3")} ครุภัณฑ์ จำนวน ${nz(f.c_worn)} รายการ มีความถูกต้อง ครบถ้วน มีสถานะเสื่อมสภาพ ซึ่งเกิดมาจากการใช้งานตามปกติ`} />
        <Para left={INDENT} indent={0} gap={2} text={`${td("2.4")} ครุภัณฑ์ จำนวน ${nz(f.c_unneeded)} รายการ มีความถูกต้อง ครบถ้วน แต่ไม่มีความจำเป็นต้องใช้ในราชการต่อไป${f.c_unneeded_reason.trim() ? ` เนื่องจาก ${f.c_unneeded_reason.trim()}` : ""}`} />
        <Para left={INDENT} indent={0} gap={4} text={`${td("2.5")} ครุภัณฑ์ จำนวน ${nz(f.c_missing)} รายการ ตรวจสอบไม่พบ`} />
        <Para indent={0} text={`โดยสรุปรายการครุภัณฑ์ตามข้อ ${td("2.1")} – ${td("2.5")} รายละเอียดตามเอกสารแนบ`} />
        <Para
          keep={keep}
          text={
            hasIssues
              ? `จากผลการตรวจสอบข้างต้น ผู้รับผิดชอบพิจารณาแล้ว เห็นควรรายงานให้ผู้อำนวยการ${school} ทราบ และให้มีการแต่งตั้งคณะกรรมการสอบหาข้อเท็จจริง กรณีตามข้อ ${td("2.2")} ถึง ${td("2.5")} เพื่อดำเนินการตามระเบียบที่เกี่ยวข้องต่อไป`
              : `จากผลการตรวจสอบข้างต้น ผู้รับผิดชอบพิจารณาแล้ว เห็นควรรายงานให้ผู้อำนวยการ${school} ทราบ`
          }
        />
        {/* ส่วนท้าย + ลายมือชื่อ — ไม่พอหน้า ๑ ย้ายทั้งก้อนไปหน้า ๒ */}
        <View wrap={false}>
          <Para text={`จึงเรียนมาเพื่อโปรดทราบ และมอบหมายให้${f.assign_unit.trim() || dots(24)}ดำเนินการในส่วนที่เกี่ยวข้องต่อไป`} gap={10} />
          {committee.map((name, i) => (
            <View key={i} style={{ marginLeft: PAGE_W / 2 - PAD_LEFT - 30, marginBottom: 12, alignSelf: "flex-start" }}>
              <SignBody role={i === 0 ? "ประธานกรรมการ" : "กรรมการ"} name={name || null} size={FS} />
            </View>
          ))}
        </View>
      </Page>

      {/* บันทึกนำเสนอของเจ้าหน้าที่พัสดุ (เรื่องเดิม / ข้อกฎหมาย / ข้อเสนอพิจารณา / คำสั่ง) — เลือกพิมพ์ได้ */}
      {f.include_cover !== "0" && (
      <Page size="A4" style={styles.page}>
        <MemoHeader unit={unit} docNumber={f.doc_no.trim() || null} isoDate={f.memo_date || null} subject={subject} />
        <View style={{ marginBottom: 6 }} />
        <Text style={styles.gap}>{t(`เรียน   ผู้อำนวยการ${school}`)}</Text>
        <LabeledPara
          keep={keep}
          label="เรื่องเดิม"
          text={`ตามที่${school} ได้แต่งตั้งคณะกรรมการตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fy || dots(8)} ${orderRef} นั้น`}
        />
        <Para keep={keep} text={`บัดนี้ คณะกรรมการตามคำสั่งดังกล่าว ได้ดำเนินการตรวจสอบการรับ – จ่ายพัสดุ และตรวจนับพัสดุคงเหลือ ณ วันที่ ${balText} เรียบร้อยแล้ว ผลการตรวจสอบสรุปได้ตามรายละเอียดที่แนบ`} />
        <LabeledPara
          label="ข้อกฎหมาย"
          text={`ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.${td(2560)} ข้อ ${td(213)} วรรคสาม กำหนดว่า “เมื่อผู้แต่งตั้งได้รับรายงานจากผู้รับผิดชอบในการตรวจสอบพัสดุแล้ว ให้เสนอหัวหน้าหน่วยงานของรัฐ ${td(1)} ชุด และส่งสำเนารายงานไปยังสำนักงานตรวจเงินแผ่นดิน ${td(1)} ชุด พร้อมทั้งส่งสำเนารายงานไปยังหน่วยงานต้นสังกัด (ถ้ามี) ${td(1)} ชุด ด้วย”`}
        />
        {hasIssues ? (
          <>
          <LabeledPara label="ข้อเสนอพิจารณา" text="เห็นควร ดำเนินการ ดังนี้" gap={2} />
          <Para
            keep={[f.province].filter(Boolean)}
            gap={2}
            text={`${td(1)}. รายงานผลการตรวจสอบพัสดุประจำปีไปยัง${orElse(f.education_area, 30)} และสำนักงานตรวจเงินแผ่นดินจังหวัด${f.province.trim() || dots(14)} ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.${td(2560)} ข้อ ${td(213)} วรรคสาม`}
          />
          <Para
            gap={2}
            text={`${td(2)}. แต่งตั้งคณะกรรมการสอบหาข้อเท็จจริง (กรณีมีพัสดุชำรุด เสื่อมคุณภาพ หรือสูญไป หรือไม่จำเป็นต้องใช้ในหน่วยงานของรัฐต่อไป) ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.${td(2560)} ข้อ ${td(214)} ซึ่งประกอบด้วย`}
          />
          <View style={{ marginLeft: INDENT, marginBottom: 6 }}>
            {fact.map((name, i) => (
              <View key={i} style={{ flexDirection: "row" }}>
                <Text style={{ width: 22 }}>{t(`${td(i + 1)}.`)}</Text>
                <Text style={{ width: 200 }}>{t(name || dots(34))}</Text>
                <Text>{t(i === 0 ? "ประธานกรรมการ" : "กรรมการ")}</Text>
              </View>
            ))}
          </View>
          </>
        ) : (
          <LabeledPara
            label="ข้อเสนอพิจารณา"
            text={`เห็นควรรายงานผลการตรวจสอบพัสดุประจำปีไปยัง${orElse(f.education_area, 30)} และสำนักงานตรวจเงินแผ่นดินจังหวัด${f.province.trim() || dots(14)} ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.${td(2560)} ข้อ ${td(213)} วรรคสาม`}
          />
        )}
        <Para text={hasIssues ? "จึงเรียนมาเพื่อโปรดทราบและพิจารณา หากเห็นชอบโปรดลงนามในเอกสารที่แนบ" : "จึงเรียนมาเพื่อโปรดทราบ"} gap={10} />
        {/* ซ้าย: เจ้าหน้าที่ / หัวหน้าเจ้าหน้าที่ — ขวา: คำสั่ง ผอ. */}
        <View style={{ flexDirection: "row" }} wrap={false}>
          <View style={{ width: "50%" }}>
            <SignBody label="ลงชื่อ" name={f.officer_name || null} extra={["เจ้าหน้าที่"]} size={FS} />
            <View style={{ marginTop: 10 }}>
              <SignBody label="ลงชื่อ" name={f.head_name || null} extra={["หัวหน้าเจ้าหน้าที่"]} size={FS} />
            </View>
          </View>
          <View style={{ width: "50%", paddingLeft: 24 }}>
            <Text style={{ fontWeight: "bold", textDecoration: "underline" }}>{t("คำสั่ง")}</Text>
            <Text>{t("- ทราบ")}</Text>
            {hasIssues && <Text>{t("- เห็นชอบ")}</Text>}
            <View style={{ marginTop: 14, alignSelf: "flex-start" }}>
              <SignBody label="ลงชื่อ" name={f.director_name || null} extra={[`ผู้อำนวยการ${school}`]} size={FS} />
            </View>
          </View>
        </View>
      </Page>
      )}
    </Document>
  );
}

function orElse(v: string | null | undefined, n = 12) {
  return v && v.trim() ? v.trim() : dots(n);
}

/** ให้มีอย่างน้อย min ช่อง (ช่องว่าง = เส้นจุดไข่ปลา/ลายมือชื่อเปล่า) */
function padNames(names: string[], min: number): string[] {
  const out = names.map((x) => x.trim());
  while (out.length < min) out.push("");
  return out;
}
