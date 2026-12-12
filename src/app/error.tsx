"use client";

import { RecoveryBackup } from "@/ui/recovery-backup";
import { translate } from "@/ui/serbian";
import { Link } from "@/ui/navigation";
import { Button, Header, Notice } from "@/ui/primitives";

export default function RegisterErrorPage({ reset }: { reset: () => void }) {
  const text = typeof document !== "undefined" && document.documentElement.lang === "sr-Latn" ? translate : (value: string) => value;
  return <main className="wrap shell stack">
    <Header title={text("Страница се није учитала")} />
    <Notice variant="error">{text("Покушајте поново или отворите почетну страну бележника.")}</Notice>
    <div className="row">
      <RecoveryBackup text={text} />
      <Button variant="primary" onClick={reset}>{text("Покушај поново")}</Button>
      <Button asChild><Link href="/t/">{text("На почетну")}</Link></Button>
    </div>
  </main>;
}
