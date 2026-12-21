# 童軍價錢追蹤 v1.5 · © SCOUT SYSTEM

監察香港童軍物品供應社每一件貨嘅價錢變化:逐件貨、逐日記錄,邊件加價一目了然。
資料來源:https://store.scout.org.hk/

## 用

打開網頁就有三個分頁:

- **每日變化** — 一日一卡:「冇變化」都記低;有變化就列 加價(紅)/減價(綠)/新貨,舊價→新價同變幅%。可篩選。
- **全部貨品** — 全部追蹤緊嘅貨,搜尋/排序。**撳任何一行**就見到嗰件貨邊日改過價、每次具體變化(日期、舊價→新價、變幅%)。
- **原點至今** — 以第一次抓取日做原點:**撳日期軸上任何一日**(所有有記錄嘅日子都揀得,日期選擇器仲可以跳去任何一日),即時見到原點→嗰日嘅累計分別:加價/減價/新貨統計 + 每件貨 原點價→嗰日價、總變幅%、改價次數,按變幅排;可埋冇變化貨品。

**下載**(footer)— 基準線資料只讀下載:改價記錄 CSV(Excel 開得)、目錄 JSON、每日記錄 JSON,用嚟自己做比對。**公眾冇任何寫入途徑 — 基準線只有站長部機寫得入。**

手機直向(390px)已對齊:表格收埋次要欄、詳情變底層 sheet。

## 架構(站長本機制;無 server、無 database、零依賴抓取)

```
站長部機(香港 IP;雙撳 .bat 或工作排程每日 09:00)
→ 純 HTTP 抓 store.scout.org.hk(零依賴 Node fetch,唔用瀏覽器)
   1. 分類掃描(12 類第 1 頁,件數基準已核實)
   2. 已知貨品逐一查詳情頁(收合貨都查到最新價)
   3. 全量 ID 掃描(更新-全量.bat:even ID 2–2700,補齊「載入更多」收合嘅貨,目標 144)
→ 比對累積目錄 → 寫 public/data/catalog.json + history.json → git commit + push
→ Vercel 自動重新 build 靜態網頁
```

**權限模型**:公眾 = 唯讀(睇網頁 + 下載資料);站長部機 = 唯一寫入者(commit+push)。
GitHub Actions 已判死(2026-12-21:Cloudflare 挑戰 runner IP,首個請求即擋)— 工作流留喺 repo 做
後備參考,失敗會零寫入,唔會爛資料。

2026-12-21 實測:Cloudflare 只挑戰瀏覽器指紋/數據中心 IP;香港住宅 IP 純文字抓取暢通。
用戶核實全站分類:童軍制服17、制服配件7、基本徽章40、制服標誌32、帽章14、職級肩章6、
童軍繩2、童軍特色紀念品1、香港童軍115周年9、戶外活動服裝10、背囊2、戶外用品4 = **144 件**。
抓取器掃完會同呢個數對照,對唔上會喺 log 警告。目前基準 86 件(部分);行一次「更新-全量.bat」補齊 144。

詳細結構睇 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 設定(站長一次過)

1. **部機裝 Node.js LTS**(nodejs.org,裝嗰陣剔 Add to PATH)同 **Git**。
2. **第一次 clone + 全量**:
   ```cmd
   git clone https://github.com/playerkousas-rgb/SCOUTSHOP.git
   cd SCOUTSHOP
   ```
   然後雙撳 **`scraper\更新-全量.bat`** — 補齊收合貨(目標 144 件),行完自動 commit+push。
   第一次 push 會彈 GitHub 登入窗,照住登入就得。
3. **Vercel → Add New → Project → Import 呢個 repo**,零設定 Deploy;之後每個資料 push 自動重新部署。
4. **(可選)每日自動**:以系統管理員開 CMD,行:
   ```cmd
   schtasks /Create /SC DAILY /ST 09:00 /TN "ScoutShopUpdate" /TR "C:\Users\User\SCOUTSHOP\scraper\更新-每日.bat"
   ```
   每日 09:00 自動雙撳「更新-每日.bat」(部機要開住;開機後自動補記錄,改價一樣捉得到)。

