import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Independencia Financiera",
  description: "Finanzas personales y compartidas para dos personas",
};

export const viewport: Viewport = { themeColor: "#1c2f4a" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
