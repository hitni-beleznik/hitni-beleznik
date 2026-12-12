"use client";

import { useRegister } from "@/ui/context";
import { Link } from "@/ui/navigation";
import { Button, Header } from "@/ui/primitives";

export default function NotFound() {
  const { text } = useRegister();
  return <main className="wrap shell stack">
    <Header title={text("Страница није пронађена")} />
    <p>{text("Проверите адресу или се вратите на почетну страну бележника.")}</p>
    <div><Button asChild><Link href="/t/">{text("На почетну")}</Link></Button></div>
  </main>;
}
