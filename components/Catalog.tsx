"use client";

import { useMemo, useState } from "react";
import { fmtPrice, thumbUrl, type ProductRecord } from "@/lib/types";

type SortKey = "sku" | "name" | "price-asc" | "price-desc" | "lastSeen";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "sku", label: "貨號" },
  { key: "name", label: "名稱" },
  { key: "price-asc", label: "價錢 低→高" },
  { key: "price-desc", label: "價錢 高→低" },
  { key: "lastSeen", label: "最近出現" },
];

export default function Catalog({
  products,
  onOpenProduct,
}: {
  products: ProductRecord[];
  onOpenProduct: (id: number) => void;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("sku");

  const lastSeenMax = useMemo(() => {
    let max = "";
    for (const p of products) if ((p.lastSeen ?? "") > max) max = p.lastSeen ?? "";
    return max;
  }, [products]);

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    let list = products;
    if (kw) {
      list = list.filter(
        (p) =>
          p.name?.toLowerCase().includes(kw) ||
          p.sku?.toLowerCase().includes(kw) ||
          p.label?.toLowerCase().includes(kw) ||
          p.categories?.some((c) => c.toLowerCase().includes(kw)) ||
          String(p.id).includes(kw),
      );
    }
    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sort) {
        case "name":
          return (a.name ?? "").localeCompare(b.name ?? "", "zh-Hant");
        case "price-asc":
          return (a.price ?? Infinity) - (b.price ?? Infinity);
        case "price-desc":
          return (b.price ?? -Infinity) - (a.price ?? -Infinity);
        case "lastSeen":
          return (b.lastSeen ?? "").localeCompare(a.lastSeen ?? "");
        default:
          return String(a.sku ?? "").localeCompare(String(b.sku ?? ""), undefined, {
            numeric: true,
          });
      }
    });
    return sorted;
  }, [products, q, sort]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜尋名稱 / 貨號 / 分類"
          className="w-full flex-1 rounded border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-500 sm:w-auto sm:min-w-[220px]"
        />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          className="rounded border border-slate-300 bg-white px-2 py-2 text-sm outline-none focus:border-slate-500"
        >
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              排序:{s.label}
            </option>
          ))}
        </select>
        <span className="text-sm text-slate-400">{filtered.length} 件</span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 font-semibold">貨號</th>
              <th className="px-3 py-2 font-semibold">物品名稱</th>
              <th className="hidden px-3 py-2 font-semibold sm:table-cell">分類/規格</th>
              <th className="px-3 py-2 text-right font-semibold">現價</th>
              <th className="hidden px-3 py-2 text-right font-semibold md:table-cell">
                最近出現
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((p) => {
              const img = thumbUrl(p.sku);
              const discounted =
                p.originalPrice != null && p.price != null && p.price < p.originalPrice;
              const stale = !!p.lastSeen && !!lastSeenMax && p.lastSeen < lastSeenMax;
              return (
                <tr
                  key={p.id}
                  onClick={() => onOpenProduct(p.id)}
                  className="cursor-pointer hover:bg-slate-50"
                >
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">
                    {p.sku ?? p.id}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      {img && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={img}
                          alt=""
                          className="hidden h-8 w-8 shrink-0 rounded border border-slate-200 object-contain sm:block"
                          loading="lazy"
                        />
                      )}
                      <span className="text-slate-800">{p.name}</span>
                      {discounted && (
                        <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          減價中
                        </span>
                      )}
                      {stale && (
                        <span
                          className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400"
                          title="最近一次抓取冇見到呢件貨(可能下架咗)"
                        >
                          今日冇見到
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="hidden max-w-[180px] truncate px-3 py-2 text-xs text-slate-400 sm:table-cell">
                    {[...(p.categories ?? []), p.label].filter(Boolean).join(" · ")}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <span className="font-semibold text-slate-900">{fmtPrice(p.price)}</span>
                    {discounted && (
                      <span className="ml-1.5 text-xs text-slate-400 line-through">
                        {fmtPrice(p.originalPrice)}
                      </span>
                    )}
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-2 text-right text-xs text-slate-400 md:table-cell">
                    {p.lastSeen ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-slate-400">
            {products.length === 0 ? "未有任何貨品記錄。" : "搵唔到符合嘅貨品。"}
          </p>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-400">
        撳任何一行,睇嗰件貨邊日改過價同具體變化。
      </p>
    </div>
  );
}
