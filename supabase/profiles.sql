-- 윤님 회원 정보 저장 설정
-- Supabase 대시보드 > SQL Editor에 전부 붙여 넣고 Run을 눌러요. 여러 번 실행해도 괜찮아요. 저장된 회원 정보는 그대로예요.

-- 1. 회원 정보. 회원이 탈퇴하면 같이 지워져요.
--    성별과 태어난 연도는 통계에 동의한 회원만 저장돼요. 나이는 해마다 바뀌어서 태어난 연도로 저장해요.
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  gender text not null default '' check (gender in ('', '여성', '남성')),
  birth_year integer check (birth_year between 1900 and 2100),
  stats_ok boolean not null default false,
  stats_at timestamptz,
  agreed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_stats check (stats_ok or (gender = '' and birth_year is null))
);

-- 2. 본인 것만 읽고 쓸 수 있어요. 동의한 시각은 회원이 바꿀 수 없어요.
alter table public.profiles enable row level security;
drop policy if exists "own rows" on public.profiles;
create policy "own rows" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant insert (name, gender, birth_year, stats_ok), update (name, gender, birth_year, stats_ok) on public.profiles to authenticated;

-- 3. 만 14세 미만은 막고, 통계에 동의한 시각을 적어요
create or replace function public.profiles_rule() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.birth_year > extract(year from now() at time zone 'Asia/Seoul') - 14 then
    raise exception 'TOO_YOUNG';
  end if;
  new.updated_at := now();
  if not new.stats_ok then new.stats_at := null;
  elsif tg_op = 'INSERT' or not old.stats_ok then new.stats_at := now();
  end if;
  return new;
end $$;
drop trigger if exists profiles_rule on public.profiles;
create trigger profiles_rule before insert or update on public.profiles
  for each row execute function public.profiles_rule();

notify pgrst, 'reload schema';
select '회원 정보 설정이 끝났어요' as "결과";
