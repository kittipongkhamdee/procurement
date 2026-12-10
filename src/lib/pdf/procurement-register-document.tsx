import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatBaht, formatThaiDate } from "@/lib/thai";
import { registerNote, shortThaiDate, WITHHOLDING_CHECK_TEXT } from "@/lib/procurement-register";
import type { ProcurementRegisterRow } from "@/lib/procurement-register";
import { registerThSarabunFont, t } from "./thai-pdf";
import { wrapByWidth } from "./thai-measure";

// ทะเบียนคุมจัดซื้อจัดจ้าง (A4 แนวนอน) — TH Sarabun New 16pt หัวเรื่อง 20pt แบบเดียวกับทะเบียนสัญญา

registerThSarabunFont();
const FS = 16;
/** ตัวอักษรในตาราง — ผู้ใช้ขอ 15pt (หัวเอกสารยังเป็น 16/18/20pt) */
const FS_TABLE = 15;

const styles = StyleSheet.create({
  page: { fontFamily: "THSarabunNew", fontSize: FS, padding: 28, lineHeight: 1.15 },
  title: { fontSize: 20, fontWeight: "bold", textAlign: "center", lineHeight: 1.3, marginBottom: 2 },
  sub: { textAlign: "center", lineHeight: 1.3, marginBottom: 10 },
  table: { borderTopWidth: 0.8, borderLeftWidth: 0.8, marginBottom: 4, fontSize: FS_TABLE },
  row: { flexDirection: "row" },
  cell: { borderRightWidth: 0.8, borderBottomWidth: 0.8, paddingHorizontal: 4, paddingVertical: 2 },
  head: { fontWeight: "bold", backgroundColor: "#f1f5f9", textAlign: "center" },
});

// คำที่ห้ามตัดกลางคำในช่องแคบ
const KEEP = ["ประเภท", "เฉพาะ", "เจาะจง", "รายงาน", "ขอซื้อ", "ขอจ้าง", "สั่งซื้อ", "สั่งจ้าง", "ตรวจรับ", "เบิกจ่าย", "แล้ว", "ที่จ่าย"];

// คอลัมน์ตามแบบทะเบียนคุมการจัดซื้อจัดจ้างที่ผู้ใช้ให้มา (A4 แนวนอน กว้างใช้งานได้ ~786pt)
const COLS = [
  { key: "no", label: "ที่", width: 26, align: "center" as const },
  { key: "date", label: "วันที่", width: 58, align: "center" as const },
  { key: "docNo", label: "เลขที่", width: 80, align: "center" as const, wrap: true },
  { key: "category", label: "ประเภท", width: 52, align: "center" as const },
  { key: "item", label: "รายการซื้อ / จ้าง", width: 128, wrap: true },
  { key: "vendor", label: "ผู้ขาย / ผู้รับจ้าง", width: 108, wrap: true },
  { key: "amount", label: "จำนวนเงิน", width: 70, align: "right" as const },
  { key: "wht", label: "ภาษีหัก\nณ ที่จ่าย", width: 60, align: "right" as const, wrap: true },
  { key: "net", label: "ยอดจ่าย\nสุทธิ", width: 70, align: "right" as const, wrap: true },
  { key: "inspected", label: "วัน\nตรวจรับ", width: 58, align: "center" as const, wrap: true },
  { key: "note", label: "หมายเหตุ", width: 74, wrap: true },
];

export function ProcurementRegisterDocument({
  rows,
  schoolName,
  educationArea,
  year,
}: {
  rows: ProcurementRegisterRow[];
  schoolName: string;
  educationArea: string | null;
  year: number | null;
}) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  // ข้อความที่มี "\n" = กำหนดจุดขึ้นบรรทัดเอง (คำสั้นในช่องแคบ ตัวตัดคำอัตโนมัติจะหักกลางคำ)
  const cellLines = (text: string, width: number) =>
    text.includes("\n") ? text.split("\n") :
    wrapByWidth(text, FS_TABLE, width - 10, width - 10, false, "THSarabunNew", [...KEEP, ...text.split(/\s+/).filter((w) => w.length <= 12)]);
  return (
    <Document title="ทะเบียนคุมจัดซื้อจัดจ้าง">
      <Page size="A4" orientation="landscape" style={styles.page}>
        <Text style={styles.title}>{t("ทะเบียนคุมการจัดซื้อจัดจ้าง")}</Text>
        <Text style={{ textAlign: "center", fontSize: 18, lineHeight: 1.3 }}>{t(`${schoolName}${educationArea ? ` ${educationArea}` : ""}`)}</Text>
        <Text style={styles.sub}>{t(`${year ? `ปีงบประมาณ ${year} · ` : ""}ข้อมูล ณ วันที่ ${formatThaiDate(today)}`)}</Text>
        <View style={styles.table}>
          <View style={styles.row} fixed>
            {COLS.map((c) => {
              return (
                <View key={c.key} style={[styles.cell, styles.head, { width: c.width, justifyContent: "center" }]}>
                  {cellLines(c.label, c.width).map((l, j) => (
                    <Text key={j} style={{ textAlign: "center" }}>
                      {t(l)}
                    </Text>
                  ))}
                </View>
              );
            })}
          </View>
          {rows.map((r, i) => {
            const values: Record<string, string> = {
              no: String(i + 1),
              date: shortThaiDate(r.record_date),
              docNo: r.doc_no,
              category: r.category,
              item: r.item_name ?? "-",
              vendor: r.vendor_name ?? "-",
              amount: formatBaht(r.amount),
              wht: r.withholding > 0 ? `${formatBaht(r.withholding)}${r.withholding_check ? "*" : ""}` : r.withholding_check ? "-*" : "-",
              net: formatBaht(r.net),
              inspected: r.inspected_date ? shortThaiDate(r.inspected_date) : "—",
              note: registerNote(r),
            };
            return (
              <View key={r.id} style={styles.row} wrap={false}>
                {COLS.map((c) =>
                  "wrap" in c ? (
                    <View key={c.key} style={[styles.cell, { width: c.width }]}>
                      {cellLines(values[c.key], c.width).map((l, j) => (
                        <Text key={j} style={{ textAlign: c.align ?? "left" }}>
                          {t(l)}
                        </Text>
                      ))}
                    </View>
                  ) : (
                    <Text key={c.key} style={[styles.cell, { width: c.width, textAlign: c.align ?? "left" }]}>
                      {t(values[c.key])}
                    </Text>
                  ),
                )}
              </View>
            );
          })}
          {rows.length === 0 && (
            <View style={styles.row}>
              <Text style={[styles.cell, { flex: 1, textAlign: "center" }]}>{t("ไม่มีรายการ")}</Text>
            </View>
          )}
        </View>
        {rows.some((r) => r.withholding_check) && <Text style={{ fontSize: 13, marginTop: 2 }}>{t(`* ${WITHHOLDING_CHECK_TEXT}`)}</Text>}
        <Text
          style={{ position: "absolute", bottom: 14, right: 28, fontSize: 12, color: "#64748b" }}
          render={({ pageNumber, totalPages }) => `หน้า ${pageNumber}/${totalPages}`}
          fixed
        />
      </Page>
    </Document>
  );
}
