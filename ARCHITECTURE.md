# ARCHITECTURE.md — 童軍價錢追蹤(D1 設計地圖)

> 版本 v1.4 · © SCOUT SYSTEM · 架構有變先更新呢份。

## 一句定位

靜態網頁 APP,記錄香港童軍物品供應社每一件貨嘅每日價錢變化。

## 系統形態

**無後端、無資料庫、無 server functions。** 兩份 JSON 資料檔存喺 Git repo,
由 GitHub Actions 每日更新,Vercel 每次收到新 commit 就重新 build 靜態網頁。

```
store.scout.org.hk(資料來源)
      │  scraper/(純 HTTP fetch,零依賴,只喺 GitHub Actions 行;本機可補跑)
      │    1. 分類掃描(12 類第 1 頁;件數基準:用戶 2026-12-21 核實 = 144 件)
      │    2. 已知貨品逐一查詳情頁(收合貨都查到最新價)
      │    3. SCRAPE_FULL=1 時:even ID 2–2700 詳情頁掃描,補齊「載入更多」收合嘅貨
      ▼
public/data/catalog.json(累積目錄:每件貨最新價/貨號/第一次見到/最近出現)
public/data/history.json(每日記錄:每個日期嘅改價/新貨事件)
      │  git commit(自動)
      ▼
next build(靜態匯出 out/)→ Vercel
      ▼
瀏覽器:page.tsx build 時讀 JSON → SSR HTML;互動(client)只做篩選/搜尋/詳情/CSV 下載
```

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
| `scraper/scrape.mjs` | 抓取編排(純 fetch):分類掃描→已知貨詳情檢查→(FULL)ID 掃描;CF/失敗率守門;核數對照 144 |
| `scraper/extract-http.mjs` | 純字串抽取:詳情頁(名/貨號/規格/價)、列表卡(合併圖連結+名連結)、CF/無效頁偵測 |
| `scraper/diff.mjs` | 純比對/合併/保護邏輯(單測覆蓋) |

## 資料源與跨系統依賴

- **store.scout.org.hk**:唯一資料來源;抓取頻率每日一次,單線程逐頁,唔會狂打。
- **GitHub Actions**(`.github/workflows/daily-scrape.yml`):排程 `0 1 * * *`(香港 09:00);
  需要 repo 准「Read and write permissions」先可以 commit 資料。workflow_dispatch 有 `baseline`/`full` 兩個掣。
- **Cloudflare 事實(2026-12-21)**:headless 瀏覽器(Playwright)必定被挑戰;純文字抓取暢通。
  所以 scraper 唔用任何瀏覽器;如 runner IP 被擋,後備 = 本機 `node scrape.mjs` + git push。
- **Vercel**:純靜態托管,零 runtime 依賴。「立即更新」掣 = 開 Actions 頁手動 Run(公眾可用,零 token)。

## 護歷史規則(scraper/diff.mjs)

0 件即停不寫入;少過上次一半即停;舊貨唔刪(lastSeen 唔更新);
同一日覆寫;第一次運行做基準(唔產生改價事件)。

## 版本/版權

- 版本:package.json `1.4.0` ↔ 頁尾 `v1.4`(改版兩處一齊改)。
- 版權:meta `copyright` + 可見頁尾 `© SCOUT SYSTEM · COPYRIGHT SCOUT SYSTEM` + 本檔註記(W1)。
