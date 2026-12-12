"use client";

import { Link } from "./navigation";
import { CalendarDays, ChevronLeft, ChevronRight, LockKeyhole, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { addDays, fullName, isLocked, localDate, weekOf, type Assignment, type Lesson } from "@/data/types";
import { formatDate, useClock, useMutation, useRegister, useResource } from "./context";
import { Button, Confirm, Empty, Header, Loading, Notice } from "./primitives";
import { countLabel } from "./serbian";
import { addendumLines } from "./lesson-history";
import { href } from "./routes";

const weekdays = ["Пон", "Уто", "Сре", "Чет", "Пет", "Суб", "Нед"];

export function LessonLog({ assignment, date }: { assignment: Assignment; date: string }) {
  const { text, data, refresh, notify } = useRegister();
  const mutation = useMutation();
  const [deleting, setDeleting] = useState<Lesson>();
  const now = useClock();
  const today = localDate(new Date(now));
  const afterDelete = useRef(false);
  const addButton = useRef<HTMLAnchorElement>(null);
  const week = weekOf(date);
  const resource = useResource(`log/${assignment.classId}/${week}`, (layer) => layer.listLessons(assignment.classId, { week }));
  const lessons = resource?.value?.filter((row) => row.date === date) ?? [];
  const log = (day: string) => href("/t/log/", { a: assignment.id, d: day });
  const add = href("/t/lesson/new/", { a: assignment.id, d: date === today ? undefined : date });

  return <div className="stack">
    <Header title={text("Дневник часова")} detail={text(`Сви предмети · ${assignment.classLabel}`)}
      actions={<Button variant="primary" asChild><Link ref={addButton} href={add}><Plus size={16} aria-hidden="true" />{text("Додај час")}</Link></Button>} />
    <section className="panel stack">
      <div className="between">
        <div className="row"><CalendarDays size={18} aria-hidden="true" /><h2>{formatDate(week)} – {formatDate(addDays(week, 6))}</h2></div>
        <div className="row">
          <Button asChild className="icon-btn"><Link href={log(addDays(date, -7))} aria-label={text("Претходна недеља")}><ChevronLeft size={18} /></Link></Button>
          <Button asChild><Link href={log(today)}>{text("Данас")}</Link></Button>
          <Button asChild className="icon-btn"><Link href={log(addDays(date, 7))} aria-label={text("Следећа недеља")}><ChevronRight size={18} /></Link></Button>
        </div>
      </div>
      <nav className="week-strip" aria-label={text("Дани у недељи")}>{weekdays.map((day, i) => {
        const value = addDays(week, i);
        const count = resource?.value?.filter((row) => row.date === value).length ?? 0;
        return <Link key={day} href={log(value)} className="week-day" aria-current={date === value ? "date" : undefined}
          aria-label={text(`${day}, ${formatDate(value)}, ${countLabel(count, "lesson")}`)}><span>{text(day)}</span><strong>{Number(value.slice(-2))}</strong>{count > 0 && <span className="week-dot" aria-hidden="true" />}</Link>;
      })}</nav>
    </section>
    {!resource ? <Loading /> : resource.error ? <Notice variant="error">{text(resource.error)}</Notice>
      : !lessons.length ? <Empty title={text(resource.value?.length ? "За овај дан нема часова." : "За ову недељу још нема уписаних часова.")}>
        <Button asChild><Link href={add}>{text("Упиши час")}</Link></Button>
      </Empty> : <section className="panel stack">
        <div className="between"><h2>{formatDate(date)}</h2><span className="badge">{text(countLabel(lessons.length, "lesson"))}</span></div>
        <ul className="divide-y divide-border">{lessons.map((row) => {
          const locked = isLocked(row.createdAt, now) || row.addenda.length > 0;
          return <li className="lesson-row" key={row.id}>
            <span className="lesson-period">{row.periodNo}.</span>
            <div className="min-w-0">
              <p className="muted text-sm">{text(row.subjectName)}{row.isBlock && ` · ${text("Блок час")}`}</p>
              <h3 className="break-words">{text(row.topic)}</h3>
              <p className="muted text-sm">{row.absentStudents.length ? row.absentStudents.map(fullName).map(text).join(", ") : text("Сви присутни")}</p>
              {row.note && <p className="muted text-sm break-words">{text(row.note)}</p>}
              {row.addenda.length > 0 && <ul className="stack gap-1">{addendumLines(row).map((line, index) =>
                <li className="muted text-sm break-words" key={row.addenda[index].id}>{text(line)}</li>)}</ul>}
            </div>
            <div className="row lesson-actions">
              {locked ? <>
                <span className="badge badge-warning"><LockKeyhole size={14} aria-hidden="true" />{text("Закључан час")}</span>
                <Button asChild><Link href={href("/t/lesson/new/", { a: row.assignmentId, edit: row.id })}>{text("Допуни час")}</Link></Button>
              </> : <>
                <Button className="icon-btn" asChild><Link href={href("/t/lesson/new/", { a: row.assignmentId, edit: row.id })} aria-label={text(`Измени час ${row.periodNo}`)}><Pencil size={16} /></Link></Button>
                <Button className="icon-btn" variant="ghost" onClick={() => { afterDelete.current = false; setDeleting(row); }} aria-label={text(`Обриши час ${row.periodNo}`)}><Trash2 size={16} /></Button>
              </>}
            </div>
          </li>;
        })}</ul>
      </section>}
    {deleting && <Confirm title={text("Обриши час")} description={text("Час и изостанци неће се приказивати у евиденцији. Запис остаје у резервној копији.")}
      restoreFocus={() => afterDelete.current ? addButton.current : null}
      action={text("Обриши час")} busy={mutation.busy} error={mutation.error}
      close={() => { setDeleting(undefined); mutation.setError(""); }}
      onConfirm={() => { void mutation.run(async () => { await data.deleteLesson(deleting.id); await refresh(); afterDelete.current = true; setDeleting(undefined); notify("Час је обрисан."); }); }} />}
  </div>;
}
