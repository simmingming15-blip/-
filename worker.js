// 상품별 공유 주소: /p/상품id
// 카카오톡·인스타그램 같은 앱은 화면의 자바스크립트를 실행하지 않아서, 미리보기(사진·이름·가격)를 여기서 만들어 줘요.
// 사람이 들어오면 바로 사이트의 상품 화면(#item?id=)으로 넘어가요. 나머지 주소는 그냥 파일을 보여줘요.
const SHEET = 'https://script.google.com/macros/s/AKfycbz1p8tw0yGObFwlGUkkN2fDAyJ3LKtoE_D3hgMQDGQNnOdx-XIj1hL967Rr-morTxc/exec?api=products';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function products(ctx) {
  const cache = caches.default, key = new Request('https://yun-nim.cache/products');
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const r = await fetch(SHEET, { redirect: 'follow' });
  if (!r.ok) return [];
  const d = await r.json().catch(() => ({}));
  const list = Array.isArray(d.products) ? d.products : [];
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300' } })));
  return list;
}

function jpeg(img) {
  const m = typeof img === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(img);
  if (!m) return null;
  const bin = atob(m[1]), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function page(origin, id, p) {
  const go = '/#item?id=' + encodeURIComponent(id);
  const name = p ? String(p.name) : '윤님';
  const price = p && p.price > 0 ? Number(p.price).toLocaleString('ko-KR') + '원' : '';
  const desc = p ? [price, p.brand, '윤님 ' + (p.store || '패션')].filter(Boolean).join(' · ') : '윤님이 직접 고른 패션, 홈·리빙, 디지털, 뷰티 상품을 만나 보세요.';
  const img = p && jpeg(p.img) ? origin + '/p/' + encodeURIComponent(id) + '.jpg' : origin + '/og.png';
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(name) + (p ? ' | 윤님' : '') + '</title><meta name="description" content="' + esc(desc) + '">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="윤님">' +
    '<meta property="og:title" content="' + esc(name) + '"><meta property="og:description" content="' + esc(desc) + '">' +
    '<meta property="og:image" content="' + esc(img) + '"><meta property="og:url" content="' + esc(origin + '/p/' + encodeURIComponent(id)) + '">' +
    '<meta name="twitter:card" content="summary_large_image"><link rel="canonical" href="' + esc(origin + '/p/' + encodeURIComponent(id)) + '">' +
    '<meta http-equiv="refresh" content="0;url=' + esc(go) + '"><script>location.replace(' + JSON.stringify(go) + ')</script>' +
    '</head><body><p><a href="' + esc(go) + '">' + esc(name) + ' 보러 가기</a></p></body></html>';
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const m = /^\/p\/([A-Za-z0-9_-]{1,64})(\.jpg)?\/?$/.exec(url.pathname);
    if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) return env.ASSETS.fetch(req);
    let list = [];
    try { list = await products(ctx); } catch (e) { list = []; }
    const p = list.find((x) => String(x.id) === m[1]);
    if (m[2]) {
      const bytes = p && jpeg(p.img);
      return bytes ? new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' } }) : env.ASSETS.fetch(new Request(url.origin + '/og.png', req));
    }
    return new Response(page(url.origin, m[1], p), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
  },
};
