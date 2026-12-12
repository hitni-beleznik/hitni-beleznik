import { Suspense } from "react";
import { Screen } from "@/ui/screen";
export default function Page() { return <Suspense fallback={<main className="wrap">Учитавање…</main>}><Screen path="/" /></Suspense>; }
