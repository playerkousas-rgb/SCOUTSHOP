@echo off
chcp 65001 >nul
title 童軍價錢追蹤 - 全量更新(補齊收合貨)
cd /d "%~dp0.."

echo ==================================================
echo  童軍價錢追蹤 — 全量更新(經你嘅 Chrome,過 Cloudflare)
echo  每日更新 + even ID 2-2700 詳情頁掃描,約 10-25 分鐘
echo  用途:補齊「載入更多」收合嘅貨品(目標 144 件)+ 核數
echo  幾時行:第一次行一次;之後每週一次或懷疑有新貨/落架時
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [X] 搵唔到 Node.js — 去 https://nodejs.org 安裝 LTS 版後再雙撳。
  pause & exit /b 1
)

if not exist "scraper\node_modules" (
  echo [i] 第一次行,安裝 scraper 依賴(一次過,約 1 分鐘)…
  pushd scraper && npm install --no-audit --no-fund && popd
)

set "CHROME="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined CHROME (
  echo [X] 搵唔到 Chrome — 請安裝 Google Chrome,或者改改呢個 bat 入面嘅路徑。
  pause & exit /b 1
)

echo [i] 帶起 Chrome(專用 profile C:\cfchrome)…
start "ChromeCF" /min "%CHROME%" --user-data-dir=C:\cfchrome --remote-debugging-port=9222 --no-first-run --no-default-browser-check
timeout /t 6 /nobreak >nul

set SCRAPE_FULL=1
node scraper\scrape-cdp.mjs
if errorlevel 1 (
  echo.
  echo [X] 抓取失敗 — 資料冇寫入,冇嘢會上載。
  echo     如果上面有「Cloudflare 挑戰頁」:喺 Chrome 視窗撳一下「驗證您是人類」,
  echo     之後再雙撳呢個 bat(過咗一次之後通常永久乾淨)。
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
    echo [X] 上載失敗 — 第一次 push 會彈 GitHub 登入窗,照住登入後再雙撳一次。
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
