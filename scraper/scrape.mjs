#!/usr/bin/env node
// scrape.mjs v2 — 純 HTTP 抓取 store.scout.org.hk(零依賴,Node 20+ 內建 fetch)
//
// 2026-12-21 實測:Cloudflare 只挑戰 headless 瀏覽器指紋;純文字抓取(含分類頁+詳情頁)暢通。
// 策略:
//   1. 分類掃描:12 個分類頁第 1 頁(件數基準由用戶 2026-12-21 核實)
//   2. 已知貨品詳情檢查:catalog 內每一件 id 都 GET 詳情頁,攞最新價(收合貨都查到)
//   3. 全量掃描(SCRAPE_FULL=1):even ID 2–2700 詳情頁,補齊未見過嘅貨(保證齊 144)
//   4. 比對(Scraper/diff.mjs)→ catalog.json + history.json
// 護歷史:CF 挑戰頁 / 分類掃描太少 / 詳情頁大面積失敗 → 即刻停唔寫入。
//
// 環境變數:SCRAPE_BASE_URL、SCRAPE_FULL、SCRAPE_BASELINE、SCRAPE_DELAY_MS、SCRAPE_MAX_ID

import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractCategories,
  extractDetail,
  extractListPage,
  looksLikeCloudflare,
} from "./extract-http.mjs";
import { diffAndMerge, hkToday } from "./diff.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "public", "data");

const BASE = (process.env.SCRAPE_BASE_URL || "https://store.scout.org.hk").replace(/\/+$/, "");
const FULL = process.env.SCRAPE_FULL === "1";
const BASELINE = process.env.SCRAPE_BASELINE === "1";
const DELAY_MS = Number(process.env.SCRAPE_DELAY_MS || 120);
const MAX_ID = Number(process.env.SCRAPE_MAX_ID || 2700);
const CONCURRENCY = Number(process.env.SCRAPE_CONCURRENCY || 4);

// 用戶 2026-12-21 喺瀏覽器逐頁核實嘅分類清單+件數(核數用;第 1 頁只能見頭 16 件)
const CATEGORIES = [
  { id: 1, name: "童軍制服", expected: 17 },
  { id: 2, name: "制服配件", expected: 7 },
  { id: 3, name: "基本徽章", expected: 40 },
  { id: 4, name: "制服標誌", expected: 32 },
  { id: 5, name: "帽章", expected: 14 },
  { id: 6, name: "職級肩章", expected: 6 },
  { id: 9, name: "童軍繩", expected: 2 },
  { id: 15, name: "童軍特色紀念品", expected: 1 },
  { id: 16, name: "香港童軍115周年", expected: 9 },
  { id: 19, name: "戶外活動服裝", expected: 10 },
  { id: 21, name: "背囊", expected: 2 },
  { id: 22, name: "戶外用品", expected: 4 },
];
const EXPECTED_TOTAL = CATEGORIES.reduce((s, c) => s + c.expected, 0); // 144

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "zh-HK,zh-TW;q=0.9,zh;q=0.8,en;q=0.7",
  Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
};

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const die = (code, ...a) => {
  console.error(new Date().toISOString().slice(11, 19), ...a);
  process.exit(code);
};

function readJsonIfExists(p) {
  try {
    return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
  } catch (e) {
    log(`警告:讀唔到 ${p}:${e.message}`);
    return null;
  }
}

async function fetchText(url, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: HEADERS, redirect: "follow" });
      const status = res.status;
      const html = await res.text();
      const cf = looksLikeCloudflare(html);
      if (cf.blocked) {
        return { status, html, cf: true };
      }
      return { status, html, cf: false };
    } catch (e) {
      if (i === tries - 1) return { status: 0, html: "", error: e.message };
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
}

async function pool(items, worker, concurrency) {
  const results = [];
  let idx = 0;
  async function run() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await worker(items[i], i);
      if (DELAY_MS > 0) await new Promise((r) => setTimeout(r, DELAY_MS));
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, run),
  );
  return results;
}

