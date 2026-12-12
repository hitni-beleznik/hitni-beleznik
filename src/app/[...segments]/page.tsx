import { Suspense } from "react";
import { screens } from "@/ui/routes";
import { Screen } from "@/ui/screen";

export const dynamicParams = false;
export function generateStaticParams() {
  return screens.map((path) => ({ segments: path.split("/").filter(Boolean) }));
}

export default async function Page({ params }: { params: Promise<{ segments: string[] }> }) {
  const { segments } = await params;
  return <Suspense fallback={<main className="wrap">Учитавање…</main>}><Screen path={`/${segments.join("/")}/`} /></Suspense>;
}
