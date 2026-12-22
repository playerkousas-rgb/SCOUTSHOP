# 童軍價錢追蹤 v1.7 · © SCOUT SYSTEM

監察香港童軍物品供應社每一件貨嘅價錢變化:逐件貨、逐日記錄,邊件加價一目了然。
資料來源:https://store.scout.org.hk/

## 用

打開網頁就有三個分頁:

- **每日變化** — 一日一卡:「冇變化」都記低;有變化就列 加價(紅)/減價(綠)/新貨,舊價→新價同變幅%。可篩選。
- **全部貨品** — 全部追蹤緊嘅貨,搜尋/排序。**撳任何一行**就見到嗰件貨邊日改過價、每次具體變化(日期、舊價→新價、變幅%)。
- **原點至今** — 以第一次抓取日做原點:**撳日期軸上任何一日**(所有有記錄嘅日子都揀得,日期選擇器仲可以跳去任何一日),即時見到原點→嗰日嘅累計分別:加價/減價/新貨統計 + 每件貨 原點價→嗰日價、總變幅%、改價次數,按變幅排;可埋冇變化貨品。

**今日價格**(header 掣)— 一撳見到今日快照(幾多件、基準線更新時間、今日改價摘要、減價中幾多件),
仲可以下載**今日全站價格表 CSV**(全部貨品 貨號/名/分類/價,Excel 開得)。
**下載**(footer)— 基準線資料只讀下載:改價記錄 CSV、目錄 JSON、每日記錄 JSON。**公眾冇任何寫入途徑 — 基準線只有站長部機寫得入。**

手機直向(390px)已對齊:表格收埋次要欄、詳情變底層 sheet。

## 架構(站長本機制 + CDP 真 Chrome;無 server、無 database)

```
站長部機 Windows(雙撳 .bat,或 schtasks 每日 09:00 自動)
→ 自動帶起 Chrome(專用 profile C:\cfchrome + debug port 9222),直接開商店頁(正常導航)
→ scraper 用 minimal CDP(Runtime.evaluate = DevTools console 同款,零自動化訊號)
   借 Chrome 個 console fetch 抓 store.scout.org.hk,自動帶 CF clearance cookie
   1. 分類掃描(12 類第 1 頁;件數基準已核實)
   2. 已知貨品逐一查詳情頁(收合貨都查到最新價)
   3. 更新-全量.bat 額外:even ID 2–2700 掃描,補齊收合貨,自動核數 144
→ 比對累積目錄 → 寫 public/data/catalog.json + history.json → git commit + push
→ Vercel 自動重新 build 靜態網頁
```

**權限模型**:公眾 = 唯讀(睇網頁 + 下載資料);站長部機 = 唯一寫入者。
GitHub Actions 已判死(2026-12-21 兩次實測:headless 瀏覽器 + 純 Node fetch 都被 Cloudflare 挑戰,
runner IP 首個請求即擋)— 排程已移除,工作流留做後備,失敗零寫入。

用戶核實全站分類:童軍制服17、制服配件7、基本徽章40、制服標誌32、帽章14、職級肩章6、
童軍繩2、童軍特色紀念品1、香港童軍115周年9、戶外活動服裝10、背囊2、戶外用品4 = **144 件**。
抓取器掃完自動核數;件數變化(新貨 145 / 落架 143)會自動處理:新貨記事件、落架保留記錄 + 警告。
目前基準 86 件(部分);行一次「更新-全量.bat」補齊 144(catalog <120 件時自動做基準,唔會污染記錄)。

詳細結構睇 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 設定(站長一次過,5 分鐘)

1. **部機裝 Node.js LTS**(nodejs.org,剔 Add to PATH)同 **Git**(已裝就跳過)。
2. **更新到最新 + 裝依賴**(CMD,喺 `C:\Users\User\SCOUTSHOP`):
   ```cmd
   git checkout -- scraper/scrape.mjs
   git pull
   ```
3. **首次全量補齊**:雙撳 **`scraper\更新-全量.bat`** — 會自動開一個 Chrome(專用 profile C:\cfchrome,
   直接開商店頁),抓完自動 commit+push。**如果彈出 Cloudflare「驗證您是人類」,喺 Chrome 撳一下佢** —
   過咗之後 clearance 留喺 profile,以後幾乎唔會再問。catalog <120 件時自動做基準,唔會產生假「新貨」記錄。
4. **Vercel 已駁就不用理** — 每次 push 自動重新部署。
5. **(可選,每日全自動)**:以系統管理員開 CMD:
   ```cmd
   schtasks /Create /SC DAILY /ST 09:00 /TN "ScoutShopUpdate" /TR "C:\Users\User\SCOUTSHOP\scraper\更新-每日.bat"
   ```
   之後每日 09:00 自動行(部機開住先得);同 circulars 圖書館一樣,唔使你再理。

