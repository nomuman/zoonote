import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "どうぶつ園ノート | ZOONOTE",
  description: "動物園で見つけた小さな発見を記録する、個人用フィールドノート。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
