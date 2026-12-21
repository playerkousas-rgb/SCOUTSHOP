import fs from "node:fs";
import path from "node:path";
import TrackerApp from "@/components/TrackerApp";
import type { CatalogData, HistoryData } from "@/lib/types";

function readJson(rel: string): unknown | null {
  try {
    const p = path.join(process.cwd(), "public", rel);
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

export default function Home() {
  // 優先讀真實資料(scraper 產生);未有一次抓取之前就讀 example 示範資料
  const catalog =
    (readJson("data/catalog.json") as CatalogData | null) ??
    (readJson("data/catalog.example.json") as CatalogData | null) ?? {
      products: [],
    };
  const history =
    (readJson("data/history.json") as HistoryData | null) ??
    (readJson("data/history.example.json") as HistoryData | null) ?? {
      days: [],
    };
  const isExample = readJson("data/catalog.json") == null;

  return <TrackerApp catalog={catalog} history={history} isExample={isExample} />;
}
