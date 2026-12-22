# ARCHITECTURE.md — 童軍價錢追蹤(D1 設計地圖)

> 版本 v1.6 · © SCOUT SYSTEM · 架構有變先更新呢份。

## 一句定位

靜態網頁 APP,記錄香港童軍物品供應社每一件貨嘅每日價錢變化。

## 系統形態

**無後端、無資料庫、無 server functions。** 兩份 JSON 資料檔存喺 Git repo,
由 GitHub Actions 每日更新,Vercel 每次收到新 commit 就重新 build 靜態網頁。

```
store.scout.org.hk(資料來源)
      │  scraper/(minimal CDP:Runtime.evaluate 借真 Chrome console fetch;雙撳 .bat 或 schtasks 09:00 自動)
      │    導航由 Chrome 正常做(bat 直接開商店 URL)— scraper 唔碰導航,零自動化訊號
      │    挑戰頁出現 → 自動等 90 秒俾站長撳(×3);仍擋 → exit 1 零寫入
      ▼
public/data/catalog.json(累積目錄:每件貨最新價/貨號/第一次見到/最近出現)
public/data/history.json(每日記錄:每個日期嘅改價/新貨事件)
      │  git commit + push(站長部機;公眾冇寫入權)
      ▼
next build(靜態匯出 out/)→ Vercel
      ▼
瀏覽器:page.tsx build 時讀 JSON → SSR HTML;互動(client)做篩選/搜尋/詳情/今日快照/CSV 下載
```

**權限模型**:公眾 = 唯讀(睇 + 今日價格 + 下載基準線資料對比);站長部機 = 唯一寫入者。
GitHub Actions 已判死(headless 瀏覽器 + 純 Node fetch 都被 CF 挑戰;runner IP 首請求即擋)。
Playwright connectOverCDP + goto 實測亦被挑戰(接管頁面注入自動化訊號)— v1.7 改 minimal CDP:
淨係 Runtime.evaluate(= DevTools console 同款)喺已過挑戰嘅頁面 fetch;clearance cookie 留喺 C:\cfchrome profile。

## 入口

單一頁面 `/`,兩個分頁:

| 分頁 | 內容 |
|---|---|
| 每日變化 | 時間線:一日一卡,記「冇變化」或「N 項變化」(加價/減價/新貨),可篩選 |
| 全部貨品 | 目錄表:搜尋、排序;撳行開詳情 |
| 原點至今 | 日期軸揀任何一日(或日期選擇器),即時計 原點→嗰日 累計:統計 + 每件貨 原點價→嗰日價/總變幅%/改價次數;可埋冇變化貨品 |
| 貨品詳情 | modal:該貨現價、追蹤開始日、每一次改價(日期/舊價→新價/變幅%) |

## 元件責任

| 檔 | 責任 |
|---|---|
| `app/page.tsx` | build 時讀 `public/data/*.json`(未有一次抓取就讀 `*.example.json`),交俾 TrackerApp |
| `components/TrackerApp.tsx` | 分頁狀態;由 history 組裝每件貨嘅事件表;統計一行;詳情 modal 開關;頁尾版權 |
| `components/Timeline.tsx` | 每日變化時間線(篩選、冇變化日子開關、展開) |
| `components/Catalog.tsx` | 貨品表(搜尋/排序/減價中/今日冇見到 badge) |
| `components/SinceOrigin.tsx` | 原點至今:日期軸+日期選擇器揀日;全歷史事件重放 `priceAt(date)` 計任何一日嘅價,淨變化表 |
| `components/ProductDetail.tsx` | 單件貨改價記錄 modal(Esc/點背景關閉) |
| `lib/types.ts` | JSON 資料形狀 + 顯示格式化 |
| `scraper/cdp-client.mjs` | 零依賴 minimal CDP client(WebSocket + Runtime.evaluate,唔碰 Page/Emulation domain) |
| `scraper/scrape-cdp.mjs` | 抓取編排(minimal CDP,evaluate-only):分類掃描→已知貨詳情檢查→(FULL)ID 掃描;挑戰頁等 90 秒;核數對照 144 |
| `scraper/extract-http.mjs` | 純字串抽取:詳情頁(名/貨號/規格/價)、列表卡(合併圖連結+名連結)、CF/無效頁偵測 |
| `scraper/diff.mjs` | 純比對/合併/保護邏輯(單測覆蓋) |
| `scraper/更新-每日.bat` / `更新-全量.bat` | 站長雙撳入口:自動開 Chrome(專用 profile + debug port)→ 抓 → 自動 commit+push |

## 資料源與跨系統依賴

- **store.scout.org.hk**:唯一資料來源;抓取頻率每日一次,單線程逐頁,唔會狂打。
- **站長本機(Windows)**:唯一寫入者。`更新-每日.bat`(分類+已知貨,3–6 分鐘)、
  `更新-全量.bat`(+ even ID 2–2700 掃描,10–25 分鐘);schtasks 每日 09:00 自動;bat 自動帶起 Chrome。
- **Cloudflare 事實(2026-12-21)**:headless 瀏覽器被挑戰;GitHub runner IP 首請求即擋;
  站長本機純 Node fetch 亦被挑戰(TLS 指紋);Playwright attach+navigate 被挑戰(自動化訊號)。
  唯一通過 = 真瀏覽器正常導航 + evaluate-only 抓取(minimal CDP)。
- **Vercel**:純靜態托管,零 runtime 依賴;收到資料 push 自動重部署。公眾唯讀。

## 護歷史規則(scraper/diff.mjs)

0 件即停不寫入;少過上次一半即停;舊貨唔刪(lastSeen 唔更新);
同一日覆寫;第一次運行做基準(唔產生改價事件)。

## 版本/版權

- 版本:package.json `1.6.0` ↔ 頁尾 `v1.6`(改版兩處一齊改)。
- 版權:meta `copyright` + 可見頁尾 `© SCOUT SYSTEM · COPYRIGHT SCOUT SYSTEM` + 本檔註記(W1)。
