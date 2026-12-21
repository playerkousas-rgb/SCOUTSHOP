# 童軍價錢追蹤(Scout Shop Price Tracker)

監察**香港童軍物品供應社**每一件物品嘅價錢變化 — 逐件貨、逐日記錄,邊件加價一目了然。

網站:https://store.scout.org.hk/

## 架構

```
GitHub Actions(每日 09:00 香港時間)
        │  Playwright 開 store.scout.org.hk
        │  捉晒所有貨品 id/貨號/名稱/價錢
        ▼
比對 public/data/catalog.json(累積目錄)
        │  產生改價事件(加價/減價/新貨)
        ▼
寫入 public/data/catalog.json + history.json → git commit
        │
        ▼
Vercel 自動重新部署 Next.js 靜態 APP
        │
        ▼
使用者打開網頁睇「每日變化」時間線 / 「全部貨品」目錄
```

- **唔需要 server、唔需要 database** — 資料係兩份 JSON,存喺 repo 入面,Git 自動有晒歷史。
- **APP 係純靜態**(`next build` → `out/`),Vercel 免費 plan 直接 deploy。
- 抓取器優先自動發現網站嘅 JSON API 直接重播(快);發現唔到就 fallback 用瀏覽器逐頁行。
- 每次運行都會上傳 `scraper/debug` artifacts(截圖、HTML、捉到嘅 API 樣本),出問題就有得診斷。

## 保護歷史記錄嘅規則

- 以網站產品 id(`/products/<id>`)做唯一識別,貨號另外記錄。
- 抄到 **0 件** → 即刻停,唔寫入任何嘢(exit 1)。
- 抄到嘅件數少過上次**一半** → 即刻停,唔寫入(exit 2)— 防止網站改版整爛記錄。
- 舊貨今次目錄冇出現 → 記錄保留(`lastSeen` 唔會更新),唔會刪。
- 同一日重複運行 → 覆寫嗰日記錄,唔會加多一份。
- 第一次運行(冇 `catalog.json`)→ 做基準,唔會將全部貨寫入改價記錄。

## 目錄結構

```
├── START                        原本嘅構想文件(Excel 本地版;已由呢個 APP 版取代)
├── README.md                    本文件
├── package.json                 Next.js APP(Vercel deploy 呢個)
├── app/                        頁面(layout + 主頁)
├── components/                 TrackerApp(分頁)、Timeline(每日變化)、Catalog(全部貨品)
├── lib/types.ts                資料類型
├── public/data/                ★ 資料(Action 每日 commit 入嚟)
│   ├── catalog.json            累積目錄:每件貨最新價、第一次見到日期、最近出現日期
│   ├── history.json            每日記錄:每個日期嘅改價/新貨事件(冇變化嘅日子都會記)
│   ├── catalog.example.json    示範資料(未有真資料時 APP 用嚟顯示)
│   └── history.example.json
├── scraper/                    抓取器(喺 GitHub Actions 行,同 Vercel 無關)
│   ├── scrape.mjs              主程式(Playwright 編排)
│   ├── extract.mjs             純 DOM 抽取(jsdom,可測試)
│   ├── diff.mjs                純比對/合併邏輯(可測試)
│   └── test/                   node --test 測試
└── .github/workflows/daily-scrape.yml
```

## 設定步驟(一次過)

### 1. 合併去 main

GitHub Actions 嘅排程**只會喺預設分支(main)行**。將呢個分支合併入 main。

### 2. 准 Actions 寫入 repo

GitHub repo → **Settings → Actions → General → Workflow permissions** → 揀
**Read and write permissions** → Save。
(工作流檔案入面已經聲明 `permissions: contents: write`,但 repo 層面都要允許。)

### 3. 第一次抓取(基準)

GitHub repo → **Actions** → **daily-scrape** → **Run workflow** → 直接 Run。
行完會多咗 `public/data/catalog.json` + `history.json`(基準,冇改價記錄)。

之後每日香港時間朝早 9 點自動行一次。GitHub 排程唔保證分秒不差,通常會遲幾分鐘,屬正常。

### 4. Vercel deploy

1. Vercel → **Add New → Project** → Import 呢個 GitHub repo。
2. Framework Preset 會自動偵測 **Next.js**,唔使改任何設定,直接 **Deploy**。
3. 完成之後,每次 `public/data` 有新 commit,Vercel 會自動重新部署,網頁就係最新資料。

### 5. 完成

打開 Vercel 俾你嘅網址:
- **📅 每日變化**:時間線形式,每日一張卡 —「冇變化」定「N 項變化」都會記低;可以篩 加價/減價/新貨。
- **📦 全部貨品**:全部追蹤緊嘅貨,可以搜尋、排序;撳任何一行睇嗰件貨嘅改價歷史。

## 本地開發

```bash
# APP
npm install
npm run dev          # http://localhost:3000

# scraper 測試(純邏輯,唔使上網)
cd scraper && npm install && npm test

# 本地行一次抓取(需要上網 + Chromium)
npx playwright install chromium
SCRAPE_BASE_URL=https://store.scout.org.hk node scrape.mjs
```

環境變數:`SCRAPE_BASE_URL`(測試用假站)、`SCRAPE_MAX_PAGES`、`SCRAPE_PAGE_DELAY_MS`、
`SCRAPE_BASELINE=1`(強制基準)、`SCRAPE_CATEGORIES=0`(跳過分類掃描)。

## 出問題時

1. GitHub repo → Actions → 睇邊一步紅。
2. 落到底攞 **scrape-debug** artifact,入面有 `page1.png`(網站當時嘅樣)、`page1.html`、
   `api-hits.json`(捉到嘅 API)、`failure.json`(失敗原因)。
3. 常見情況:
   - **SCRAPED_ZERO** — 網站改版或者連唔上,睇 `page1.png` 就知網站變成點。
   - **TOO_FEW** — 逐頁模式冇抄齊(網站分頁方式變咗)。可以喺 Actions 手動 Run 多一次;
     如果持續,拎 debug artifacts 嚟改 `scraper/extract.mjs` 嘅選擇器。
   - **網站報嘅總數 > 抄到件數** — history 入面嗰日會顯示⚠,唔會靜靜雞當冇事。

## 資料格式

`catalog.json`:

```json
{
  "updatedAt": "2026-12-21T01:03:42Z",
  "stats": { "scraped": 318, "known": 320, "missingToday": 2, "apiTotal": 318 },
  "products": [
    { "id": 2598, "sku": "82823", "name": "香港童軍115周年金屬紀念徽章",
      "price": 22, "originalPrice": null, "added": "2026-12-21", "lastSeen": "2026-12-21" }
  ]
}
```

`history.json`:

```json
{
  "days": [
    { "date": "2026-12-21", "totalScraped": 318,
      "changes": [
        { "id": 1836, "sku": "22104", "name": "童軍短袖反領活動服 (童裝)",
          "type": "up", "old": 99, "price": 108, "pct": 9.09 },
        { "id": 2598, "sku": "82823", "name": "香港童軍115周年金屬紀念徽章",
          "type": "new", "price": 22 }
      ] }
  ]
}
```

`type`:`up` 加價 / `down` 減價 / `new` 新貨。`old` = 最近一次有記錄嘅價錢(唔一定係上一日)。

## 之後先考慮(未做)

- 直接用網站 API 抓取(抓取器已經會將捉到嘅 API 寫入 debug artifacts,確認端點後可以快好多)
- 制服籃指數(幼童軍/童軍/領袖各一套,基準日 = 100)
- 每件貨嘅價錢走勢圖
