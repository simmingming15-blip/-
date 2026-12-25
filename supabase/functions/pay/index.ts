// 윤님 결제 서버 (Supabase Edge Function, 이름: pay)
// 손님 화면은 금액을 믿지 않아요. 상품 가격과 재고는 여기서 구글 시트를 다시 읽어서 계산해요.
// 필요한 비밀값(Edge Functions > Secrets): TOSS_SECRET_KEY(토스 시크릿 키), STOCK_KEY(Apps Script makeStockKey 결과)
import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE = ['https://yun-nim.simmingming15.workers.dev'];
const SHEET = 'https://script.google.com/macros/s/AKfycbz1p8tw0yGObFwlGUkkN2fDAyJ3LKtoE_D3hgMQDGQNnOdx-XIj1hL967Rr-morTxc/exec';
const FEE = 3000, FREE = 30000;
const MEMOS = ['', '문 앞에 놓아 주세요', '직접 받을게요', '배송 전에 연락 주세요', '경비실에 맡겨 주세요'];
const METHODS: Record<string, string> = { CARD: '카드·간편결제', TRANSFER: '계좌이체' };

class Oops extends Error {
  constructor(public code: string, message = '', public more: Record<string, unknown> = {}) { super(message || code); }
}

function cors(req: Request) {
  const o = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': SITE.includes(o) ? o : SITE[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function serviceKey() {
  const k = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (k) return k;
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default || ''; } catch { return ''; }
}
const db = () => createClient(Deno.env.get('SUPABASE_URL')!, serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } });

function tossKey() {
  const k = Deno.env.get('TOSS_SECRET_KEY') || '';
  if (!/^(test|live)_(g?sk)_/.test(k)) throw new Oops('SETUP', '결제 서버 설정이 아직 끝나지 않았어요.');
  return k;
}

async function products(): Promise<Map<string, any>> {
  const r = await fetch(SHEET + '?api=products', { redirect: 'follow' });
  if (!r.ok) throw new Oops('SHEET', '상품 정보를 불러오지 못했어요.');
  const d = await r.json();
  return new Map((d.products || []).map((p: any) => [String(p.id), p]));
}

async function stock(act: 'take' | 'give', items: { id: string; n: number }[]) {
  const key = Deno.env.get('STOCK_KEY') || '';
  if (!key) throw new Oops('SETUP', '결제 서버 설정이 아직 끝나지 않았어요.');
  const r = await fetch(SHEET, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key, act, items }) });
  const d = await r.json().catch(() => ({ ok: false, error: 'SHEET' }));
  return d as { ok: boolean; error?: string; short?: { id: string; left: number }[] };
}

const kstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
function newNo() {
  const a = crypto.getRandomValues(new Uint8Array(8)), abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return kstDay() + '-' + Array.from(a, (x) => abc[x % abc.length]).join('');
}

// 1) 주문서 만들기: 가격·재고·배송지를 확인하고, 결제창에 쓸 주문 번호와 금액을 돌려줘요.
async function start(sb: any, user: any, b: any) {
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50) throw new Oops('BAD', '주문할 상품이 없어요.');
  if (!METHODS[b.method]) throw new Oops('BAD', '결제 수단을 골라 주세요.');
  const memo = MEMOS.includes(b.memo) ? b.memo : '';
  const all = await products(), seen = new Set<string>(), want: Record<string, number> = {};
  const items = b.items.map((x: any) => {
    const id = String(x && x.id || ''), size = String(x && x.size || ''), n = Number(x && x.n), p = all.get(id);
    if (!p || !(p.price > 0)) throw new Oops('GONE', '판매가 끝난 상품이 있어요. 장바구니를 확인해 주세요.');
    if (!Number.isInteger(n) || n < 1 || n > 99) throw new Oops('BAD', '수량을 다시 확인해 주세요.');
    const sizes = String(p.sizes || '').split(',').map((v) => v.trim()).filter(Boolean);
    if (sizes.length ? !sizes.includes(size) : size) throw new Oops('BAD', p.name + '의 사이즈를 다시 골라 주세요.');
    if (seen.has(id + '\n' + size)) throw new Oops('BAD', '같은 상품이 두 번 들어 있어요.');
    seen.add(id + '\n' + size); want[id] = (want[id] || 0) + n;
    return { id, name: String(p.name).slice(0, 100), brand: String(p.brand || '').slice(0, 60), size, n, price: Math.round(p.price) };
  });
  const short = Object.keys(want).filter((id) => typeof all.get(id).stock === 'number' && all.get(id).stock < want[id]);
  if (short.length) throw new Oops('SHORT', '재고가 모자란 상품이 있어요.', { short: short.map((id) => ({ id, name: all.get(id).name, left: Math.max(0, all.get(id).stock) })) });
  const goods = items.reduce((a: number, x: any) => a + x.price * x.n, 0), fee = goods >= FREE ? 0 : FEE, total = goods + fee;

  const [addr, prof] = await Promise.all([
    sb.from('addresses').select('name,phone,zip,road,detail').eq('id', String(b.addr || '')).eq('user_id', user.id).maybeSingle(),
    sb.from('profiles').select('name').eq('user_id', user.id).maybeSingle(),
  ]);
  if (addr.error || prof.error) throw new Oops('DB', '회원 정보를 불러오지 못했어요.');
  if (!addr.data) throw new Oops('ADDR', '배송지를 골라 주세요.');
  if (!prof.data) throw new Oops('JOIN', '회원가입을 먼저 끝내 주세요.');

  await sb.from('order_drafts').delete().eq('user_id', user.id).lt('created_at', new Date(Date.now() - 86400e3).toISOString());
  const no = newNo(), a = addr.data;
  const row = {
    no, user_id: user.id, items, goods, fee, total, pay_method: METHODS[b.method], memo, from_cart: !!b.cart,
    buyer_name: prof.data.name, buyer_email: user.email || '',
    ship_name: a.name, ship_phone: a.phone, ship_zip: a.zip, ship_addr: (a.road + ' ' + a.detail).trim(),
  };
  const ins = await sb.from('order_drafts').insert(row);
  if (ins.error) throw new Oops('DB', '주문서를 만들지 못했어요.');
  return { no, total, orderName: (items[0].name + (items.length > 1 ? ' 외 ' + (items.length - 1) + '건' : '')).slice(0, 100), name: row.buyer_name, email: row.buyer_email };
}

