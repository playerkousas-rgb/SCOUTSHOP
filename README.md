# 童軍價錢追蹤 v1.4 · © SCOUT SYSTEM

監察香港童軍物品供應社每一件貨嘅價錢變化:逐件貨、逐日記錄,邊件加價一目了然。
資料來源:https://store.scout.org.hk/

## 用

打開網頁就有三個分頁:

- **每日變化** — 一日一卡:「冇變化」都記低;有變化就列 加價(紅)/減價(綠)/新貨,舊價→新價同變幅%。可篩選。
- **全部貨品** — 全部追蹤緊嘅貨,搜尋/排序。**撳任何一行**就見到嗰件貨邊日改過價、每次具體變化(日期、舊價→新價、變幅%)。
- **原點至今** — 以第一次抓取日做原點:**撳日期軸上任何一日**(所有有記錄嘅日子都揀得,日期選擇器仲可以跳去任何一日),即時見到原點→嗰日嘅累計分別:加價/減價/新貨統計 + 每件貨 原點價→嗰日價、總變幅%、改價次數,按變幅排;可埋冇變化貨品。

**立即更新掣**(header 右上)— 開 GitHub Actions 頁撳 Run workflow 即觸發一次抓取(公眾撳得,零 token 零風險)。
**下載**(footer)— 改價記錄 CSV(Excel 開得)、目錄 JSON、每日記錄 JSON。

手機直向(390px)已對齊:表格收埋次要欄、詳情變底層 sheet。

## 架構(無 server、無 database、零依賴抓取)

```
GitHub Actions(每日香港 09:00;或網頁「立即更新」手動觸發)
→ 純 HTTP 抓 store.scout.org.hk(零依賴 Node fetch,唔用瀏覽器)
   1. 分類掃描(12 類第 1 頁,件數基準已核實)
   2. 已知貨品逐一查詳情頁(收合貨都查到最新價)
   3. 全量 ID 掃描(手動 full=1:even ID 2–2700,補齊「載入更多」收合嘅貨)
→ 比對累積目錄 → 寫 public/data/catalog.json + history.json → git commit
→ Vercel 自動重新 build 靜態網頁
```

2026-12-21 實測:Cloudflare 只挑戰 headless 瀏覽器指紋;純文字抓取(分類頁+詳情頁)由雲端一路暢通。
用戶核實全站分類:童軍制服17、制服配件7、基本徽章40、制服標誌32、帽章14、職級肩章6、
童軍繩2、童軍特色紀念品1、香港童軍115周年9、戶外活動服裝10、背囊2、戶外用品4 = **144 件**。
抓取器掃完會同呢個數對照,對唔上會喺 log 警告。

詳細結構睇 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 設定(一次過)

1. **合併入 `main`** — Actions 排程只在預設分支行。
2. **GitHub repo → Settings → Actions → General → Workflow permissions → Read and write permissions** → Save。
3. **首次全量抓取**:Actions → daily-scrape → Run workflow → **剔 full**(全量 ID 掃描)同 **baseline**(唔產生改價事件)→ Run。
   行完 catalog.json 應有 144 件;log 會同核實件數對照。
4. **Vercel → Add New → Project → Import 呢個 repo**,Framework 自動偵測 Next.js,零設定 Deploy。
   之後每個資料 commit 自動重新部署。
   (排程每日 09:00 自動行:只做分類掃描+已知貨詳情檢查,約 2–4 分鐘。)

## 護歷史規則

- 以網站產品 id 做唯一識別;貨號(前導零保留)另外記錄。
- 抄到 0 件 → 即停不寫入(exit 1);件數少過上次一半 → 即停(exit 2)。
- 舊貨今次冇出現 → 保留記錄唔刪;同一日重行 → 覆寫嗰日。
- 第一次運行(冇 catalog.json)→ 做基準,唔會將全部貨寫入改價記錄。

## 出問題時

Actions → 睇邊步紅 → log 尾有原因:
- **Cloudflare 挑戰頁**(exit 1)— runner IP 被擋;後備:本機 `node scrape.mjs` 再 `git push`(香港 IP)。
- **分類掃描 < 40 件**(exit 1)— 頁面結構可能變咗,對照 `scraper/test/extract-http.test.mjs` 嘅 fixture 改選擇器。
- **詳情頁失敗 > 20%**(exit 1)— 被限流;調大 `SCRAPE_DELAY_MS` 或調細 `SCRAPE_CONCURRENCY` 再試。
- **件數 ≠ 144 警告** — 網站加減咗貨;記錄照寫,請人手核實分類頁。

## 本地開發

```bash
npm install && npm run dev          # APP,http://localhost:3000
cd scraper && npm test              # 抽取/比對邏輯單測(唔使上網)
cd scraper && SCRAPE_FULL=1 node scrape.mjs   # 本機全量抓取(香港 IP)
# 抓完想上載:git add public/data && git commit && git push
```

## 已做 / 未做(老實列)

**已做**:每日變化時間線、全部貨品表、單件貨改價詳情、原點至今(日期軸撳日+日期選擇器,即時計原點→嗰日累計)、
**純 HTTP 抓取器 v2**(零依賴;分類掃描+已知貨詳情檢查+全量 ID 掃描;CF 偵測;核數對照 144)、
86 件真實基準(2026-12-21,SSR 可達範圍)、**立即更新掣(公眾)**、**CSV/JSON 下載**、
示範資料(未有真資料時)、護歷史規則、scraper 單測 15 項全過、Next build 全綠、
W1 版權三處(meta/頁尾/檔頭註解)、雙版號(package.json 1.4.0 ↔ 頁尾 v1.4)、D1 `ARCHITECTURE.md`。

**未做 / 待驗證(老實列)**:
- **首次全量(144 件)** — 等第一次 Actions `full=1` 運行;現時 catalog 86 件係部分基準。
- **GitHub runner 純文字抓取過唔過 CF** — Arena 側實測暢通,但 runner IP 未實測;第一次 run 就知。
- G11 圖標(favicon/9 個 PNG)未出 — 未阻塞使用,待做。
- L1 雙語介面 — `EXCEPTION: L1 — 用戶指定只做繁中、以最簡為先;字串量少,補做成本低,有需要再加英文版+切換掣`。
- W2 隱形水印 — 本 APP 無生成圖片,不適用(N/A)。
- 制服籃指數、每件貨價錢走勢圖 — START 列為「之後先考慮」,未做。
- 舊站 hkscoutshop.org.hk 第二來源 — 站方維護中(對雲端 500);用戶本機可達,修好後接入 `SCRAPE_LEGACY`。

## 資料格式

`catalog.json`:每件貨 `{id, sku, name, label, categories, price, originalPrice, image, url, added, lastSeen}` + `stats`。
`history.json`:`days[]` 每日 `{date, scrapedAt, totalScraped, apiTotal, changes[]}`;
change = `{id, sku, name, type: up|down|new, old, price, pct, originalPrice?}`,
`old` = 最近一次有記錄嘅價錢(唔一定係上一日)。