**日常操作得兩個掣**:
- **`scraper\更新-每日.bat`** — 每日/經常行(2–4 分鐘):分類掃描 + 已知貨逐一查最新價。
- **`scraper\更新-全量.bat`** — 首次 + 每週一次(10–25 分鐘):多掃 even ID 2–2700,補齊收合貨,自動核數 144。

兩個掣都係:抓完 → 有變化先 commit+push → Vercel 幾分鐘後自動更新;冇變化就唔會上載。

## 護歷史規則

- 以網站產品 id 做唯一識別;貨號(前導零保留)另外記錄。
- 抄到 0 件 → 即停不寫入(exit 1);件數少過上次一半 → 即停(exit 2)。
- 舊貨今次冇出現 → 保留記錄唔刪;同一日重行 → 覆寫嗰日。
- 第一次運行(冇 catalog.json)→ 做基準,唔會將全部貨寫入改價記錄。

## 出問題時

雙撳 .bat 之後視窗會留低,睇最後幾行:
- **Cloudflare 挑戰頁**(exit 1)— 今晚個 IP 被標記;等幾個鐘頭再行(住宅 IP 好少持續被封)。
- **分類掃描 < 40 件**(exit 1)— 網站結構可能變咗;影低視窗內容,對照 `scraper/test/extract-http.test.mjs` 改選擇器。
- **詳情頁失敗 > 20%**(exit 1)— 被限流;隔一陣再行,或者調大 `SCRAPE_DELAY_MS`。
- **件數 ≠ 144 警告** — 網站加減咗貨;記錄照寫,對返分類頁人手核實。
- **上載失敗** — 第一次 push 要登入 GitHub(彈窗照登);之後唔使再登。

## 本地開發

```bash
npm install && npm run dev          # APP,http://localhost:3000
cd scraper && npm test              # 抽取/比對邏輯單測(唔使上網)
scraper\更新-每日.bat               # Windows:每日更新(雙撳都得)
scraper\更新-全量.bat               # Windows:全量更新(雙撳都得)
```

## 已做 / 未做(老實列)

**已做**:每日變化時間線、全部貨品表、單件貨改價詳情、原點至今(日期軸撳日+日期選擇器,即時計原點→嗰日累計)、
**純 HTTP 抓取器 v2**(零依賴;分類掃描+已知貨詳情檢查+全量 ID 掃描;CF 偵測;核數對照 144)、
86 件真實基準(2026-12-21,部分)、**站長本機制更新(.bat 雙撳 + schtasks 教學;公眾唯讀)**、
**基準線資料下載(CSV/JSON,公眾對比用)**、護歷史規則、scraper 單測 15 項全過、Next build 全綠、
W1 版權三處(meta/頁尾/檔頭註解)、雙版號(package.json 1.5.0 ↔ 頁尾 v1.5)、D1 `ARCHITECTURE.md`。

**未做 / 待驗證(老實列)**:
- **首次全量(144 件)** — 站長部機行一次「更新-全量.bat」;現時 catalog 86 件係部分基準。
- G11 圖標(favicon/9 個 PNG)未出 — 未阻塞使用,待做。
- L1 雙語介面 — `EXCEPTION: L1 — 用戶指定只做繁中、以最簡為先;字串量少,補做成本低,有需要再加英文版+切換掣`。
- W2 隱形水印 — 本 APP 無生成圖片,不適用(N/A)。
- 制服籃指數、每件貨價錢走勢圖 — START 列為「之後先考慮」,未做。
- 舊站 hkscoutshop.org.hk 第二來源 — 站方維護中;站長本機可達,修好後接入 `SCRAPE_LEGACY`。
- 公眾更新觸發 — 已移除(Actions 被 CF 封;公眾只讀+下載)。

## 資料格式

`catalog.json`:每件貨 `{id, sku, name, label, categories, price, originalPrice, image, url, added, lastSeen}` + `stats`。
`history.json`:`days[]` 每日 `{date, scrapedAt, totalScraped, apiTotal, changes[]}`;
change = `{id, sku, name, type: up|down|new, old, price, pct, originalPrice?}`,
`old` = 最近一次有記錄嘅價錢(唔一定係上一日)。