async function toss(path: string, body: unknown, idem: string) {
  const r = await fetch('https://api.tosspayments.com/v1/payments/' + path, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(tossKey() + ':'), 'Content-Type': 'application/json', 'Idempotency-Key': idem },
    body: JSON.stringify(body),
  });
  return { ok: r.ok, d: await r.json().catch(() => ({})) };
}

// 2) 결제 승인: 금액이 맞는지 보고, 재고를 먼저 빼고, 토스에 승인을 요청해요. 하나라도 안 되면 되돌려요.
async function confirm(sb: any, user: any, b: any) {
  const no = String(b.orderId || ''), key = String(b.paymentKey || ''), amount = Number(b.amount);
  if (!/^[0-9]{8}-[A-Z0-9]{8}$/.test(no) || !key || key.length > 200) throw new Oops('BAD', '결제 정보가 올바르지 않아요.');
  const done = await sb.from('orders').select('no').eq('no', no).eq('user_id', user.id).maybeSingle();
  if (done.data) return { no, done: true };
  const got = await sb.from('order_drafts').select('*').eq('no', no).eq('user_id', user.id).maybeSingle();
  if (got.error) throw new Oops('DB', '주문서를 불러오지 못했어요.');
  if (!got.data) throw new Oops('NO_DRAFT', '주문서가 없어요. 처음부터 다시 주문해 주세요.');
  const o = got.data;
  if (amount !== o.total) throw new Oops('AMOUNT', '결제 금액이 주문 금액과 달라요.');
  const lot = o.items.map((x: any) => ({ id: x.id, n: x.n }));
  tossKey(); // 설정이 안 됐으면 재고를 건드리기 전에 멈춰요

  const take = await stock('take', lot);
  if (!take.ok) {
    if (take.error === 'SHORT') throw new Oops('SHORT', '결제하는 사이에 재고가 모자라졌어요. 돈은 빠져나가지 않았어요.');
    throw new Oops('SHEET', '재고를 확인하지 못했어요. 돈은 빠져나가지 않았어요.');
  }
  const pay = await toss('confirm', { paymentKey: key, orderId: no, amount: o.total }, 'confirm-' + no);
  if (!pay.ok) {
    await stock('give', lot);
    throw new Oops('TOSS', (pay.d && pay.d.message) || '결제를 승인하지 못했어요.', { toss: pay.d && pay.d.code });
  }
  const row = { ...o, pay_key: key, pay_method: pay.d.easyPay ? '간편결제' : (pay.d.method === '계좌이체' ? '계좌이체' : pay.d.method === '카드' ? '신용·체크카드' : o.pay_method), status: '결제 완료' };
  delete row.from_cart; delete row.created_at;
  const put = await sb.from('orders').insert(row);
  if (put.error) {
    // 저장을 못 하면 돈을 돌려주고 재고도 되돌려요
    await toss(key + '/cancel', { cancelReason: '주문 저장 실패' }, 'cancel-' + no);
    await stock('give', lot);
    throw new Oops('DB', '주문을 저장하지 못해서 결제를 취소했어요.');
  }
  await sb.from('order_drafts').delete().eq('no', no);
  if (o.from_cart) {
    for (const x of o.items) await sb.from('cart_items').delete().eq('user_id', user.id).eq('product_id', x.id).eq('size', x.size);
  }
  return { no, done: true };
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  const out = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return out(405, { error: 'METHOD' });
  try {
    const sb = db(), jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data } = await sb.auth.getUser(jwt);
    if (!data || !data.user) return out(401, { error: 'LOGIN', message: '다시 로그인해 주세요.' });
    const b = await req.json().catch(() => ({}));
    if (b.act === 'start') return out(200, await start(sb, data.user, b));
    if (b.act === 'confirm') return out(200, await confirm(sb, data.user, b));
    if (b.act === 'drop') { await sb.from('order_drafts').delete().eq('no', String(b.orderId || '')).eq('user_id', data.user.id); return out(200, { ok: true }); }
    return out(400, { error: 'BAD', message: '알 수 없는 요청이에요.' });
  } catch (e) {
    const x = e instanceof Oops ? e : new Oops('FAIL', '잠시 후 다시 해 주세요.');
    if (!(e instanceof Oops)) console.error(e);
    return out(200, { error: x.code, message: x.message, ...x.more });
  }
});
