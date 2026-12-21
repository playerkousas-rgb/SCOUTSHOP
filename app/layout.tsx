// 童軍價錢追蹤 v1.1 · © SCOUT SYSTEM
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "童軍價錢追蹤",
  description: "香港童軍物品供應社貨品價錢,逐件貨、逐日記錄。",
  other: {
    copyright: "© SCOUT SYSTEM",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f6f7f9",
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
