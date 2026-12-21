import type { NextConfig } from "next";

// 靜態輸出:Vercel 直接serve out/ 資料夾,唔需要 server functions。
// 資料由 GitHub Action 每日 commit 入 public/data/,每次 push 觸發重新 build。
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
