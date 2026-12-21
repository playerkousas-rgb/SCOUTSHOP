// extract-http.mjs — 純字串抽取(零依賴):由 store.scout.org.hk 嘅 SSR HTML 抽出貨品資料
// 唔用 jsdom/Playwright — Cloudflare 只挑戰 headless 瀏覽器指紋,純 HTTP 一路暢通(2026-12-21 實測)。

const PRICE_RX = /\$\s?([\d,]+(?:\.\d{1,2})?)(?![\d])/g;
const SKU_IMG_RX = /\/images\/(\d+)\/01(?:_thumb)?\.webp/g;
const PRODUCT_LINK_RX = /\/products\/(\d+)(?:\?[^"]*)?"/g;
const INVALID_MARKERS = ["產品連結無效", "找不到產品", "product not found"];
const CF_MARKERS = [
  "正在執行安全驗證",
  "challenge-platform",
  "驗證您是人類",
  "Just a moment",
  "cf-chl",
  "Attention Required",
];

export function looksLikeCloudflare(html) {
  const markers = CF_MARKERS.filter((m) => html.includes(m));
  return { blocked: markers.length > 0, markers };
}

export function looksLikeInvalidProduct(html) {
  return INVALID_MARKERS.some((m) => html.includes(m));
}

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

/** 詳情頁:抽 name / sku / label / price / originalPrice / image */
export function extractDetail(html, id) {
  if (looksLikeInvalidProduct(html)) return null;

  const skuM = [...html.matchAll(/產品編號(?:\s|&nbsp;|<[^>]*>)*(\d{3,7})/g)].map((m) => m[1]);
  let sku = skuM[0] ?? null;
  const imgM = [...html.matchAll(/\/images\/(\d+)\/01(?:_thumb)?\.webp/g)].map((m) => m[1]);
  if (!sku && imgM.length) sku = imgM[0];
  if (!sku) return null;

  // 名稱:主圖 alt > og:title > 第一個 <h2>
  let name = "";
  const mainImg = html.match(new RegExp(`<img[^>]*src="[^"]*/images/${sku}/01\\.png"[^>]*alt="([^"]+)"`, "i"))
    ?? html.match(new RegExp(`<img[^>]*alt="([^"]+)"[^>]*src="[^"]*/images/${sku}/01\\.png"`, "i"));
  if (mainImg) name = decodeEntities(mainImg[1]);
  if (!name) {
    const og = html.match(/<meta[^>]*property="og:title"[^>]*content="([^"]+)"/i);
    if (og && !/香港童軍物品供應社$/.test(og[1].trim())) name = decodeEntities(og[1]);
  }
  if (!name) {
    const h = html.match(/<h[12][^>]*>([^<]{2,80})<\/h[12]>/i);
    if (h) name = decodeEntities(h[1]);
  }
  if (!name) return null;

  // label:h2 標題之後、貨號之前嗰段純文字(規格/子分類);抽唔到就算
  let label = null;
  const labelM = html.match(
    /<h[12][^>]*>[^<]{2,80}<\/h[12]>(?:\s|<[^>]*>)*([^<$]{2,60})</i,
  );
  if (labelM) {
    const t = decodeEntities(labelM[1]);
    if (t && !/^\d+$/.test(t) && !/產品編號/.test(t)) label = t;
  }

  // 價錢:詳情頁通常一個 $;有減價會有兩個(細嗰個係現價)
  const prices = [...html.matchAll(PRICE_RX)].map((m) => Number(m[1].replace(/,/g, "")));
  const real = prices.filter((p) => p > 0);
  if (!real.length) return { id, sku, name, label, price: null, originalPrice: null };
  const price = Math.min(...real);
  const originalPrice = real.length >= 2 ? Math.max(...real) : null;
  return {
    id,
    sku,
    name,
    label,
    price,
    originalPrice: originalPrice !== price ? originalPrice : null,
    image: `https://store.scout.org.hk/images/${sku}/01_thumb.webp`,
    url: `https://store.scout.org.hk/products/${id}`,
  };
}

/** 分類/列表頁:抽出卡片(id, sku, name, price, originalPrice) */
export function extractListPage(html) {
  if (looksLikeInvalidProduct(html)) return { products: [] };

  // 逐個產品連結切開;同一件貨會有多個連結(圖連結+名連結),分開出現 → 逐段抽取再合併
  const links = [...html.matchAll(/<a[^>]*href="\/products\/(\d+)(?:\?[^"]*)?"[^>]*>/g)];
  const byId = new Map();
  for (let i = 0; i < links.length; i++) {
    const id = Number(links[i][1]);
    if (!Number.isFinite(id)) continue;
    const start = links[i].index;
    const end = i + 1 < links.length ? links[i + 1].index : Math.min(html.length, start + 3000);
    const card = html.slice(start, end);

    // sku:卡片段入面第一個圖片路徑
    const imgM = card.match(/\/images\/(\d+)\/01(?:_thumb)?\.webp/);
    // 名:連結入面嘅文字(b>名</b)或 img alt
    let name = "";
    const bM = card.match(/<a[^>]*href="\/products\/\d+(?:\?[^"]*)?"[^>]*>\s*(?:<b>)?([^<]{2,80})(?:<\/b>)?\s*<\/a>/i);
    if (bM) name = decodeEntities(bM[1]);
    if (!name) {
      const altM = card.match(/<img[^>]*alt="([^"]+)"/i);
      if (altM) name = decodeEntities(altM[1]);
    }

    // 價錢:卡片段內所有 $,分劃線(<del>)/非劃線
    const priceMatches = [...card.matchAll(PRICE_RX)].map((m) => ({
      value: Number(m[1].replace(/,/g, "")),
      struck: /<del[\s>]/i.test(card.slice(Math.max(0, m.index - 30), m.index)),
    }));
    let price = null;
    let originalPrice = null;
    const real = priceMatches.filter((p) => p.value > 0);
    if (real.length >= 2) {
      const struck = real.find((p) => p.struck);
      if (struck) {
        originalPrice = struck.value;
        const other = real.find((p) => p !== struck);
        price = other ? other.value : Math.min(...real.map((p) => p.value));
      } else {
        price = Math.min(...real.map((p) => p.value));
        originalPrice = Math.max(...real.map((p) => p.value));
      }
      if (originalPrice === price) originalPrice = null;
    } else if (real.length === 1) {
      price = real[0].value;
    }

    const ex = byId.get(id) ?? { id, sku: null, name: "", price: null, originalPrice: null };
    if (!ex.sku && imgM) ex.sku = imgM[1];
    if ((name || "").length > (ex.name || "").length) ex.name = name;
    if (ex.price == null && price != null) {
      ex.price = price;
      ex.originalPrice = originalPrice;
    }
    byId.set(id, ex);
  }
  // 有名或者有價錢先算一張完整卡
  const products = [...byId.values()].filter((p) => p.name || p.price != null);
  return { products };
}

/** 分類連結(首頁 nav 用) */
export function extractCategories(html) {
  const map = new Map();
  for (const m of html.matchAll(/href="\/products\?categoryId=(\d+)"[^>]*>\s*([^<]{1,30}?)\s*</g)) {
    const id = Number(m[1]);
    const name = decodeEntities(m[2]);
    if (!id || !name || /立即|查看|更多/.test(name)) continue;
    if (!map.has(id) || name.length > (map.get(id) || "").length) map.set(id, name);
  }
  return [...map.entries()].map(([id, name]) => ({ id, name }));
}
