// diff.mjs — 純比對/合併邏輯:新抓取結果 vs 累積目錄 → 改價事件 + 新目錄 + 每日記錄
// 規則(跟 START):
// - 以產品 id 做唯一識別(網站 /products/<id>);貨號另外記錄
// - 舊價 = 最近一次有記錄嘅價錢(唔一定係上一欄)
// - 舊貨今次冇出現:保留,唔刪,只更新統計
// - 第一次運行 = 基準:唔會將全部貨寫入改價記錄
// - 同一日重複運行:覆寫嗰日嘅記錄

export function hkToday(now = Date.now()) {
  // 香港日期(UTC+8)
  return new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function roundPct(newPrice, oldPrice) {
  if (!oldPrice) return null;
  return Math.round((newPrice / oldPrice - 1) * 10000) / 100;
}

export function upsertDay(history, day) {
  const days = ((history && history.days) || []).filter(
    (d) => d.date !== day.date,
  );
  days.push(day);
  days.sort((a, b) => (a.date < b.date ? -1 : 1));
  return { days };
}

/** 保護歷史記錄:0 件一定停;同上次比少咗一半都停 */
export function guardPlausible(scraped, prevCatalog) {
  if (!scraped || scraped.length === 0) {
    return { ok: false, reason: "SCRAPED_ZERO" };
  }
  const prevCount =
    prevCatalog && Array.isArray(prevCatalog.products)
      ? prevCatalog.products.length
      : 0;
  if (prevCount > 0 && scraped.length < prevCount * 0.5) {
    return { ok: false, reason: "TOO_FEW", prevCount, nowCount: scraped.length };
  }
  return { ok: true, prevCount };
}

export function diffAndMerge({
  scraped,
  prevCatalog,
  prevHistory,
  today,
  scrapedAt,
  apiTotal = null,
  forceBaseline = false,
}) {
  const hasPrev =
    prevCatalog &&
    Array.isArray(prevCatalog.products) &&
    prevCatalog.products.length > 0;
  const baseline = forceBaseline || !hasPrev;
  const prevMap = new Map(
    hasPrev ? prevCatalog.products.map((p) => [p.id, p]) : [],
  );

  const events = [];
  const nextProducts = [];
  const seen = new Set();

  for (const np of scraped) {
    if (seen.has(np.id)) continue;
    seen.add(np.id);
    const url = np.url || `https://store.scout.org.hk/products/${np.id}`;
    const pp = prevMap.get(np.id) || null;

    if (!pp) {
      nextProducts.push({
        ...np,
        url,
        added: today,
        lastSeen: today,
      });
      if (!baseline) {
        const ev = {
          id: np.id,
          sku: np.sku ?? null,
          name: np.name ?? "",
          type: "new",
          price: np.price ?? null,
        };
        if (np.originalPrice != null) ev.originalPrice = np.originalPrice;
        events.push(ev);
      }
      continue;
    }

    const priceChanged =
      pp.price != null && np.price != null && np.price !== pp.price;
    if (priceChanged && !baseline) {
      const ev = {
        id: np.id,
        sku: np.sku ?? pp.sku ?? null,
        name: np.name ?? pp.name ?? "",
        type: np.price > pp.price ? "up" : "down",
        old: pp.price,
        price: np.price,
        pct: roundPct(np.price, pp.price),
      };
      if (np.originalPrice != null) ev.originalPrice = np.originalPrice;
      else if (pp.originalPrice != null) ev.originalPrice = pp.originalPrice;
      events.push(ev);
    }
    nextProducts.push({
      ...pp,
      ...np,
      url,
      added: pp.added || today,
      lastSeen: today,
    });
  }

  // 舊貨今次搵唔到:保留記錄,歷史唔刪
  let missingToday = 0;
  for (const pp of hasPrev ? prevCatalog.products : []) {
    if (!seen.has(pp.id)) {
      nextProducts.push(pp);
      missingToday++;
    }
  }

  nextProducts.sort((a, b) =>
    String(a.sku ?? "").localeCompare(String(b.sku ?? ""), undefined, {
      numeric: true,
    }),
  );

  const day = {
    date: today,
    scrapedAt,
    totalScraped: scraped.length,
    apiTotal,
    changes: events,
  };
  const history = upsertDay(prevHistory || { days: [] }, day);
  const catalog = {
    updatedAt: scrapedAt,
    stats: {
      scraped: scraped.length,
      known: nextProducts.length,
      missingToday,
      apiTotal,
    },
    products: nextProducts,
  };

  return { catalog, history, day, baseline, missingToday };
}
