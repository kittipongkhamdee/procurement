-- ตู้ถ่ายภาพสติ๊กเกอร์ออนไลน์ (/photobooth) — รันครั้งเดียวใน Supabase > SQL Editor ของโปรเจกต์ระบบนี้
-- เพิ่มตาราง/bucket/สิทธิ์ใหม่เท่านั้น ไม่แตะตารางเดิม รันซ้ำได้
--
-- หลักความปลอดภัย:
--   * ผู้มาถ่ายไม่ต้องล็อกอิน แต่ส่งภาพได้เฉพาะตอนที่แอดมิน "เปิดงาน" อยู่ และไม่เกินจำนวนภาพที่ตั้งไว้
--   * ภาพส่วนตัวเปิดได้เฉพาะคนที่มีลิงก์/QR (ชื่อไฟล์เป็น UUID สุ่ม และไม่มีใครขอดูรายการไฟล์ได้นอกจากแอดมิน)
--   * จอรวมภาพเห็นเฉพาะภาพที่เจ้าของกดยินยอม
begin;

create table if not exists public.booth_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  subtitle text not null default '' check (char_length(subtitle) <= 120),
  is_open boolean not null default false,
  allow_print boolean not null default true,
  max_photos integer not null default 1000 check (max_photos between 1 and 5000),
  created_at timestamptz not null default now()
);
-- ธีมหน้าตาระบบของงาน (รหัสตาม src/lib/photobooth/ui-themes.ts)
alter table public.booth_events add column if not exists theme text not null default 'mint' check (char_length(theme) <= 30);
-- เปิดได้ทีละงาน
create unique index if not exists booth_events_one_open on public.booth_events (is_open) where is_open;

create table if not exists public.booth_photos (
  id uuid primary key,
  event_id uuid not null references public.booth_events (id) on delete cascade,
  layout text not null check (char_length(layout) <= 20),
  shared boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists booth_photos_event_idx on public.booth_photos (event_id, created_at desc);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photobooth', 'photobooth', true, 8388608, array['image/jpeg'])
on conflict (id) do nothing;

-- ชื่อไฟล์ต้องเป็น <รหัสงานที่เปิดอยู่>/<uuid>.jpg และงานยังไม่เต็ม
create or replace function public.booth_can_upload(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and exists (
      select 1 from public.booth_events e
      where e.is_open and e.id::text = split_part(p_name, '/', 1)
        and (select count(*) from storage.objects o where o.bucket_id = 'photobooth' and o.name like e.id::text || '/%') < e.max_photos
    );
$$;

-- ลงทะเบียนได้เฉพาะไฟล์ที่อัปโหลดเข้างานที่เปิดอยู่แล้วจริง
create or replace function public.booth_can_register(p_event uuid, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.booth_events e where e.id = p_event and e.is_open)
    and exists (select 1 from storage.objects o where o.bucket_id = 'photobooth' and o.name = p_event::text || '/' || p_id::text || '.jpg');
$$;
revoke all on function public.booth_can_upload(text), public.booth_can_register(uuid, uuid) from public;
grant execute on function public.booth_can_upload(text), public.booth_can_register(uuid, uuid) to anon, authenticated;

alter table public.booth_events enable row level security;
alter table public.booth_photos enable row level security;
revoke all on public.booth_events, public.booth_photos from anon, authenticated;
grant select on public.booth_events to anon;
grant select, insert, update, delete on public.booth_events to authenticated;
grant select on public.booth_photos to anon;
grant insert (id, event_id, layout, shared) on public.booth_photos to anon, authenticated;
grant select, delete on public.booth_photos to authenticated;

drop policy if exists booth_events_read_open on public.booth_events;
create policy booth_events_read_open on public.booth_events for select to anon, authenticated using (is_open);
drop policy if exists booth_events_admin on public.booth_events;
create policy booth_events_admin on public.booth_events for all to authenticated
  using ((select public.proc_current_role())::text = 'admin') with check ((select public.proc_current_role())::text = 'admin');

drop policy if exists booth_photos_read_shared on public.booth_photos;
create policy booth_photos_read_shared on public.booth_photos for select to anon, authenticated
  using (shared and exists (select 1 from public.booth_events e where e.id = event_id and e.is_open));
drop policy if exists booth_photos_register on public.booth_photos;
create policy booth_photos_register on public.booth_photos for insert to anon, authenticated
  with check (public.booth_can_register(event_id, id));
drop policy if exists booth_photos_admin_read on public.booth_photos;
create policy booth_photos_admin_read on public.booth_photos for select to authenticated
  using ((select public.proc_current_role())::text = 'admin');
drop policy if exists booth_photos_admin_delete on public.booth_photos;
create policy booth_photos_admin_delete on public.booth_photos for delete to authenticated
  using ((select public.proc_current_role())::text = 'admin');

drop policy if exists booth_storage_upload on storage.objects;
create policy booth_storage_upload on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'photobooth' and public.booth_can_upload(name));
drop policy if exists booth_storage_admin_read on storage.objects;
create policy booth_storage_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'photobooth' and (select public.proc_current_role())::text = 'admin');
drop policy if exists booth_storage_admin_delete on storage.objects;
create policy booth_storage_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photobooth' and (select public.proc_current_role())::text = 'admin');

commit;
