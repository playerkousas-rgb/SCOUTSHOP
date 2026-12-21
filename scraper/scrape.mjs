#!/usr/bin/env node
// scrape.mjs — 每日抓取 store.scout.org.hk 全部貨品價錢,寫入 public/data/*.json
//
// 策略:
// 1. 用 Playwright 開 /products,一邊聽 network response(捉 JSON API)
// 2. 捉到 API → 驗證 → 直接重播 page=1..N(快而穩);分類頁都照樣重播攞分類標籤
// 3. 捉唔到 → fallback:逐頁 goto ?page=N 用 DOM 抽取
// 4. 比對累積目錄(catalog.json)→ 產生改價事件,寫 catalog.json + history.json
// 5. 0 件 / 少過上次一半 → 即刻停,唔准寫入(保護歷史)
//
// 環境變數:
//   SCRAPE_BASE_URL     預設 https://store.scout.org.hk(測試用)
//   SCRAPE_MAX_PAGES    頁數上限,預設 400
//   SCRAPE_PAGE_DELAY_MS 每頁之間延遲,預設 400
//   SCRAPE_BASELINE     設 1 = 強制做基準(唔產生改價事件)
//   SCRAPE_CATEGORIES   設 0 = 跳過分類標籤掃描(預設 1)

import { chromium } from "playwright";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractFromHtml, parsePrice } from "./extract.mjs";
import { diffAndMerge, guardPlausible, hkToday } from "./diff.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "public", "data");
const DEBUG_DIR = path.join(__dirname, "debug");

const BASE = (
  process.env.SCRAPE_BASE_URL || "https://store.scout.org.hk"
).replace(/\/+$/, "");
const MAX_PAGES = Number(process.env.SCRAPE_MAX_PAGES || 400);
const PAGE_DELAY_MS = Number(process.env.SCRAPE_PAGE_DELAY_MS || 400);
const FORCE_BASELINE = process.env.SCRAPE_BASELINE === "1";
const DO_CATEGORIES = process.env.SCRAPE_CATEGORIES !== "0";
const CATEGORY_CAP = 80;
const PAGES_PER_CATEGORY_CAP = 80;

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const die = (code, ...a) => {
  console.error(new Date().toISOString().slice(11, 19), ...a);
  process.exit(code);
};

function readJsonIfExists(p) {
  try {
    if (!existsSync(p)) return null;
    return JSON.parse(readFileSync(p, "utf8"));
  } catch (e) {
    log(`警告:讀唔到 ${p}:${e.message}`);
    return null;
  }
}

function dumpDebug(name, data) {
  try {
    mkdirSync(DEBUG_DIR, { recursive: true });
    const p = path.join(DEBUG_DIR, name);
    writeFileSync(p, typeof data === "string" ? data : JSON.stringify(data, null, 2));
    log(`debug:已寫 ${p}`);
  } catch (e) {
    log(`debug:寫 ${name} 失敗(唔影響結果):${e.message}`);
  }
}

// ---------- API response 分析 ----------

function looksLikeProduct(o) {
  if (!o || typeof o !== "object" || Array.isArray(o)) return false;
  const keys = Object.keys(o).map((k) => k.toLowerCase());
  const hasId =
    keys.includes("id") || keys.some((k) => /productid|itemid|sku$/.test(k));
  const hasPrice = keys.some((k) => /price/.test(k));
  const hasName = keys.some((k) => /name|title/.test(k));
  return hasId && (hasPrice || hasName);
}

function findProductArray(json) {
  let best = null;
  const seen = new Set();
  const visit = (node, parent) => {
    if (!node || typeof node !== "object") return;
    if (seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      const productLike = node.filter(looksLikeProduct).length;
      if (
        node.length > 0 &&
        productLike >= Math.max(1, Math.floor(node.length * 0.5)) &&
        (!best || node.length > best.arr.length)
      ) {
        best = { arr: node, parent };
      }
      return;
    }
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith("$")) continue;
      visit(v, node);
    }
  };
  visit(json, null);
  if (!best) return null;
  let total = null;
  if (best.parent && typeof best.parent === "object") {
    for (const [k, v] of Object.entries(best.parent)) {
      if (/total|count/i.test(k) && typeof v === "number" && v > 0) total = v;
    }
  }
  return { arr: best.arr, total };
}

