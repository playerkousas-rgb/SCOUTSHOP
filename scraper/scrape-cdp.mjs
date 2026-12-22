#!/usr/bin/env node
// scrape-cdp.mjs v3 — minimal CDP:借 Chrome 個 console fetch,唔碰導航(零自動化訊號)
//
// 前提:Chrome 已開住(帶 --remote-debugging-port=9222 --user-data-dir=C:\cfchrome),
//       並且有一個 tab 喺 store.scout.org.hk(bat 會自動開;首次可能要撳一下挑戰盒)。
//
// 點解過到 Cloudflare:導航由 Chrome 正常做(bat start chrome / 人手),scraper 淨係
// Runtime.evaluate(= DevTools console)喺已過挑戰嘅頁入面用 fetch() 攞 HTML。
// (v1.6 用 Playwright connectOverCDP + goto — 佢接管頁面會注入自動化訊號,CF 即挑戰;已棄用。)
//
// 流程:分類掃描(12 類第 1 頁)→ 已知貨品逐一查詳情 → (FULL)even ID 2–2700 掃描
//       → diff → catalog.json + history.json(bat 自動 commit+push)
//
// 環境變數:SCRAPE_FULL、SCRAPE_BASELINE、SCRAPE_DELAY_MS、SCRAPE_MAX_ID、CDP_PORT

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CdpTab, findOrCreateTab } from "./cdp-client.mjs";
import { extractDetail, extractListPage, looksLikeCloudflare } from "./extract-http.mjs";
import { diffAndMerge, hkToday } from "./diff.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "public", "data");

const BASE = (process.env.SCRAPE_BASE_URL || "https://store.scout.org.hk").replace(/\/+$/, "");
const FULL = process.env.SCRAPE_FULL === "1";
const BASELINE_ENV = process.env.SCRAPE_BASELINE;
const DELAY_MS = Number(process.env.SCRAPE_DELAY_MS || 120);
const MAX_ID = Number(process.env.SCRAPE_MAX_ID || 2700);
const CONCURRENCY = Number(process.env.SCRAPE_CONCURRENCY || 3);
const CDP_PORT = Number(process.env.CDP_PORT || 9222);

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

// 安裝頁內 fetch helper(一次過):真 Chrome fetch,同源,自動帶 CF clearance cookie
const INSTALL_FN = `(() => {
  if (globalThis.__scFetch) return true;
  globalThis.__scFetch = async (u) => {
    try {
      const r = await fetch(u, {
        headers: { "Accept-Language": "zh-HK,zh-TW;q=0.9" },
        signal: AbortSignal.timeout(30000),
      });
      return { status: r.status, text: await r.text() };
    } catch (e) {
      return { status: 0, text: "", error: String((e && e.message) || e) };
    }
  };
  return true;
})()`;

