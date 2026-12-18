-- 윤님 장바구니 저장 설정. 여러 번 실행해도 괜찮아요. 담아 둔 상품은 그대로예요.

-- 1. 장바구니. 상품과 사이즈마다 한 줄이에요. 회원이 탈퇴하면 같이 지워져요.
create table if not exists public.cart_items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id text not null check (char_length(product_id) between 1 and 64),
  size text not null default '' check (char_length(size) <= 200),
  n integer not null check (n between 1 and 99),
  created_at timestamptz not null default now(),
  primary key (user_id, product_id, size)
);

-- 2. 본인 것만 읽고 쓸 수 있어요
alter table public.cart_items enable row level security;
drop policy if exists "own rows" on public.cart_items;
create policy "own rows" on public.cart_items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.cart_items from anon, authenticated;
grant select, insert, update, delete on public.cart_items to authenticated;

-- 3. 한 사람이 200줄까지만
create or replace function public.cart_rule() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (select count(*) from public.cart_items c where c.user_id = new.user_id) >= 200
    and not exists (select 1 from public.cart_items c where c.user_id = new.user_id and c.product_id = new.product_id and c.size = new.size) then
    raise exception 'TOO_MANY';
  end if;
  return new;
end $$;
drop trigger if exists cart_rule on public.cart_items;
create trigger cart_rule before insert on public.cart_items for each row execute function public.cart_rule();

notify pgrst, 'reload schema';
select '장바구니 설정이 끝났어요' as "결과";
