import { renderToBuffer } from "@react-pdf/renderer";
import type { createClient } from "@/lib/supabase/server";
import { DeliveryDocument, type DeliveryPdfData } from "./delivery-document";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const SIGNER_KEYS = ["approval_signer_finance", "approval_signer_director", "doc_signer_procurement_officer", "doc_signer_procurement_head"];

export async function buildDeliveryPdfData(supabase: Supabase, id: string): Promise<DeliveryPdfData | null> {
  const { data: d } = await supabase
    .from("proc_deliveries")
    .select(
      "contract_id, delivery_date, period_month, amount, late_days, penalty_amount, withholding_tax, inspector_name, proc_contracts(contract_type, contract_no, contract_date, detail, end_date, vendor_name, id_card, house_no, moo, tambon, amphoe, province, zipcode, phone)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!d) return null;
  const c = d.proc_contracts as unknown as Omit<DeliveryPdfData, "delivery_date"> | null;
  if (!c) return null;

  // สัญญาที่สร้างจากฟอร์มสัญญาจ้างครูอัตราจ้าง/จ้างเหมาบริการ เก็บเลขบัตร/ที่อยู่ไว้ที่ตารางต้นทาง (ทะเบียนสัญญาเว้นว่าง) — เติมเฉพาะช่องที่ทะเบียนยังว่าง
  const cid = d.contract_id as string | null;
  const [{ data: th }, { data: sh }] = cid
    ? await Promise.all([
        supabase.from("proc_teacher_hire_contracts").select("hiree_id_card, house_no, moo, soi, tambon, amphoe, province, zipcode, phone").eq("register_contract_id", cid).maybeSingle(),
        supabase.from("proc_service_hire_contracts").select("id_card, house_no, road, tambon, amphoe, province, zipcode, phone").eq("register_contract_id", cid).maybeSingle(),
      ])
    : [{ data: null }, { data: null }];
  const src = th ? { ...th, id_card: th.hiree_id_card, road: null as string | null } : sh ? { ...sh, moo: null as string | null, soi: null as string | null } : null;
  const fill = (cur: string | null, alt: string | null | undefined) => (cur && cur.trim() ? cur : alt?.trim() || null);
  const addr = {
    id_card: fill(c.id_card, src?.id_card),
    house_no: fill(c.house_no, src?.house_no),
    moo: fill(c.moo, src?.moo),
    road: src?.road?.trim() || null,
    soi: src?.soi?.trim() || null,
    tambon: fill(c.tambon, src?.tambon),
    amphoe: fill(c.amphoe, src?.amphoe),
    province: fill(c.province, src?.province),
    zipcode: fill(c.zipcode, src?.zipcode),
    phone: fill(c.phone, src?.phone),
  };

  const [{ data: signers }, { data: school }] = await Promise.all([
    supabase.from("proc_app_settings").select("key, value").in("key", SIGNER_KEYS),
    supabase.from("proc_school_settings").select("school_name, school_address, education_area").eq("id", true).maybeSingle(),
  ]);
  const s = new Map((signers ?? []).map((r) => [r.key, r.value]));

  return {
    ...c,
    ...addr,
    delivery_date: d.delivery_date,
    period_month: d.period_month,
    amount: Number(d.amount),
    late_days: d.late_days,
    penalty_amount: d.penalty_amount != null ? Number(d.penalty_amount) : null,
    withholding_tax: d.withholding_tax != null ? Number(d.withholding_tax) : null,
    inspector_name: d.inspector_name,
    school_name: school?.school_name ?? "โรงเรียนตาเบาวิทยา",
    school_address: school?.school_address ?? null,
    education_area: school?.education_area ?? null,
    procurement_officer: s.get("doc_signer_procurement_officer") ?? "นางสาวโสรดา  ศรีสุข",
    procurement_head: s.get("doc_signer_procurement_head") ?? "นายกิตติพงษ์   คำดี",
    finance_officer: s.get("approval_signer_finance") ?? null,
    director: s.get("approval_signer_director") ?? null,
  };
}

export function renderDeliveryPdfBuffer(data: DeliveryPdfData) {
  return renderToBuffer(<DeliveryDocument data={data} />);
}
