-- 윤님 결제 설정. 여러 번 실행해도 괜찮아요. 주문은 그대로예요.
-- Supabase 대시보드 > SQL Editor에 전부 붙여 넣고 Run을 눌러요.

-- 1. 결제하기 직전의 주문서. 결제 서버(pay 함수)만 읽고 써요. 손님은 볼 수 없어요.
create table if not exists public.order_drafts (
  no text primary key check (char_length(no) between 6 and 40),
  user_id uuid not null references auth.users (id) on delete cascade,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  goods integer not null check (goods >= 0),
  fee integer not null default 0 check (fee >= 0),
  total integer not null check (total >= 0),
  pay_method text not null default '',
  buyer_name text not null default '',
  buyer_email text not null default '',
  ship_name text not null default '',
  ship_phone text not null default '',
  ship_zip text not null default '',
  ship_addr text not null default '',
  memo text not null default '',
  from_cart boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists order_drafts_user on public.order_drafts (user_id, created_at);
alter table public.order_drafts enable row level security;
revoke all on public.order_drafts from anon, authenticated;

-- 2. 주문에 토스 결제 번호를 같이 저장해요. 환불할 때 필요해요.
alter table public.orders add column if not exists pay_key text not null default '';

-- 3. 결제 서버(service_role)가 쓰는 표의 권한. 새 프로젝트는 자동으로 안 붙어서 직접 줘요.
grant usage on schema public to service_role;
grant select on public.profiles, public.addresses to service_role;
grant select, delete on public.cart_items to service_role;
grant select, insert on public.orders to service_role;
grant select, insert, delete on public.order_drafts to service_role;

notify pgrst, 'reload schema';
select '결제 설정이 끝났어요' as "결과";
