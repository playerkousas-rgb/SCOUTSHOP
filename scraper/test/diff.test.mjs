// diff.test.mjs — 測試比對/合併/保護邏輯
import { test } from "node:test";
import assert from "node:assert/strict";
import { diffAndMerge, guardPlausible, hkToday, upsertDay, roundPct } from "../diff.mjs";

const P = (id, sku, name, price, extra = {}) => ({
  id,
  sku,
  name,
  price,
  url: `https://store.scout.org.hk/products/${id}`,
  ...extra,
});

test("hkToday 用香港日期(UTC+8)", () => {
  // 2026-12-21 17:00 UTC = 22-12 香港
  assert.equal(hkToday(Date.UTC(2026, 11, 21, 17, 0)), "2026-12-22");
  // 2026-12-21 01:00 UTC = 21-12 香港(日常 cron 情況)
  assert.equal(hkToday(Date.UTC(2026, 11, 21, 1, 0)), "2026-12-21");
});

test("roundPct 四捨五入到兩位", () => {
  assert.equal(roundPct(108, 99), 9.09);
  assert.equal(roundPct(450, 540), -16.67);
  assert.equal(roundPct(22, 22), 0);
});

test("第一次運行 = 基準:冇改價事件", () => {
  const r = diffAndMerge({
    scraped: [P(1, "111", "A", 10), P(2, "222", "B", 20)],
    prevCatalog: null,
    prevHistory: null,
    today: "2026-12-21",
    scrapedAt: "2026-12-21T01:00:00Z",
  });
  assert.equal(r.baseline, true);
  assert.equal(r.day.changes.length, 0);
  assert.equal(r.catalog.products.length, 2);
  assert.equal(r.catalog.products[0].added, "2026-12-21");
});

test("加價/減價/新貨事件同 pct", () => {
  const prev = {
    products: [P(1, "111", "A", 10), P(2, "222", "B", 20)],
  };
  const scraped = [P(1, "111", "A", 12), P(2, "222", "B", 18), P(3, "333", "C", 5)];
  const r = diffAndMerge({
    scraped,
    prevCatalog: prev,
    prevHistory: { days: [] },
    today: "2026-12-22",
    scrapedAt: "2026-12-22T01:00:00Z",
  });
  assert.equal(r.day.changes.length, 3);
  const up = r.day.changes.find((c) => c.type === "up");
  const down = r.day.changes.find((c) => c.type === "down");
  const nw = r.day.changes.find((c) => c.type === "new");
  assert.equal(up.old, 10);
  assert.equal(up.price, 12);
  assert.equal(up.pct, 20);
  assert.equal(down.old, 20);
  assert.equal(down.price, 18);
  assert.equal(down.pct, -10);
  assert.equal(nw.price, 5);
  assert.equal(nw.old, undefined);
});

test("舊貨今次冇出現:保留,missingToday 計數", () => {
  const prev = {
    products: [P(1, "111", "A", 10), P(2, "222", "B", 20, { lastSeen: "2026-12-22" })],
  };
  const r = diffAndMerge({
    scraped: [P(1, "111", "A", 10)],
    prevCatalog: prev,
    prevHistory: { days: [] },
    today: "2026-12-23",
    scrapedAt: "2026-12-23T01:00:00Z",
  });
  assert.equal(r.missingToday, 1);
  assert.equal(r.catalog.products.length, 2);
  const kept = r.catalog.products.find((p) => p.id === 2);
  assert.equal(kept.lastSeen, "2026-12-22"); // 用返之前嘅 lastSeen
});

test("同日重複運行:覆寫嗰日記錄,唔加多一欄", () => {
  const h1 = upsertDay({ days: [{ date: "2026-12-21", changes: [{ id: 1, type: "up", price: 9 }] }] }, {
    date: "2026-12-21",
    changes: [],
  });
  assert.equal(h1.days.length, 1);
  assert.equal(h1.days[0].changes.length, 0);
  // 日期排序
  const h2 = upsertDay(h1, { date: "2026-12-20", changes: [] });
  assert.deepEqual(h2.days.map((d) => d.date), ["2026-12-20", "2026-12-21"]);
});

test("guardPlausible:0 件停;少一半停", () => {
  assert.equal(guardPlausible([], null).ok, false);
  assert.equal(guardPlausible([P(1, "1", "A", 1)], { products: [P(1, "1", "A", 1)] }).ok, true);
  const g = guardPlausible([P(1, "1", "A", 1)], { products: [P(1, "1", "A", 1), P(2, "2", "B", 2), P(3, "3", "C", 3)] });
  assert.equal(g.ok, false);
  assert.equal(g.reason, "TOO_FEW");
});

test("價錢冇變但有原價變化:唔產生事件,目錄照更新", () => {
  const prev = { products: [P(1, "111", "A", 75)] };
  const r = diffAndMerge({
    scraped: [P(1, "111", "A", 75, { originalPrice: 90 })],
    prevCatalog: prev,
    prevHistory: { days: [] },
    today: "2026-12-24",
    scrapedAt: "2026-12-24T01:00:00Z",
  });
  assert.equal(r.day.changes.length, 0);
  assert.equal(r.catalog.products[0].originalPrice, 90);
});
