@echo off
chcp 65001 >nul
title 童軍價錢追蹤 - 每日更新
cd /d "%~dp0.."

echo ==================================================
echo  童軍價錢追蹤 — 每日更新
echo  (分類掃描 + 已知貨品逐一查最新價,約 2-4 分鐘)
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [X] 搵唔到 Node.js — 請先去 https://nodejs.org 安裝 LTS 版,裝完再雙撳呢個檔。
  pause
  exit /b 1
)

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
  git commit -m "data: 本機每日更新 %date%"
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
