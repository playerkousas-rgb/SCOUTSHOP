// extract.mjs — 純 DOM 抽取邏輯(用 jsdom 解析,生產同測試用同一條 code path)
// 從 store.scout.org.hk 風格嘅產品列表 HTML 抽出:產品(id/貨號/名稱/價錢/分類)同分類連結。
import { JSDOM } from "jsdom";

const PRICE_RX = /^\$\s?[\d,]+(?:\.\d{1,2})?$/;
const GALLERY_RX = /^\d+\s*\/\s*\d+$/; // 相簿「1/1」
const RELATED_RX =
  /您可能還喜歡|推薦產品|熱賣產品|最新產品|熱門分類|你可能還喜歡|相關產品|你可能都鍾意/;
const PRODUCT_LINK_RX = /\/products\/(\d+)(?:[/?#]|$)/;
const SKU_IMG_RX = /\/images\/(\d+)\//;

export function parsePrice(v) {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const m = String(v).replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function isStruck(el) {
  if (!el) return false;
  const tag = (el.tagName || "").toLowerCase();
  if (tag === "del" || tag === "s" || tag === "strike") return true;
  const cls = (el.getAttribute && el.getAttribute("class")) || "";
  if (/line-through|strike/i.test(cls)) return true;
  const style = (el.getAttribute && el.getAttribute("style")) || "";
  if (/text-decoration[^;]*line-through/i.test(style)) return true;
  return false;
}

/** 所有「純文字」節點(冇子元素嘅元素 + 容器本身嘅直接文字節點) */
function leafTextEntries(root) {
  const entries = [];
  if (root.querySelectorAll) {
    for (const el of root.querySelectorAll("*")) {
      if (el.children && el.children.length === 0) {
        const t = (el.textContent || "").trim();
        if (t) entries.push({ text: t, el, struck: isStruck(el) });
      }
    }
  }
  for (const node of root.childNodes || []) {
    if (node.nodeType === 3) {
      const t = (node.textContent || "").trim();
      if (t) entries.push({ text: t, el: root, struck: isStruck(root) });
    }
  }
  return entries;
}

/** 由產品連結向外搵「卡片」範圍:最多 4 層,要包住 img,而且唔可以包住第二件貨 */
function findCardScope(a) {
  let scope = a;
  let fallback = a;
  let node = a;
  for (let i = 0; i < 4 && node; i++, node = node.parentElement) {
    const ids = new Set();
    for (const el of node.querySelectorAll('a[href*="/products/"]')) {
      const m = (el.getAttribute("href") || "").match(PRODUCT_LINK_RX);
      if (m) ids.add(Number(m[1]));
    }
    if (ids.size > 1) break; // 包到第二件貨,停
    fallback = node;
    if (node.querySelector && node.querySelector("img")) return node;
  }
  return fallback;
}

function extractCard(a, cutEl) {
  // 排除「相關產品」區(喺 cutEl 之後出現嘅連結)
  if (cutEl && a.compareDocumentPosition) {
    const pos = a.compareDocumentPosition(cutEl);
    // cutEl 喺 a 之前 = a 喺相關區入面 → 丟棄
    if (pos & 2 /* DOCUMENT_POSITION_PRECEDING */) return null;
  }
  const href = a.getAttribute("href") || "";
  const m = href.match(PRODUCT_LINK_RX);
  if (!m) return null;
  const id = Number(m[1]);
  if (!Number.isFinite(id)) return null;

  const scope = findCardScope(a);
  const imgEl = scope.querySelector ? scope.querySelector("img") : null;
  const skuMatch = (
    (imgEl && (imgEl.getAttribute("src") || imgEl.getAttribute("data-src"))) ||
    ""
  ).match(SKU_IMG_RX);
  // 貨號要保留前導零(例:"04504" 唔係 "4504")
  const sku = skuMatch ? skuMatch[1] : null;

  const entries = leafTextEntries(scope);
  const priceEntries = entries.filter((e) => PRICE_RX.test(e.text));
  const textEntries = entries.filter(
    (e) =>
      !PRICE_RX.test(e.text) &&
      !GALLERY_RX.test(e.text) &&
      e.text.length <= 80,
  );

  let name = ((imgEl && imgEl.getAttribute("alt")) || "").trim();
  if (!name) name = textEntries[0] ? textEntries[0].text : "";
  const label =
    textEntries.find((e) => e.text !== name && e.text.length <= 60)?.text ??
    null;

  let price = null;
  let originalPrice = null;
  const nums = priceEntries
    .map((e) => ({ value: parsePrice(e.text), struck: e.struck }))
    .filter((n) => n.value != null);
  if (nums.length >= 2) {
    const struck = nums.find((n) => n.struck);
    if (struck) {
      originalPrice = struck.value;
      const other = nums.find((n) => n !== struck && !n.struck);
      price = other ? other.value : Math.min(...nums.map((n) => n.value));
    } else {
      price = Math.min(...nums.map((n) => n.value));
      originalPrice = Math.max(...nums.map((n) => n.value));
    }
  } else if (nums.length === 1) {
    price = nums[0].value;
  }

  return {
    id,
    sku,
    name: name || "",
    label,
    price,
    originalPrice,
    image: imgEl ? imgEl.getAttribute("src") || null : null,
  };
}

function mergeCandidates(list) {
  // 同一 id 可能有多個候選(圖連結 + 名連結),合併做一個最完整嘅記錄
  const best = { ...list[0] };
  for (const c of list.slice(1)) {
    if (!best.sku && c.sku) best.sku = c.sku;
    if (best.price == null && c.price != null) {
      best.price = c.price;
      best.originalPrice = c.originalPrice;
    }
    if ((c.name || "").length > (best.name || "").length) best.name = c.name;
    if (!best.label && c.label) best.label = c.label;
    if (!best.image && c.image) best.image = c.image;
  }
  return best;
}

/** 第一個「相關產品」標題之後嘅嘢全部唔算(避免推薦位污染) */
function findCutElement(doc) {
  const headings = doc.querySelectorAll("h1,h2,h3,h4,h5,h6");
  for (const h of headings) {
    const t = (h.textContent || "").trim();
    if (t && RELATED_RX.test(t)) return h;
  }
  return null;
}

export function extractFromDocument(doc) {
  const cutEl = findCutElement(doc);
  const byId = new Map();
  const anchors = [
    ...doc.querySelectorAll('a[href*="/products/"]'),
  ].filter((a) => {
    const href = a.getAttribute("href") || "";
    return PRODUCT_LINK_RX.test(href) && !/relatedTo/.test(href);
  });
  for (const a of anchors) {
    const rec = extractCard(a, cutEl);
    if (!rec) continue;
    if (!byId.has(rec.id)) byId.set(rec.id, []);
    byId.get(rec.id).push(rec);
  }
  const products = [];
  for (const [id, list] of byId) {
    const merged = mergeCandidates(list);
    // 有名稱或者有價錢先算真貨品連結
    if (!merged.name && merged.price == null) continue;
    products.push({
      id,
      sku: merged.sku,
      name: merged.name || `#${id}`,
      label: merged.label,
      price: merged.price,
      originalPrice: merged.originalPrice,
      image: merged.image,
      url: `https://store.scout.org.hk/products/${id}`,
    });
  }

  // 分類連結
  const catMap = new Map();
  for (const a of doc.querySelectorAll('a[href*="categoryId="]')) {
    const m = (a.getAttribute("href") || "").match(/categoryId=(\d+)/);
    if (!m) continue;
    const cid = Number(m[1]);
    let name = (a.textContent || "").trim();
    if (!name || /立即|查看|更多/.test(name) || name.length > 30) continue;
    if (!catMap.has(cid) || name.length > (catMap.get(cid) || "").length) {
      catMap.set(cid, name);
    }
  }
  const categories = [...catMap.entries()].map(([id, name]) => ({
    id,
    name,
  }));

  return { products, categories };
}

export function extractFromHtml(html) {
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  return extractFromDocument(doc);
}
