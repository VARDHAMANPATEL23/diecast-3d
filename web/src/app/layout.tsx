import type { Metadata } from "next";
import "./globals.css";
import { RevealObserver } from "@/components/RevealObserver";

export const metadata: Metadata = {
  title: "Diecast 3D — Cloud Studio",
  description:
    "Search diecast castings by name, code, or package photo, and inspect AI-generated 3D glTF models.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="preconnect" href="https://cdn.fontshare.com" crossOrigin="anonymous" />
        <link
          href="https://api.fontshare.com/v2/css?f[]=clash-grotesk@400,500&display=swap"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: "document.documentElement.classList.add('js');",
          }}
        />
      </head>
      <body className="min-h-[100dvh] bg-background text-foreground antialiased">
        <RevealObserver />
        {children}
      </body>
    </html>
  );
}
