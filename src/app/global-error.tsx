"use client";

import { RecoveryBackup } from "@/ui/recovery-backup";
import { translate } from "@/ui/serbian";
import "./globals.css";

export default function GlobalError({ reset }: { reset: () => void }) {
  const latin = typeof document !== "undefined" && document.documentElement.lang === "sr-Latn";
  const text = latin ? translate : (value: string) => value;
  return <html lang={latin ? "sr-Latn" : "sr-Cyrl"}><body>
    <main className="wrap shell stack">
      <h1>{text("Бележник се није учитао")}</h1>
      <div className="row">
        <RecoveryBackup text={text} />
        <button type="button" className="btn btn-primary" onClick={reset}>{text("Покушај поново")}</button>
        {/* A full reload also recovers from an error in the router. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="btn btn-secondary" href="/t/">{text("На почетну")}</a>
      </div>
    </main>
  </body></html>;
}
