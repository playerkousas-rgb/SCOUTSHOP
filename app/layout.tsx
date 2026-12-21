import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "童軍價錢追蹤 | 香港童軍物品供應社",
  description:
    "監察香港童軍物品供應社(store.scout.org.hk)每一件物品嘅價錢變化:逐件貨、逐日記錄,邊件加價一目了然。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant">
      <body className="antialiased">{children}</body>
    </html>
  );
}