**日常兩個掣**:
- **`scraper\更新-每日.bat`** — 3–6 分鐘:分類掃描 + 全部已知貨逐一查最新價。
- **`scraper\更新-全量.bat`** — 10–25 分鐘:額外掃 even ID 2–2700,補齊/核數 144。首次 + 每週一次。

兩個掣都係:抓完 → 有變化先 commit+push → Vercel 幾分鐘後自動更新;冇變化就唔會上載。
Chrome 開住唔使理佢;排程唔使 Chrome 事先開好,bat 會自己帶起。
**注意**:行 .bat 嗰陣唔好開住你日常嗰個 Chrome — debug port 要冇任何 Chrome 行緊先開得到(行完再開返)。

## 護歷史規則

- 以網站產品 id 做唯一識別;貨號(前導零保留)另外記錄。
- 抄到 0 件 → 即停不寫入(exit 1);件數少過上次一半 → 即停(exit 2)。
- 舊貨今次冇出現 → 保留記錄唔刪;同一日重行 → 覆寫嗰日。
- 第一次運行(冇 catalog.json)→ 做基準,唔會將全部貨寫入改價記錄。

## 出問題時

雙撳 .bat 之後視窗會留低,睇最後幾行:
- **Cloudflare 挑戰頁 → 等 90 秒** — 腳本會暫停等你喺彈出嘅 Chrome 撳「驗證您是人類」,撳完自動繼續;
  過一次之後 clearance 留喺 C:\cfchrome profile,以後幾乎唔會再問。
- **Chrome debug port 開唔着** — 通常係仲有 Chrome 程序行緊(port 要冇 Chrome 行緊先開得到):
  工作管理員結束晒所有 chrome.exe 再雙撳;手動測試(Win+R):
  `chrome --user-data-dir=C:\cfchrome --remote-debugging-port=9222 "https://store.scout.org.hk/products"`
- **分類掃描 < 40 件 / 詳情失敗 > 20%**(exit 1)— 網站結構變咗或者被限流;影低視窗內容再對照
  `scraper/test/extract-http.test.mjs` 改選擇器。
- **件數 ≠ 144 警告** — 網站加咗貨(145)或者落架(143):系統自動處理(新貨記事件/落架保留記錄),人手對返分類頁核實就得。
- **上載失敗** — 第一次 push 要登入 GitHub(彈窗照登);之後唔使再登。

## 本地開發

```bash
npm install && npm run dev          # APP,http://localhost:3000
cd scraper && npm install && npm test   # 抽取/比對邏輯單測(唔使上網)
scraper\更新-每日.bat               # Windows:每日更新(雙撳;自動開 Chrome)
scraper\更新-全量.bat               # Windows:全量更新(雙撳)
```

## 已做 / 未做(老實列)

**已做**:每日變化時間線、全部貨品表、單件貨改價詳情、原點至今(日期軸撳日+日期選擇器)、
**minimal CDP 抓取器 v3(導航由 Chrome 正常做;scraper 淨係 Runtime.evaluate 借 console fetch,零自動化訊號;
分類+已知貨+全量 ID 掃描;挑戰頁自動等 90 秒俾你撳;核數對照 144)**、
86 件真實基準(2026-12-21,部分;全量目標 144)、**站長本機制(.bat 雙撳自動開 Chrome + schtasks;公眾唯讀)**、
**今日價格掣(快照 + 今日全站價格表 CSV)**、**基準線資料下載(CSV/JSON)**、
護歷史規則(145 新貨記事件/143 落架保留)、scraper 單測 15 項全過、Next build 全綠、
W1 版權三處(meta/頁尾/檔頭註解)、雙版號(package.json 1.7.0 ↔ 頁尾 v1.7)、D1 `ARCHITECTURE.md`。

**未做 / 待驗證(老實列)**:
- **首次全量(144 件)** — 等站長部機行一次「更新-全量.bat」;第一次跑可能要細調。
- **minimal CDP 過 CF** — v1.6 用 Playwright attach+navigate 實測被挑戰(接管頁面注入自動化訊號);
  v1.7 改 evaluate-only 待真機驗證;失敗會零寫入。
- G11 圖標(favicon/9 個 PNG)未出 — 待做。
- L1 雙語介面 — `EXCEPTION: L1 — 用戶指定只做繁中、以最簡為先;字串量少,補做成本低,有需要再加英文版+切換掣`。
- W2 隱形水印 — 本 APP 無生成圖片,不適用(N/A)。
- 制服籃指數、每件貨價錢走勢圖 — START 列為「之後先考慮」,未做。
- 舊站 hkscoutshop.org.hk 第二來源 — 站方維護中;站長本機可達,修好後接入。

## 資料格式

`catalog.json`:每件貨 `{id, sku, name, label, categories, price, originalPrice, image, url, added, lastSeen}` + `stats`。
`history.json`:`days[]` 每日 `{date, scrapedAt, totalScraped, apiTotal, changes[]}`;
change = `{id, sku, name, type: up|down|new, old, price, pct, originalPrice?}`,
`old` = 最近一次有記錄嘅價錢(唔一定係上一日)。
