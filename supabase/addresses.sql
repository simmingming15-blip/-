-- 윤님 배송지 저장 설정
-- Supabase 대시보드 > SQL Editor에 전부 붙여 넣고 Run을 눌러요. 여러 번 실행해도 괜찮아요. 저장된 배송지는 그대로예요.

-- 1. 배송지. 회원이 탈퇴하면 같이 지워져요.
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  phone text not null check (phone ~ '^[0-9-]{9,14}$'),
  zip text not null check (zip ~ '^[0-9]{5}$'),
  road text not null check (char_length(road) between 1 and 200),
  detail text not null default '' check (char_length(detail) <= 100),
  is_main boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists addresses_user on public.addresses (user_id);

-- 2. 본인 것만 읽고 쓸 수 있어요
alter table public.addresses enable row level security;
drop policy if exists "own rows" on public.addresses;
create policy "own rows" on public.addresses for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.addresses from anon, authenticated;
grant select, insert, update, delete on public.addresses to authenticated;

-- 3. 한 사람이 10개까지만. 기본 배송지는 늘 하나예요.
create or replace function public.addresses_rule() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.addresses a where a.user_id = new.user_id) >= 10 then
    raise exception 'TOO_MANY';
  end if;
  if new.is_main then
    update public.addresses a set is_main = false where a.user_id = new.user_id and a.id <> new.id and a.is_main;
  end if;
  return new;
end $$;
drop trigger if exists addresses_rule on public.addresses;
create trigger addresses_rule before insert or update of is_main on public.addresses
  for each row execute function public.addresses_rule();

notify pgrst, 'reload schema';
select '배송지 설정이 끝났어요' as "결과";
