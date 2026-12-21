// extract-http.test.mjs — 測試純字串抽取(模擬 store.scout.org.hk SSR HTML 結構)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extractDetail,
  extractListPage,
  extractCategories,
  looksLikeCloudflare,
  looksLikeInvalidProduct,
} from "../extract-http.mjs";

// 參考真實 SSR 結構:詳情頁(主圖+名+規格+貨號+價)
const DETAIL_HTML = `<!doctype html><html><head><title>香港童軍物品供應社 - 香港童軍物品供應社 –</title></head><body>
<main>
<img src="https://store.scout.org.hk/images/23109/01.png" alt="柴灣區區章">
<img src="https://store.scout.org.hk/images/23109/01_thumb.webp" alt="柴灣區區章">
<h2>柴灣區區章</h2>
<div>區章</div>
<div>產品編號 23109</div>
<div>$3</div>
</main>
</body></html>`;

// 減價貨:兩個價
const DETAIL_SALE = DETAIL_HTML
  .replaceAll("23109", "82800")
  .replaceAll("柴灣區區章", "香港童軍手辦盲盒")
  .replace("<div>$3</div>", "<div><span>$75</span> <del>$90</del></div>");

// 列表頁:img 連結 + 名連結 + label + price(減價有 del)
const LIST_HTML = `<html><body>
<nav><a href="/products?categoryId=1">童軍制服</a><a href="/products?categoryId=3">基本徽章</a></nav>
<h1>基本徽章</h1>
<main>
<div class="card">
  <a href="/products/1952?categoryId=3"><img src="https://store.scout.org.hk/images/23103/01_thumb.webp" alt="筲箕灣區區章"></a>
  <a href="/products/1952?categoryId=3"><b>筲箕灣區區章</b></a>
  <div>區章</div>
  <div>$3</div>
</div>
<div class="card">
  <a href="/products/2578?categoryId=3"><img src="https://store.scout.org.hk/images/82800/01_thumb.webp" alt="香港童軍手辦盲盒"></a>
  <a href="/products/2578?categoryId=3"><b>香港童軍手辦盲盒</b></a>
  <div>香港童軍115周年紀念品</div>
  <div><span>$75</span> <del>$90</del></div>
</div>
<div class="card">
  <a href="/products/4?categoryId=2"><img src="https://store.scout.org.hk/images/01006/01_thumb.webp" alt="棕色制服皮帶"></a>
  <a href="/products/4?categoryId=2"><b>棕色制服皮帶</b></a>
  <div>制服皮帶</div>
  <div>$65</div>
</div>
</main>
</body></html>`;

test("looksLikeCloudflare 偵測挑戰頁", () => {
  assert.equal(looksLikeCloudflare("<html>正在執行安全驗證 challenge-platform</html>").blocked, true);
  assert.equal(looksLikeCloudflare(DETAIL_HTML).blocked, false);
});

test("looksLikeInvalidProduct 偵測無效產品頁", () => {
  assert.equal(looksLikeInvalidProduct("<html>產品連結無效。</html>"), true);
  assert.equal(looksLikeInvalidProduct(DETAIL_HTML), false);
});

test("extractDetail:名/貨號/規格/價", () => {
  const d = extractDetail(DETAIL_HTML, 1962);
  assert.ok(d);
  assert.equal(d.id, 1962);
  assert.equal(d.sku, "23109");
  assert.equal(d.name, "柴灣區區章");
  assert.equal(d.label, "區章");
  assert.equal(d.price, 3);
  assert.equal(d.originalPrice, null);
  assert.equal(d.image, "https://store.scout.org.hk/images/23109/01_thumb.webp");
});

test("extractDetail:減價貨現價=平嗰個,原價=划線", () => {
  const d = extractDetail(DETAIL_SALE, 2578);
  assert.ok(d);
  assert.equal(d.sku, "82800");
  assert.equal(d.price, 75);
  assert.equal(d.originalPrice, 90);
});

test("extractDetail:無效頁回 null", () => {
  assert.equal(extractDetail("<html>產品連結無效。</html>", 999), null);
});

test("extractListPage:卡內 id/sku/名/價,減價 del 偵測", () => {
  const { products } = extractListPage(LIST_HTML);
  assert.equal(products.length, 3);
  const byId = new Map(products.map((p) => [p.id, p]));
  assert.equal(byId.get(1952).sku, "23103");
  assert.equal(byId.get(1952).name, "筲箕灣區區章");
  assert.equal(byId.get(1952).price, 3);
  assert.equal(byId.get(4).sku, "01006");
  assert.equal(byId.get(4).price, 65);
  const sale = byId.get(2578);
  assert.equal(sale.price, 75);
  assert.equal(sale.originalPrice, 90);
});

test("extractCategories:nav 分類,排除 CTA", () => {
  const cats = extractCategories(LIST_HTML);
  const map = new Map(cats.map((c) => [c.id, c.name]));
  assert.equal(map.get(1), "童軍制服");
  assert.equal(map.get(3), "基本徽章");
});
