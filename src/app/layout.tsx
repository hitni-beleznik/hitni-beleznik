import type { Metadata } from "next";
import "@fontsource/noto-sans/cyrillic-400.css";
import "@fontsource/noto-sans/cyrillic-600.css";
import "@fontsource/noto-sans/cyrillic-700.css";
import "@fontsource/noto-sans/latin-ext-400.css";
import "@fontsource/noto-sans/latin-ext-600.css";
import "@fontsource/noto-sans/latin-ext-700.css";
import "@fontsource/noto-sans/latin-400.css";
import "@fontsource/noto-sans/latin-600.css";
import "@fontsource/noto-sans/latin-700.css";
import "./globals.css";
import { RegisterProvider } from "@/ui/context";

export const metadata: Metadata = {
  title: "Хитни бележник · Отворени дневник",
  description: "Локална евиденција часова, изостанака и оцена.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="sr-Cyrl"><body>
    <noscript><p className="wrap shell">Укључите JavaScript у прегледачу да бисте отворили бележник и приступили локалним записима.</p></noscript>
    <main className="wrap shell stack browser-notice" hidden>
      <h1>Овај прегледач није подржан</h1>
      <p className="notice-old" hidden>За рад у бележнику ажурирајте Safari на верзију 16.4, Chrome на верзију 111 или користите новији прегледач.</p>
      <p className="notice-insecure" hidden>Бележник ради само преко безбедне HTTPS везе. Отворите адресу која почиње са https://.</p>
    </main>
    <RegisterProvider>{children}</RegisterProvider>
  </body></html>;
}