function pickText(v) {
  if (v == null) return undefined;
  if (typeof v === "string") return v.trim() || undefined;
  if (typeof v === "number") return String(v);
  if (typeof v === "object") {
    for (const k of ["tc", "zh", "zhHant", "zh_TW", "cht", "name"]) {
      if (typeof v[k] === "string" && v[k].trim()) return v[k].trim();
    }
    for (const v2 of Object.values(v)) {
      if (typeof v2 === "string" && v2.trim()) return v2.trim();
    }
  }
  return undefined;
}

function pick(o, ...keys) {
  if (!o) return undefined;
  const lower = {};
  for (const [k, v] of Object.entries(o)) lower[k.toLowerCase()] = v;
  for (const key of keys) {
    const v = lower[key.toLowerCase()];
    if (v != null && v !== "") return v;
  }
  return undefined;
}

function normalizeApiProduct(o) {
  if (!o || typeof o !== "object") return null;
  let id = pick(o, "id", "productId", "itemId");
  if (typeof id === "string") id = id.match(/\d+/)?.[0];
  id = Number(id);
  if (!Number.isFinite(id) || id <= 0) return null;

  const name = pickText(pick(o, "name", "productName", "title", "displayName")) ?? "";
  const price = parsePrice(pick(o, "price", "sellPrice", "unitPrice", "currentPrice", "salesPrice", "onlinePrice", "netPrice"));
  const originalPrice = parsePrice(pick(o, "originalPrice", "listPrice", "msrp", "regularPrice", "crossPrice", "markedPrice", "retailPrice"));
  let sku = pickText(pick(o, "sku", "code", "productCode", "itemCode", "itemNo", "stockCode")) ?? null;
  let image = pickText(pick(o, "thumbnail", "thumb", "image", "imageUrl", "img", "coverImage", "photo")) ?? null;
  if (typeof image === "string" && image && !image.startsWith("http")) {
    image = BASE + (image.startsWith("/") ? "" : "/") + image;
  }
  if ((!sku || !/^\d+$/.test(sku)) && typeof image === "string") {
    const m = image.match(/\/images\/(\d+)\//);
    if (m) sku = m[1];
  }
  const label = pickText(pick(o, "spec", "specification", "description", "subtitle", "shortDesc", "size")) ?? null;
  const categoryName = pickText(pick(o, "categoryName", "category", "groupName")) ?? null;

  return {
    id,
    sku: sku ?? null,
    name: name || `#${id}`,
    label,
    categories: categoryName ? [categoryName] : undefined,
    price,
    originalPrice: originalPrice ?? null,
    image: image ?? null,
    url: `${BASE}/products/${id}`,
  };
}

function setQueryParam(urlStr, key, value) {
  const u = new URL(urlStr);
  u.searchParams.set(key, String(value));
  return u.toString();
}

function detectPageParam(urlStr) {
  const u = new URL(urlStr);
  for (const k of u.searchParams.keys()) {
    if (/^(page|pageno|pageindex|currentpage|p)$/i.test(k)) return k;
  }
  return "page";
}

// ---------- main ----------

async function waitSettled(page, timeout = 12000) {
  try {
    await page.waitForLoadState("networkidle", { timeout: 8000 });
  } catch {}
  const deadline = Date.now() + timeout;
  let last = -1;
  let stable = 0;
  while (Date.now() < deadline && stable < 2) {
    const n = await page
      .evaluate(
        () => document.querySelectorAll('a[href*="/products/"]').length,
      )
      .catch(() => 0);
    if (n === last && n > 0) stable++;
    else stable = 0;
    last = n;
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(200);
}

async function dismissCookieBanner(page) {
  const texts = ["同意", "接受", "我知道", "OK", "確定", "Accept", "OK, Got it"];
  for (const t of texts) {
    try {
      const btn = page.locator(`button:has-text("${t}"), a:has-text("${t}")`).first();
      if (await btn.isVisible({ timeout: 300 })) {
        await btn.click({ timeout: 2000 });
        log("已按 cookie 横額:", t);
        await page.waitForTimeout(300);
        return;
      }
    } catch {}
  }
}

async function main() {
  mkdirSync(DATA_DIR, { recursive: true });

  const prevCatalog = readJsonIfExists(path.join(DATA_DIR, "catalog.json"));
  const prevHistory = readJsonIfExists(path.join(DATA_DIR, "history.json"));

  log("啟動瀏覽器…");
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    viewport: { width: 1366, height: 900 },
    locale: "zh-HK",
  });
  const page = await context.newPage();

  const apiHits = []; // { url, json, at }
  page.on("response", async (res) => {
    try {
      const req = res.request();
      const rt = req.resourceType();
      if (rt !== "xhr" && rt !== "fetch") return;
      const ct = (res.headers()["content-type"] || "").toLowerCase();
      if (!ct.includes("json")) return;
      const url = res.url();
      if (!url.startsWith(BASE) && !url.startsWith("/")) return;
      const json = await res.json().catch(() => null);
      if (json) apiHits.push({ url, json });
    } catch {}
  });

  // 1) 開產品列表第一頁
  const listUrl = `${BASE}/products`;
  log("Fetch:", listUrl);
  try {
    await page.goto(listUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
  } catch (e) {
    die(1, "開唔到產品列表頁:", e.message);
  }
  await dismissCookieBanner(page);
  await waitSettled(page);

  const html1 = await page.content();
  dumpDebug("page1.html", html1);
  const dom1 = extractFromHtml(html1);
  log(`DOM 第 1 頁:抽出 ${dom1.products.length} 件,分類連結 ${dom1.categories.length} 個`);
  dumpDebug("dom-page1.json", dom1);
  try {
    await page.screenshot({ path: path.join(DEBUG_DIR, "page1.png"), fullPage: false });
    log("debug:已寫 page1.png");
  } catch {}

  const domIds = new Set(dom1.products.map((p) => p.id));
  const collected = new Map(); // id → product record(API 優先,DOM 補位)
  const addRecords = (records, source) => {
    let added = 0;
    for (const r of records) {
      if (!r || !Number.isFinite(r.id)) continue;
      const existing = collected.get(r.id);
      if (!existing) {
        collected.set(r.id, { ...r, __src: source });
        added++;
      } else {
        // API 優先;DOM 補缺
        for (const k of ["sku", "name", "label", "price", "originalPrice", "image", "url"]) {
          if (existing[k] == null && r[k] != null) existing[k] = r[k];
        }
        if (r.categories && source === "api") existing.categories = r.categories;
      }
    }
    return added;
  };
  addRecords(dom1.products, "dom");

  // 2) 嘗試捉 API:先撳一頁「下一頁」觸發 XHR(如有)
  let apiEndpoint = null; // { urlTemplate, pageParam, total }
  const tryLearnEndpointFromHits = () => {
    for (const hit of [...apiHits].reverse()) {
      const found = findProductArray(hit.json);
      if (found && found.arr.length >= 3) {
        return { url: hit.url, total: found.total };
      }
    }
    return null;
  };

  const clickNextPage = async () => {
    const selectors = [
      'a[rel="next"]',
      '[class*="pagination"] a',
      '[class*="pager"] a',
      '[class*="pagination"] button',
      'li[class*="next"] a, li[class*="next"] button',
    ];
    for (const sel of selectors) {
      try {
        const cands = await page.$$(sel);
        for (const el of cands) {
          const txt = (await el.textContent().catch(() => "")) || "";
          const visible = await el.isVisible().catch(() => false);
          if (!visible) continue;
          if (/^\s*(下|>|»|›|next)\s*$/i.test(txt) || /^\s*\d+\s*$/.test(txt)) {
            await el.click({ timeout: 3000 });
            return true;
          }
        }
      } catch {}
    }
    return false;
  };

  let hit = tryLearnEndpointFromHits();
  if (!hit) {
    log("暫未見產品 API,嘗試撳下一頁觸發…");
    if (await clickNextPage()) {
      await waitSettled(page, 6000);
      hit = tryLearnEndpointFromHits();
    }
  }
  if (!hit) {
    // 試下自己去 ?page=2 觸發 client fetch
    try {
      await page.goto(`${BASE}/products?page=2`, { waitUntil: "domcontentloaded", timeout: 45000 });
      await waitSettled(page, 6000);
      hit = tryLearnEndpointFromHits();
    } catch {}
    if (hit) {
      const dom2 = extractFromHtml(await page.content());
      addRecords(dom2.products, "dom");
      log(`DOM ?page=2:抽出 ${dom2.products.length} 件`);
    }
  }

  // 3) 驗證 API endpoint:重播 page=1,同 DOM 第一頁比較
  if (hit) {
    const pageParam = detectPageParam(hit.url);
    log(`發現疑似 API:${hit.url}`);
    try {
      const probeUrl = setQueryParam(hit.url, pageParam, 1);
      const json = await page.evaluate(async (u) => {
        try {
          const r = await fetch(u, { headers: { accept: "application/json" }, credentials: "include" });
          if (!(r.headers.get("content-type") || "").includes("json")) return null;
          return await r.json();
        } catch {
          return null;
        }
      }, probeUrl);
      const found = json && findProductArray(json);
      if (found && found.arr.length) {
        const apiIds = found.arr
          .map(normalizeApiProduct)
          .filter(Boolean)
          .map((p) => p.id);
        const overlap = apiIds.filter((id) => domIds.has(id)).length;
        log(`API page=1 重播:${apiIds.length} 件,同 DOM 重疊 ${overlap} 件`);
        if (overlap >= Math.min(apiIds.length, domIds.size) * 0.4 && overlap >= 3) {
          apiEndpoint = { urlTemplate: hit.url, pageParam, total: hit.total ?? found.total ?? null };
          log("✓ API 驗證成功,之後直接重播(快很多)");
        } else {
          log("✗ API 同 DOM 對唔上,改用 DOM 逐頁模式");
        }
      }
    } catch (e) {
      log("API 驗證失敗:", e.message);
    }
  }

  dumpDebug(
    "api-hits.json",
    apiHits.slice(0, 10).map((h) => {
      const found = findProductArray(h.json);
      return {
        url: h.url,
        arrayLen: found ? found.arr.length : 0,
        total: found ? found.total : null,
        sample: found && found.arr.length ? JSON.stringify(found.arr[0]).slice(0, 4000) : null,
      };
    }),
  );

  // 4) 主迴圈:攞晒所有頁
  let apiTotal = apiEndpoint?.total ?? null;
  const fetchJson = async (url) =>
    page.evaluate(async (u) => {
      try {
        const r = await fetch(u, { headers: { accept: "application/json" }, credentials: "include" });
        if (!(r.headers.get("content-type") || "").includes("json")) return null;
        return await r.json();
      } catch {
        return null;
      }
    }, url);

  if (apiEndpoint) {
    for (let p = 1; p <= MAX_PAGES; p++) {
      const url = setQueryParam(apiEndpoint.urlTemplate, apiEndpoint.pageParam, p);
      const json = await fetchJson(url);
      const found = json && findProductArray(json);
      const records = found ? found.arr.map(normalizeApiProduct).filter(Boolean) : [];
      if (p === 1 && found?.total != null) apiTotal = found.total;
      const added = addRecords(records, "api");
      log(`API 第 ${p} 頁:${records.length} 件(新增 ${added},累計 ${collected.size})`);
      if (!records.length || added === 0) break;
      if (apiTotal && collected.size >= apiTotal) {
        log(`已達 API 回報總數(${apiTotal}),停。`);
        break;
      }
      await page.waitForTimeout(PAGE_DELAY_MS);
    }
  } else {
    // DOM fallback:?page=N 逐頁行
    log("進入 DOM 逐頁模式…");
    let noNewStreak = 0;
    for (let p = 2; p <= MAX_PAGES; p++) {
      const url = `${BASE}/products?page=${p}`;
      log("Fetch:", url);
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      } catch (e) {
        log("goto 失敗,停:", e.message);
        break;
      }
      await waitSettled(page, 8000);
      const dom = extractFromHtml(await page.content());
      const added = addRecords(dom.products, "dom");
      log(`DOM 第 ${p} 頁:${dom.products.length} 件(新增 ${added},累計 ${collected.size})`);
      if (dom.products.length === 0 || added === 0) {
        noNewStreak++;
        if (noNewStreak >= 2) break;
      } else {
        noNewStreak = 0;
      }
      await page.waitForTimeout(PAGE_DELAY_MS);
    }
  }

  // 5) 分類標籤:API 模式先做(平);DOM 模式只靠列表頁 nav
  if (apiEndpoint && DO_CATEGORIES) {
    const catList = dom1.categories.filter((c) => c.id > 0).slice(0, CATEGORY_CAP);
    log(`分類掃描:${catList.length} 個分類`);
    const catEndpoint = apiEndpoint.urlTemplate.includes("categoryId=")
      ? apiEndpoint.urlTemplate
      : setQueryParam(apiEndpoint.urlTemplate, "categoryId", 1); // 試插入;若 API 唔支援就會同全站一樣,會自動跳過
    const allPage1Ids = new Set();
    // 基準:全站第一頁(用嚟偵測「分類參數無效」)
    try {
      const j = await fetchJson(setQueryParam(apiEndpoint.urlTemplate, apiEndpoint.pageParam, 1));
      const f = j && findProductArray(j);
      if (f) for (const p of f.arr.map(normalizeApiProduct).filter(Boolean)) allPage1Ids.add(p.id);
    } catch {}
    for (const cat of catList) {
      let catNew = 0;
      const idsSeen = new Set();
      let pages = 0;
      const urlBase = setQueryParam(catEndpoint, "categoryId", cat.id);
      for (let p = 1; p <= PAGES_PER_CATEGORY_CAP; p++) {
        const url = setQueryParam(urlBase, apiEndpoint.pageParam, p);
        const json = await fetchJson(url);
        const found = json && findProductArray(json);
        const records = found ? found.arr.map(normalizeApiProduct).filter(Boolean) : [];
        pages++;
        for (const r of records) {
          if (idsSeen.has(r.id)) continue;
          idsSeen.add(r.id);
          const ex = collected.get(r.id);
          if (ex) {
            ex.categories = [...new Set([...(ex.categories || []), cat.name])];
          } else {
            // 分類頁見到但全站列表冇嘅貨:照加入(確保冇漏)
            collected.set(r.id, { ...r, categories: [cat.name], __src: "api-cat" });
            catNew++;
          }
        }
        if (!records.length) break;
        // 偵測分類參數無效(同全站第一頁完全一樣)
        if (p === 1 && records.length === allPage1Ids.size && records.every((r) => allPage1Ids.has(r.id))) {
          log(`分類 ${cat.id}(${cat.name})參數似乎無效,跳過其餘分類`);
          break;
        }
        if (p === 1 && idsSeen.size === 0) break;
        await page.waitForTimeout(PAGE_DELAY_MS);
      }
      log(`分類 ${cat.id} ${cat.name}:${pages} 頁,貨品 ${idsSeen.size} 件(新加入 ${catNew})`);
    }
  }

  // 6) 整理輸出
  const scraped = [...collected.values()].map(({ __src, ...r }) => ({
    ...r,
    categories: r.categories && r.categories.length ? r.categories : undefined,
  }));
  // SKU 由圖片 URL 補位
  for (const r of scraped) {
    if ((!r.sku || !/^\d+$/.test(r.sku)) && typeof r.image === "string") {
      const m = r.image.match(/\/images\/(\d+)\//);
      if (m) r.sku = m[1];
    }
  }
  scraped.sort((a, b) =>
    String(a.sku ?? "").localeCompare(String(b.sku ?? ""), undefined, {
      numeric: true,
    }),
  );

  log(`總共抽到 ${scraped.length} 件貨品${apiTotal ? `(網站 API 報總數 ${apiTotal})` : ""}`);
  if (apiTotal && scraped.length < apiTotal) {
    log(`⚠️ 警告:抄到 ${scraped.length} 件,但網站報 ${apiTotal} 件 — 可能未抄齊,請睇 debug artifacts`);
  }

  const guard = guardPlausible(scraped, prevCatalog);
  if (!guard.ok) {
    if (guard.reason === "SCRAPED_ZERO") {
      dumpDebug("failure.json", { reason: guard.reason, at: new Date().toISOString() });
      die(1, "❌ 一件貨都抄唔到 — 唔寫入 Excel/JSON,保護歷史記錄。請睇 debug artifacts 搵原因。");
    } else {
      dumpDebug("failure.json", { reason: guard.reason, ...guard, at: new Date().toISOString() });
      die(
        2,
        `❌ 今次抄到 ${guard.nowCount} 件,但之前有 ${guard.prevCount} 件(少咗超過一半)— 唔寫入,保護歷史記錄。可能網站改版或抓取未抄齊。`,
      );
    }
  }

  const today = hkToday();
  const scrapedAt = new Date().toISOString();
  const result = diffAndMerge({
    scraped,
    prevCatalog,
    prevHistory,
    today,
    scrapedAt,
    apiTotal,
    forceBaseline: FORCE_BASELINE,
  });

  // 7) 寫入
  const catalogPath = path.join(DATA_DIR, "catalog.json");
  const historyPath = path.join(DATA_DIR, "history.json");
  writeFileSync(catalogPath, JSON.stringify(result.catalog, null, 2));
  writeFileSync(historyPath, JSON.stringify(result.history, null, 2));

  const ups = result.day.changes.filter((c) => c.type === "up").length;
  const downs = result.day.changes.filter((c) => c.type === "down").length;
  const news = result.day.changes.filter((c) => c.type === "new").length;

  log("─".repeat(50));
  if (result.baseline) {
    log(`✅ 第一次運行(基準):已寫入 ${result.catalog.products.length} 件貨,無改價記錄。`);
  } else {
    log(
      `✅ 完成:寫入 ${catalogPath}\n   日期欄位:${today}(總件數 ${result.day.totalScraped})\n   改價:${ups} 加價 / ${downs} 減價 / ${news} 新貨`,
    );
  }
  if (result.missingToday > 0) {
    log(`ℹ️ 有 ${result.missingToday} 件舊貨今次目錄冇出現(記錄保留,唔刪)。`);
  }
  log(`改價詳情:`);
  for (const c of result.day.changes.slice(0, 50)) {
    if (c.type === "new") log(`  新貨 ${c.sku ?? c.id} ${c.name}: ${c.price ?? "?"}`);
    else log(`  ${c.type === "up" ? "加價" : "減價"} ${c.sku ?? c.id} ${c.name}: ${c.old} -> ${c.price} (${c.pct > 0 ? "+" : ""}${c.pct}%)`);
  }
  if (result.day.changes.length > 50) log(`  …另有 ${result.day.changes.length - 50} 項`);

  await browser.close();
  process.exit(0);
}

main().catch((e) => {
  console.error("❌ 未預期錯誤:", e);
  process.exit(3);
});
