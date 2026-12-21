@echo off
chcp 65001 >nul
title 童軍價錢追蹤 - 全量更新(補齊收合貨)
cd /d "%~dp0.."

echo ==================================================
echo  童軍價錢追蹤 — 全量更新
echo  (每日更新 + even ID 2-2700 詳情頁掃描,約 10-25 分鐘)
echo  用途:補齊「載入更多」收合嘅貨品,目標 144 件
echo  幾時行:第一次行一次;之後每週一次或覺得貨品有加減時
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [X] 搵唔到 Node.js — 請先去 https://nodejs.org 安裝 LTS 版,裝完再雙撳呢個檔。
  pause
  exit /b 1
)

set SCRAPE_FULL=1
node scraper\scrape.mjs
if errorlevel 1 (
  echo.
  echo [X] 抓取失敗 — 資料冇寫入,冇嘢會上載。將上面嘅錯誤訊息影低俾維護者。
  pause
  exit /b 1
)

echo.
git add public\data
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "data: 本機全量更新 %date%"
  git push
  if errorlevel 1 (
    echo [X] 上載失敗 — 可能未登入 GitHub(第一次 push 會彈登入窗,照住登入),登入後再雙撳一次。
    pause
    exit /b 1
  )
  echo.
  echo [OK] 已上載 — Vercel 幾分鐘內自動更新網站。
) else (
  echo [i] 資料冇變化,唔使上載。
)
echo.
pause
