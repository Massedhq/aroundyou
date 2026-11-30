import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Around You", template: "%s · Around You" },
  description: "Everything that matters. All around you.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-512.png", apple: "/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#101820", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
