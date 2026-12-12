"use client";

import { Link } from "./navigation";
import { BookOpen, ClipboardList, Plus, UsersRound } from "lucide-react";
import type { Assignment } from "@/data/types";
import { useRegister } from "./context";
import { Button, Empty, Header } from "./primitives";
import { href } from "./routes";

export function Home({ assignments }: { assignments: Assignment[] }) {
  const { text } = useRegister();
  return <div className="stack">
    <Header title={text("Моја одељења")} detail={text("Изаберите предмет или одмах упишите час.")}
      actions={<><Button asChild><Link href="/t/settings/">{text("Уреди одељења")}</Link></Button><Button asChild><Link href="/t/setup/"><Plus size={16} aria-hidden="true" />{text("Додај одељење")}</Link></Button></>} />
    {assignments.length === 0 ? <Empty title={text("Још нема одељења.")}><Button asChild><Link href="/t/setup/">{text("Подеси бележник")}</Link></Button></Empty>
      : <div className="class-grid">{assignments.map((assignment) => {
        const params = { a: assignment.id };
        return <section className="panel class-tile" key={assignment.id} aria-label={text(`${assignment.classLabel} · ${assignment.subjectName}`)}>
          <div className="between"><span className="brand-icon"><BookOpen size={18} aria-hidden="true" /></span><span className="badge">{assignment.year}</span></div>
          <div><h2>{text(assignment.classLabel)}</h2><p className="muted">{text(assignment.subjectName)}</p></div>
          <div className="row">
            <Button asChild variant="primary"><Link href={href("/t/lesson/new/", params)}><Plus size={16} aria-hidden="true" />{text("Додај час")}</Link></Button>
            <Button asChild><Link href={href("/t/roster/", params)}><UsersRound size={16} aria-hidden="true" />{text("Именик")}</Link></Button>
            <Button asChild><Link href={href("/t/log/", params)}><ClipboardList size={16} aria-hidden="true" />{text("Дневник")}</Link></Button>
          </div>
        </section>;
      })}</div>}
  </div>;
}