async function main() {
  mkdirSync(DATA_DIR, { recursive: true });
  const prevCatalog = readJsonIfExists(path.join(DATA_DIR, "catalog.json"));
  const prevHistory = readJsonIfExists(path.join(DATA_DIR, "history.json"));

  // ---------- 1) 分類掃描 ----------
  log("=== 1) 分類掃描(12 類第 1 頁) ===");
  const catProducts = new Map(); // id → {product, categories:Set}
  const first = await fetchText(`${BASE}/products`);
  if (first.cf) {
    die(1, "❌ Cloudflare 挑戰頁(分類掃描第一個請求就被擋)— runner IP 被封,唔寫入。若持續,改用本機軌。");
  }
  if (first.status !== 200) {
    die(1, `❌ /products HTTP ${first.status}${first.error ? `(${first.error})` : ""} — 唔寫入。`);
  }
  const listRes = extractListPage(first.html);
  log(`/products:${listRes.products.length} 件`);
  for (const p of listRes.products) catProducts.set(p.id, { product: p, categories: new Set() });
  await new Promise((r) => setTimeout(r, DELAY_MS));

  for (const cat of CATEGORIES) {
    const r = await fetchText(`${BASE}/products?categoryId=${cat.id}`);
    if (r.cf) die(1, `❌ Cloudflare 挑戰頁(分類 ${cat.id})— 唔寫入。`);
    if (r.status !== 200) {
      log(`分類 ${cat.id} ${cat.name}:HTTP ${r.status}(跳過,唔算失敗)`);
      continue;
    }
    const res = extractListPage(r.html);
    for (const p of res.products) {
      const ex = catProducts.get(p.id);
      if (ex) ex.categories.add(cat.name);
      else catProducts.set(p.id, { product: p, categories: new Set([cat.name]) });
    }
    log(`分類 ${cat.id} ${cat.name}(應 ${cat.expected}):頁 1 見到 ${res.products.length} 件`);
    await new Promise((r2) => setTimeout(r2, DELAY_MS));
  }
  const catCount = catProducts.size;
  log(`分類掃描合計:${catCount} 件唔重複`);
  if (catCount < 40) {
    die(1, `❌ 分類掃描只得 ${catCount} 件(< 40)— 頁面結構可能變咗/被擋,唔寫入。`);
  }

  // ---------- 2) 已知貨品詳情檢查(所有 catalog 內 id) ----------
  const knownIds = new Set(prevCatalog?.products?.map((p) => p.id) ?? []);
  const checkIds = [...new Set([...knownIds, ...catProducts.keys()])];
  log(`=== 2) 已知貨品詳情檢查:${checkIds.length} 件 ===`);
  let detailFail = 0;
  let detailCf = false;
  const detailMap = new Map(); // id → detail product

  await pool(checkIds, async (id) => {
    const r = await fetchText(`${BASE}/products/${id}`);
    if (r.cf) {
      detailCf = true;
      return;
    }
    if (r.status !== 200 || r.error) {
      detailFail++;
      return;
    }
    const d = extractDetail(r.html, id);
    if (d) detailMap.set(id, d);
  }, CONCURRENCY);

  if (detailCf) {
    die(1, "❌ Cloudflare 挑戰頁(詳情檢查中途被擋)— 唔寫入,保護歷史。");
  }
  if (checkIds.length && detailFail > checkIds.length * 0.2) {
    die(1, `❌ 詳情頁失敗 ${detailFail}/${checkIds.length}(>20%)— 網絡唔穩/被限流,唔寫入。`);
  }
  log(`詳情檢查:成功 ${detailMap.size},失敗 ${detailFail}`);

  // ---------- 3) 全量掃描(FULL 先做):even ID 2..MAX_ID ----------
  if (FULL) {
    log(`=== 3) 全量 ID 掃描:even 2–${MAX_ID} ===`);
    const allIds = [];
    for (let i = 2; i <= MAX_ID; i += 2) allIds.push(i);
    const unknownIds = allIds.filter((id) => !detailMap.has(id));
    log(`待掃 ${unknownIds.length} 個未知 ID(已確認 ${detailMap.size})`);
    let sweepCf = false;
    let sweepOk = 0;
    let idxChecked = 0;
    const CHUNK = 100;
    for (let c = 0; c < unknownIds.length; c += CHUNK) {
      const chunk = unknownIds.slice(c, c + CHUNK);
      await pool(chunk, async (id) => {
        const r = await fetchText(`${BASE}/products/${id}`);
        if (r.cf) {
          sweepCf = true;
          return;
        }
        if (r.status === 200) {
          const d = extractDetail(r.html, id);
          if (d) {
            detailMap.set(id, d);
            sweepOk++;
          }
        }
      }, CONCURRENCY);
      idxChecked += chunk.length;
      log(`掃描進度 ${idxChecked}/${unknownIds.length}(新發現 ${sweepOk})`);
      if (sweepCf) break;
    }
    if (sweepCf) {
      die(1, `❌ Cloudflare 挑戰頁(全量掃描中途被擋,進度 ${idxChecked}/${unknownIds.length})— 唔寫入,保護歷史。下次可調小 SCRAPE_CONCURRENCY / 調大 SCRAPE_DELAY_MS。`);
    }
    log(`全量掃描:新發現 ${sweepOk} 件,總共 ${detailMap.size} 件`);
    if (detailMap.size < EXPECTED_TOTAL * 0.8) {
      die(1, `❌ 全量掃描只得 ${detailMap.size} 件,但用戶核實應有 ${EXPECTED_TOTAL} 件(達到 <80%)— 掃描唔完整,唔寫入。`);
    }
    if (detailMap.size !== EXPECTED_TOTAL) {
      log(`⚠️ 件數 ${detailMap.size} ≠ 用戶核實 ${EXPECTED_TOTAL}(差 ${detailMap.size - EXPECTED_TOTAL})— 網站可能加咗/減咗貨,記錄照寫但請人手核實。`);
    }
  }

  // ---------- 4) 合併 + 比對 ----------
  // 分類掃描給 categories;詳情給最新價/sku/label
  const scraped = [];
  const seen = new Set();
  const pushProduct = (id, src, cats) => {
    if (seen.has(id)) return;
    const ex = catProducts.get(id);
    const categoryNames = [
      ...new Set([...(cats ?? []), ...(ex ? [...ex.categories] : [])]),
    ];
    const merged = {
      id,
      sku: src.sku ?? ex?.product.sku ?? null,
      name: src.name ?? ex?.product.name ?? `#${id}`,
      label: src.label ?? null,
      categories: categoryNames.length ? categoryNames : undefined,
      price: src.price ?? ex?.product.price ?? null,
      originalPrice: src.originalPrice ?? ex?.product.originalPrice ?? null,
      image: src.image ?? `https://store.scout.org.hk/images/${src.sku ?? ex?.product.sku}/01_thumb.webp`,
      url: `${BASE}/products/${id}`,
    };
    if (merged.price == null && merged.name === `#${id}`) return;
    seen.add(id);
    scraped.push(merged);
  };

  // 先入分類掃描嘅(有分類標籤),再入詳情檢查嘅(價錢最新)
  for (const [id, { product, categories }] of catProducts) {
    pushProduct(id, product, [...categories]);
  }
  for (const [id, d] of detailMap) {
    const prevCats = prevCatalog?.products?.find((p) => p.id === id)?.categories;
    pushProduct(id, d, prevCats ?? []);
  }

  scraped.sort((a, b) =>
    String(a.sku ?? "").localeCompare(String(b.sku ?? ""), undefined, { numeric: true }),
  );
  log(`總共確認 ${scraped.length} 件貨品(用戶核實基準 ${EXPECTED_TOTAL})`);

  const today = hkToday();
  const scrapedAt = new Date().toISOString();
  const result = diffAndMerge({
    scraped,
    prevCatalog,
    prevHistory,
    today,
    scrapedAt,
    apiTotal: null,
    forceBaseline: BASELINE,
  });

  // ---------- 5) 寫入 ----------
  writeFileSync(
    path.join(DATA_DIR, "catalog.json"),
    JSON.stringify(result.catalog, null, 2),
  );
  writeFileSync(
    path.join(DATA_DIR, "history.json"),
    JSON.stringify(result.history, null, 2),
  );

  const ups = result.day.changes.filter((c) => c.type === "up").length;
  const downs = result.day.changes.filter((c) => c.type === "down").length;
  const news = result.day.changes.filter((c) => c.type === "new").length;
  log("─".repeat(50));
  if (result.baseline) {
    log(`✅ 基準運行:已寫入 ${result.catalog.products.length} 件貨,無改價記錄。`);
  } else {
    log(`✅ 完成:${today}(總件數 ${result.day.totalScraped});改價 ${ups} 加價 / ${downs} 減價 / ${news} 新貨`);
    for (const c of result.day.changes.slice(0, 50)) {
      if (c.type === "new") log(`  新貨 ${c.sku ?? c.id} ${c.name}: ${c.price ?? "?"}`);
      else log(`  ${c.type === "up" ? "加價" : "減價"} ${c.sku ?? c.id} ${c.name}: ${c.old} -> ${c.price} (${c.pct > 0 ? "+" : ""}${c.pct}%)`);
    }
    if (result.day.changes.length > 50) log(`  …另有 ${result.day.changes.length - 50} 項`);
  }
  if (result.missingToday > 0) {
    log(`ℹ️ 有 ${result.missingToday} 件舊貨今次冇出現(記錄保留)。`);
  }
}

main().catch((e) => {
  console.error("❌ 未預期錯誤:", e);
  process.exit(3);
});