async function main() {
  mkdirSync(DATA_DIR, { recursive: true });
  const prevCatalog = readJsonIfExists(path.join(DATA_DIR, "catalog.json"));
  const prevHistory = readJsonIfExists(path.join(DATA_DIR, "history.json"));
  const forceBaseline =
    BASELINE_ENV === "1"
      ? true
      : BASELINE_ENV === "0"
        ? false
        : !prevCatalog?.products?.length || prevCatalog.products.length < 120;

  // ---------- 1) 接上 Chrome tab ----------
  log(`連接 Chrome(minimal CDP, port ${CDP_PORT})…`);
  let targets;
  try {
    targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
  } catch (e) {
    die(
      1,
      `❌ 連唔上 Chrome debug port ${CDP_PORT}(${e.message})`,
      "   bat 會自動帶起 Chrome;手動測試(Win+R):",
      `   chrome --user-data-dir=C:\\cfchrome --remote-debugging-port=9222 "https://store.scout.org.hk/products"`,
    );
  }
  let target = targets.find((t) => t.type === "page" && (t.url || "").startsWith(BASE));
  if (!target) {
    log(`冇現成 tab,開一個:${BASE}/products`);
    target = await findOrCreateTab(CDP_PORT, `${BASE}/products`);
  }
  const tab = await CdpTab.connect(target.webSocketDebuggerUrl);

  // 等頁面就緒 + 偵測挑戰頁
  const getState = () =>
    tab.evaluate(
      `({ title: document.title, url: location.href, html: document.documentElement.outerHTML })`,
    );
  let state = await getState();
  for (let i = 0; i < 3; i++) {
    if (!looksLikeCloudflare(state.html).blocked) break;
    log("⛔ Cloudflare 挑戰頁 — 90 秒俾你喺 Chrome 撳「驗證您是人類」(撳完自動繼續)…");
    await new Promise((r) => setTimeout(r, 90000));
    state = await getState();
  }
  if (looksLikeCloudflare(state.html).blocked) {
    die(1, "❌ 挑戰仍未過 — 唔寫入。喺呢個 Chrome 手動行一次商店,之後再行一次。");
  }
  log("✅ 頁面就緒:", state.title);

  // 安裝頁內 fetch helper
  await tab.evaluate(INSTALL_FN);

  // ---------- 2) 頁內 fetch wrapper(挑戰頁自動等) ----------
  const fetchViaPage = async (url, tries = 3) => {
    for (let i = 0; i < tries; i++) {
      const r = await tab.evaluate(`__scFetch(${JSON.stringify(url)})`, { awaitPromise: true });
      if (!r || r.error) {
        if (i === tries - 1) return { status: 0, html: "", error: r?.error ?? "evaluate 失敗" };
        await new Promise((r2) => setTimeout(r2, 1000));
        continue;
      }
      if (looksLikeCloudflare(r.text).blocked) {
        log(`⛔ Cloudflare 挑戰頁:${url}`);
        if (i === tries - 1) return { status: r.status, html: r.text, cf: true };
        log("   → 90 秒俾你喺 Chrome 撳「驗證您是人類」…");
        await new Promise((r2) => setTimeout(r2, 90000));
        continue;
      }
      return { status: r.status, html: r.text, cf: false };
    }
  };

  // ---------- 3) 分類掃描 ----------
  log("=== 分類掃描(12 類第 1 頁) ===");
  const catProducts = new Map(); // id → {product, categories:Set}
  const addFromList = (html, catName) => {
    const { products } = extractListPage(html);
    for (const p of products) {
      const ex = catProducts.get(p.id);
      if (ex) {
        if (catName) ex.categories.add(catName);
        if (ex.product.price == null && p.price != null) ex.product = p;
      } else {
        catProducts.set(p.id, { product: p, categories: catName ? new Set([catName]) : new Set() });
      }
    }
    return products.length;
  };

  const mainList = await fetchViaPage(`${BASE}/products`);
  if (!mainList || mainList.cf || mainList.status !== 200) {
    die(1, `❌ /products 抓取失敗(${mainList ? `HTTP ${mainList.status}${mainList.cf ? " + CF" : ""}` : "網絡錯誤"})— 唔寫入。`);
  }
  log(`/products:${addFromList(mainList.html, null)} 件`);
  await new Promise((r) => setTimeout(r, DELAY_MS));

  for (const cat of CATEGORIES) {
    const r = await fetchViaPage(`${BASE}/products?categoryId=${cat.id}`);
    if (!r || r.cf) die(1, `❌ 分類 ${cat.id} 被挑戰頁擋住 — 唔寫入。`);
    if (r.status !== 200) {
      log(`分類 ${cat.id} ${cat.name}:HTTP ${r.status}(跳過)`);
      continue;
    }
    log(`分類 ${cat.id} ${cat.name}(應 ${cat.expected}):頁 1 見到 ${addFromList(r.html, cat.name)} 件`);
    await new Promise((r2) => setTimeout(r2, DELAY_MS));
  }
  log(`分類掃描合計:${catProducts.size} 件唔重複`);
  if (catProducts.size < 40) {
    die(1, `❌ 分類掃描只得 ${catProducts.size} 件(<40)— 結構可能變咗,唔寫入。`);
  }

  // ---------- 4) 已知貨品詳情檢查 ----------
  const knownIds = new Set(prevCatalog?.products?.map((p) => p.id) ?? []);
  const checkIds = [...new Set([...knownIds, ...catProducts.keys()])];
  log(`=== 已知貨品詳情檢查:${checkIds.length} 件 ===`);
  const detailMap = new Map();
  let detailFail = 0;
  let idx = 0;
  const workerDetail = async () => {
    while (idx < checkIds.length) {
      const id = checkIds[idx++];
      const r = await fetchViaPage(`${BASE}/products/${id}`);
      if (r && !r.cf && r.status === 200) {
        const d = extractDetail(r.html, id);
        if (d) detailMap.set(id, d);
        else detailFail++;
      } else {
        detailFail++;
      }
      await new Promise((r2) => setTimeout(r2, DELAY_MS));
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, workerDetail));
  log(`詳情檢查:成功 ${detailMap.size},失敗 ${detailFail}`);
  if (detailFail > checkIds.length * 0.2) {
    die(1, `❌ 詳情頁失敗 ${detailFail}/${checkIds.length}(>20%)— 唔寫入,保護歷史。`);
  }

  // ---------- 5) 全量 ID 掃描(FULL) ----------
  if (FULL) {
    log(`=== 全量 ID 掃描:even 2–${MAX_ID}(未知部分) ===`);
    const unknownIds = [];
    for (let i = 2; i <= MAX_ID; i += 2) if (!detailMap.has(i)) unknownIds.push(i);
    log(`待掃 ${unknownIds.length} 個未知 ID`);
    let sweepOk = 0;
    let sweepCf = false;
    let done = 0;
    const idx2 = { v: 0 };
    const workerSweep = async () => {
      while (idx2.v < unknownIds.length) {
        const id = unknownIds[idx2.v++];
        const r = await fetchViaPage(`${BASE}/products/${id}`);
        done++;
        if (r && !r.cf && r.status === 200) {
          const d = extractDetail(r.html, id);
          if (d) {
            detailMap.set(id, d);
            sweepOk++;
          }
        }
        if (r && r.cf) sweepCf = true;
        if (done % 100 === 0) log(`掃描進度 ${done}/${unknownIds.length}(新發現 ${sweepOk})`);
        if (sweepCf) return;
        await new Promise((r2) => setTimeout(r2, DELAY_MS));
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, workerSweep));
    if (sweepCf) {
      die(1, `❌ 全量掃描被挑戰頁擋住(進度 ${done}/${unknownIds.length})— 唔寫入,保護歷史。再行一次;若持續,喺 Chrome 手動行一次商店。`);
    }
    log(`全量掃描:新發現 ${sweepOk} 件,總共 ${detailMap.size} 件`);
    if (detailMap.size < EXPECTED_TOTAL * 0.8) {
      die(1, `❌ 全量只得 ${detailMap.size} 件(<80% of ${EXPECTED_TOTAL})— 掃描唔完整,唔寫入。`);
    }
    if (detailMap.size !== EXPECTED_TOTAL) {
      log(`⚠️ 件數 ${detailMap.size} ≠ 核實 ${EXPECTED_TOTAL}(差 ${detailMap.size - EXPECTED_TOTAL})— 網站可能加減咗貨;記錄照寫,請對返分類頁核實。`);
    } else {
      log(`✅ 件數 ${detailMap.size} = 核實 ${EXPECTED_TOTAL},齊貨!`);
    }
  }

  // ---------- 6) 合併 + diff + 寫入 ----------
  const scraped = [];
  const seen = new Set();
  const pushProduct = (id, src, cats) => {
    if (seen.has(id)) return;
    const ex = catProducts.get(id);
    const d = detailMap.get(id);
    const categoryNames = [...new Set([...(cats ?? []), ...(ex ? [...ex.categories] : [])])];
    const sku = d?.sku ?? ex?.product.sku ?? null;
    const merged = {
      id,
      sku,
      name: d?.name ?? ex?.product.name ?? `#${id}`,
      label: d?.label ?? null,
      categories: categoryNames.length ? categoryNames : undefined,
      price: d?.price ?? ex?.product.price ?? null,
      originalPrice: d?.originalPrice ?? ex?.product.originalPrice ?? null,
      image: d?.image ?? (sku ? `${BASE}/images/${sku}/01_thumb.webp` : null),
      url: `${BASE}/products/${id}`,
    };
    if (merged.price == null && merged.name === `#${id}`) return;
    seen.add(id);
    scraped.push(merged);
  };
  for (const [id, { product, categories }] of catProducts) pushProduct(id, product, [...categories]);
  for (const [id, d] of detailMap) {
    const prevCats = prevCatalog?.products?.find((p) => p.id === id)?.categories;
    pushProduct(id, d, prevCats ?? []);
  }
  scraped.sort((a, b) =>
    String(a.sku ?? "").localeCompare(String(b.sku ?? ""), undefined, { numeric: true }),
  );
  log(`總共確認 ${scraped.length} 件貨品(核實基準 ${EXPECTED_TOTAL})`);

  const today = hkToday();
  const scrapedAt = new Date().toISOString();
  const result = diffAndMerge({
    scraped,
    prevCatalog,
    prevHistory,
    today,
    scrapedAt,
    apiTotal: null,
    forceBaseline,
  });

  writeFileSync(path.join(DATA_DIR, "catalog.json"), JSON.stringify(result.catalog, null, 2));
  writeFileSync(path.join(DATA_DIR, "history.json"), JSON.stringify(result.history, null, 2));

  const ups = result.day.changes.filter((c) => c.type === "up").length;
  const downs = result.day.changes.filter((c) => c.type === "down").length;
  const news = result.day.changes.filter((c) => c.type === "new").length;
  log("─".repeat(50));
  if (result.baseline) {
    log(`✅ 基準運行:已寫入 ${result.catalog.products.length} 件貨,無改價記錄。`);
  } else {
    log(`✅ 完成:${today}(總件數 ${result.day.totalScraped});${ups} 加價 / ${downs} 減價 / ${news} 新貨`);
    for (const c of result.day.changes.slice(0, 50)) {
      if (c.type === "new") log(`  新貨 ${c.sku ?? c.id} ${c.name}: ${c.price ?? "?"}`);
      else log(`  ${c.type === "up" ? "加價" : "減價"} ${c.sku ?? c.id} ${c.name}: ${c.old} -> ${c.price} (${c.pct > 0 ? "+" : ""}${c.pct}%)`);
    }
    if (result.day.changes.length > 50) log(`  …另有 ${result.day.changes.length - 50} 項`);
  }
  if (result.missingToday > 0) {
    log(`ℹ️ ${result.missingToday} 件舊貨今次冇出現(記錄保留)。`);
  }
}

main().catch((e) => {
  console.error("❌ 未預期錯誤:", e);
  process.exit(3);
});
