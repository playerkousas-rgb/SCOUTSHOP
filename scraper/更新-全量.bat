@echo off
chcp 65001 >nul
title 童軍價錢追蹤 - 全量更新
cd /d "%~dp0.."
setlocal enabledelayedexpansion

echo ==================================================
echo  童軍價錢追蹤 — 全量更新(經你嘅 Chrome,過 Cloudflare)
echo  每日更新 + even ID 2-2700 詳情頁掃描,約 10-25 分鐘
echo  用途:補齊「載入更多」收合嘅貨品(目標 144 件)+ 核數
echo  會開一個 Chrome 視窗(專用 profile);見到挑戰頁就撳一下盒
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [X] 搵唔到 Node.js — 去 https://nodejs.org 安裝 LTS 版後再雙撳。
  pause & exit /b 1
)

set "CHROME="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined CHROME (
  echo [X] 搵唔到 Chrome — 請安裝 Google Chrome,或者改改呢個 bat 入面嘅路徑。
  pause & exit /b 1
)

curl -s -m 2 http://127.0.0.1:9222/json/version >nul 2>&1
if errorlevel 1 (
  echo [i] 帶起 Chrome(專用 profile C:\cfchrome,直接開商店頁)…
  start "ChromeCF" "%CHROME%" --user-data-dir=C:\cfchrome --remote-debugging-port=9222 --no-first-run --no-default-browser-check "https://store.scout.org.hk/products"
  set /a tries=0
  :waitport
  timeout /t 2 /nobreak >nul
  curl -s -m 2 http://127.0.0.1:9222/json/version >nul 2>&1
  if errorlevel 1 (
    set /a tries+=1
    if !tries! geq 15 (
      echo [X] Chrome debug port 開唔着。
      echo     手動測試^(Win+R^):"%CHROME%" --user-data-dir=C:\cfchrome --remote-debugging-port=9222 "https://store.scout.org.hk/products"
      echo     ^(通常係仲有 Chrome 程序行緊 — 工作管理員結束晒所有 chrome.exe 再試^)
      pause & exit /b 1
    )
    goto waitport
  )
)

set SCRAPE_FULL=1
node scraper\scrape-cdp.mjs
if errorlevel 1 (
  echo.
  echo [X] 抓取失敗 — 資料冇寫入,冇嘢會上載。
  echo     如果上面有「Cloudflare 挑戰頁」:喺 Chrome 撳一下「驗證您是人類」,
  echo     過咗一次之後通常永久乾淨,之後再雙撳就全自動。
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
