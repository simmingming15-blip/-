-- 윤님 회원 기능 설정
-- Supabase 대시보드 > SQL Editor에 전부 붙여 넣고 Run을 눌러요. 여러 번 실행해도 괜찮아요.

-- 1. 저장하는 표 (회원 한 명이 탈퇴하면 on delete cascade로 같이 지워져요)
create table if not exists public.likes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id text not null check (char_length(product_id) between 1 and 64),
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table if not exists public.recent_views (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id text not null check (char_length(product_id) between 1 and 64),
  seen_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table if not exists public.brand_follows (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  brand text not null check (char_length(brand) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (user_id, brand)
);

create table if not exists public.sizes (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  outer_size text not null default '' check (char_length(outer_size) <= 8),
  top_size text not null default '' check (char_length(top_size) <= 8),
  bottom_size text not null default '' check (char_length(bottom_size) <= 8)
);

-- 2. 본인 것만 읽고 쓸 수 있게 잠가요 (RLS)
alter table public.likes enable row level security;
alter table public.recent_views enable row level security;
alter table public.brand_follows enable row level security;
alter table public.sizes enable row level security;

drop policy if exists "own rows" on public.likes;
create policy "own rows" on public.likes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own rows" on public.recent_views;
create policy "own rows" on public.recent_views for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own rows" on public.brand_follows;
create policy "own rows" on public.brand_follows for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own rows" on public.sizes;
create policy "own rows" on public.sizes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 3. 로그인한 회원에게만 권한을 줘요
revoke all on public.likes, public.recent_views, public.brand_follows, public.sizes from anon, authenticated;
grant select, insert, update, delete on public.likes, public.recent_views, public.brand_follows, public.sizes to authenticated;

-- 4. 최근 본 상품은 회원마다 최신 20개만 남겨요
create or replace function public.trim_recent_views() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.recent_views r
  where r.user_id = new.user_id and r.product_id in (
    select v.product_id from public.recent_views v
    where v.user_id = new.user_id order by v.seen_at desc offset 20
  );
  return null;
end $$;
drop trigger if exists trim_recent_views on public.recent_views;
create trigger trim_recent_views after insert on public.recent_views
  for each row execute function public.trim_recent_views();

-- 5. 회원 탈퇴: 로그인한 본인 계정만 지울 수 있어요
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
