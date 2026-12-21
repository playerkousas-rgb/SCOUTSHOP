// extract.test.mjs — 測試 DOM 抽取邏輯(模擬 store.scout.org.hk 嘅卡片結構)
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractFromHtml, parsePrice } from "../extract.mjs";

const fixture = `<!doctype html><html><body>
<nav>
  <a href="/products?categoryId=1">童軍制服</a>
  <a href="/products?categoryId=3">基本徽章</a>
  <a href="/products?categoryId=19">戶外活動服裝</a>
  <a href="/products?categoryId=16">香港童軍115周年</a>
  <a href="/products?categoryId=1">立即選購</a>
</nav>
<h1>產品</h1>
<main id="grid">
  <div class="card">
    <a href="/products/2598"><img src="https://store.scout.org.hk/images/82823/01_thumb.webp" alt="香港童軍115周年金屬紀念徽章"></a>
    <a href="/products/2598"><b>香港童軍115周年金屬紀念徽章</b></a>
    <div>呎寸 : 3 x 3 cm</div>
    <div>$22</div>
  </div>
  <div class="card">
    <a href="/products/768">
      <img src="https://store.scout.org.hk/images/04504/01_thumb.webp" alt="童軍隊色章: 牡牛">
      <b>童軍隊色章: 牡牛</b>
      <div>識別章</div>
      <div>$3.5</div>
    </a>
  </div>
  <div class="card">
    <a href="/products/2578"><img src="https://store.scout.org.hk/images/82800/01_thumb.webp" alt="香港童軍手辦盲盒"></a>
    <a href="/products/2578"><b>香港童軍手辦盲盒</b></a>
    <div>香港童軍115周年紀念品</div>
    <div><span class="price-sale">$75</span> <del>$90</del></div>
  </div>
</main>
<h2>您可能還喜歡</h2>
<div class="related">
  <div class="card">
    <a href="/products/1858"><img src="https://store.scout.org.hk/images/22293/01_thumb.webp" alt="童軍徽防曬帽"></a>
    <a href="/products/1858"><b>童軍徽防曬帽</b></a>
    <div>戶外活動服飾</div>
    <div>$95</div>
  </div>
</div>
<h2>推薦產品</h2>
<div class="related">
  <div class="card">
    <a href="/products/1668"><img src="https://store.scout.org.hk/images/14049/01_thumb.webp" alt="紙定向控制點標誌"></a>
    <a href="/products/1668"><b>紙定向控制點標誌</b></a>
    <div>$7</div>
  </div>
</div>
</body></html>`;

test("parsePrice 基本解析", () => {
  assert.equal(parsePrice("$22"), 22);
  assert.equal(parsePrice("$3.5"), 3.5);
  assert.equal(parsePrice("$1,234.50"), 1234.5);
  assert.equal(parsePrice(108), 108);
  assert.equal(parsePrice("abc"), null);
  assert.equal(parsePrice(null), null);
});

test("抽出主 grid 貨品,排除相關產品區", () => {
  const { products } = extractFromHtml(fixture);
  const ids = products.map((p) => p.id).sort((a, b) => a - b);
  // 1858 同 1668 喺相關區,唔應該出現
  assert.deepEqual(ids, [768, 2578, 2598]);
});

test("貨號由圖片路徑抽出,價錢正確", () => {
  const { products } = extractFromHtml(fixture);
  const byId = new Map(products.map((p) => [p.id, p]));
  assert.equal(byId.get(2598).sku, "82823");
  assert.equal(byId.get(2598).price, 22);
  assert.equal(byId.get(2598).name, "香港童軍115周年金屬紀念徽章");
  assert.equal(byId.get(768).sku, "04504"); // 前導零要保留
  assert.equal(byId.get(768).price, 3.5);
});

test("減價貨:現價 = 平嗰個,原價 = 划線嗰個", () => {
  const { products } = extractFromHtml(fixture);
  const p = products.find((x) => x.id === 2578);
  assert.equal(p.price, 75);
  assert.equal(p.originalPrice, 90);
});

test("分類連結抽出,排除 CTA 字眼", () => {
  const { categories } = extractFromHtml(fixture);
  const map = new Map(categories.map((c) => [c.id, c.name]));
  assert.equal(map.get(1), "童軍制服");
  assert.equal(map.get(3), "基本徽章");
  assert.ok(!categories.some((c) => /立即/.test(c.name)));
});

test("label 抽出(規格/分類文字)", () => {
  const { products } = extractFromHtml(fixture);
  const p = products.find((x) => x.id === 768);
  assert.equal(p.label, "識別章");
});
