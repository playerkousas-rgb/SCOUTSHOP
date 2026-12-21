# 童軍價錢追蹤 v1.3 · © SCOUT SYSTEM

監察香港童軍物品供應社每一件貨嘅價錢變化:逐件貨、逐日記錄,邊件加價一目了然。
資料來源:https://store.scout.org.hk/

## 用

打開網頁就有兩個分頁:

- **每日變化** — 一日一卡:「冇變化」都記低;有變化就列 加價(紅)/減價(綠)/新貨,舊價→新價同變幅%。可篩選。
- **全部貨品** — 全部追蹤緊嘅貨,搜尋/排序。**撳任何一行**就見到嗰件貨邊日改過價、每次具體變化(日期、舊價→新價、變幅%)。
- **原點至今** — 以第一次抓取日做原點:**撳日期軸上任何一日**(所有有記錄嘅日子都揀得,日期選擇器仲可以跳去任何一日),即時見到原點→嗰日嘅累計分別:加價/減價/新貨統計 + 每件貨 原點價→嗰日價、總變幅%、改價次數,按變幅排;可埋冇變化貨品。

手機直向(390px)已對齊:表格收埋次要欄、詳情變底層 sheet。

## 架構(無 server、無 database)

```
GitHub Actions(每日香港 09:00)→ Playwright 抓 store.scout.org.hk
→ 比對累積目錄 → 寫 public/data/catalog.json + history.json → git commit
→ Vercel 自動重新 build 靜態網頁
```

詳細結構睇 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 設定(一次過)

1. **合併入 `main`** — Actions 排程只在預設分支行。
2. **GitHub repo → Settings → Actions → General → Workflow permissions → Read and write permissions** → Save。
3. **第一次抓取**:Actions → daily-scrape → Run workflow(可剔 baseline 強制重設基準)。
   行完會多咗 `public/data/catalog.json` + `history.json`;之後每日自動行。
4. **Vercel → Add New → Project → Import 呢個 repo**,Framework 自動偵測 Next.js,零設定 Deploy。
   之後每個資料 commit 自動重新部署。

## 護歷史規則

- 以網站產品 id 做唯一識別;貨號(前導零保留)另外記錄。
- 抄到 0 件 → 即停不寫入(exit 1);件數少過上次一半 → 即停(exit 2)。
- 舊貨今次冇出現 → 保留記錄唔刪;同一日重行 → 覆寫嗰日。
- 第一次運行(冇 catalog.json)→ 做基準,唔會將全部貨寫入改價記錄。

## 出問題時

Actions → 睇邊步紅 → 落底攞 **scrape-debug** artifact(`page1.png` 網站當時樣、`page1.html`、
`api-hits.json` 捉到嘅 API、`failure.json` 失敗原因)。逐頁模式冇抄齊通常係網站分頁方式變咗,
要調 `scraper/extract.mjs` 選擇器。

## 本地開發

```bash
npm install && npm run dev          # APP,http://localhost:3000
cd scraper && npm install && npm test   # 抓取邏輯單測(唔使上網)
cd scraper && npx playwright install chromium && node scrape.mjs   # 實抓一次
```

## 已做 / 未做(老實列)

**已做**:每日變化時間線、全部貨品表、單件貨改價詳情、原點至今(日期軸撳日+日期選擇器,即時計原點→嗰日累計)、
示範資料(未有真資料時)、護歷史規則、scraper 單測 14 項全過、Next build 全綠、
W1 版權三處(meta/頁尾/檔頭註解)、雙版號(package.json 1.2.0 ↔ 頁尾 v1.2)、D1 `ARCHITECTURE.md`。

**未做 / 豁免**:
- G11 圖標(favicon/9 個 PNG)未出 — 未阻塞使用,待做。
- L1 雙語介面 — `EXCEPTION: L1 — 用戶指定只做繁中、以最簡為先;字串量少,補做成本低,有需要再加英文版+切換掣`。
- W2 隱形水印 — 本 APP 無生成圖片,不適用(N/A)。
- 直接用網站 API 抓取 — scraper 已會將捉到嘅 API 寫入 debug artifacts,確認端點後可改為直接重播。
- 制服籃指數、每件貨價錢走勢圖 — START 列為「之後先考慮」,未做。

## 資料格式

`catalog.json`:每件貨 `{id, sku, name, label, categories, price, originalPrice, image, url, added, lastSeen}` + `stats`。
`history.json`:`days[]` 每日 `{date, scrapedAt, totalScraped, apiTotal, changes[]}`;
change = `{id, sku, name, type: up|down|new, old, price, pct, originalPrice?}`,
`old` = 最近一次有記錄嘅價錢(唔一定係上一日)。
