import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { appleWebApp: { capable: true, title: "Terminal", statusBarStyle: "black" }, title: "Terminal", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#0b0b0d", viewportFit: "cover", width: "device-width", initialScale: 1 };

export default function TerminalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
