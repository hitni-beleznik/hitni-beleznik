"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { Link, useRegisterRouter } from "./navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { fullName, type Assignment, type Grade, type StudentCard } from "@/data/types";
import { averageText, formatDate, useRegister, useResource } from "./context";
import { Avatar, Button, Empty, Header, Loading, Notice } from "./primitives";
import { href } from "./routes";
import { GradeDialog, gradeLabels } from "./grade";

const monthOrder = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8];
const roman = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const months = ["", "Јануар", "Фебруар", "Март", "Април", "Мај", "Јун", "Јул", "Август", "Септембар", "Октобар", "Новембар", "Децембар"];
const gradeColors = ["", "bg-grade-1", "bg-grade-2", "bg-grade-3", "bg-grade-4", "bg-grade-5"];

export function StudentScreen({ assignment, id, tab }: { assignment: Assignment; id: string; tab: string }) {
  const { text } = useRegister();
  const router = useRegisterRouter();
  const resource = useResource(`student/${assignment.id}/${id}`, async (data) => {
    const [card, students] = await Promise.all([data.getStudentCard(id, assignment.subjectId), data.listStudents(assignment.id)]);
    return { card, students };
  });
  const addButton = useRef<HTMLButtonElement>(null);
  const [gradeDialog, setGradeDialog] = useState<"new" | Grade>();
  const card = resource?.value?.card;
  const students = resource?.value?.students ?? [];
  const index = students.findIndex((student) => student.id === id);
  const studentHref = (s: string, value = tab) => href("/t/student/", { a: assignment.id, s, tab: value === "absences" ? value : undefined });

  return <div className="stack"
    onKeyDown={(event) => {
      if (gradeDialog || event.altKey || event.ctrlKey || event.metaKey || (event.target as Element).matches("input, textarea, select, [contenteditable]")) return;
      const next = event.key === "[" ? students[index - 1] : event.key === "]" ? students[index + 1] : undefined;
      if (next) router.push(studentHref(next.id));
    }}>
    <div className="between">
      <Button variant="ghost" asChild><Link href={href("/t/roster/", { a: assignment.id })}><ArrowLeft size={16} aria-hidden="true" />{text("Назад на именик")}</Link></Button>
      <div className="row">
        {students[index - 1] && <Button asChild className="icon-btn"><Link href={studentHref(students[index - 1].id)} aria-label={text("Претходни ученик")}><ChevronLeft size={18} /></Link></Button>}
        {students[index + 1] && <Button asChild className="icon-btn"><Link href={studentHref(students[index + 1].id)} aria-label={text("Следећи ученик")}><ChevronRight size={18} /></Link></Button>}
      </div>
    </div>
    {!resource ? <Loading /> : !card || index < 0 ? <Notice variant="error">{text(resource.error ?? "Ученик није пронађен.")}</Notice>
      : <>
        <div className="panel student-head">
          <Avatar name={text(fullName(card.student))} />
          <Header title={text(fullName(card.student))} detail={text(`${assignment.classLabel} · ${assignment.subjectName} · бр. ${card.student.rollNo}`)}
            actions={<Button ref={addButton} variant="primary" onClick={() => setGradeDialog("new")}><Plus size={18} aria-hidden="true" />{text("Додај оцену")}</Button>} />
        </div>
        <Tabs.Root value={tab} onValueChange={(value) => router.replace(studentHref(id, value))} className="stack">
          <Tabs.List className="row tabs-list" aria-label={text("Подаци о ученику")}>
            <Tabs.Trigger className="tab" value="grades">{text("Оцене")}</Tabs.Trigger>
            <Tabs.Trigger className="tab" value="absences">{text("Изостанци")} <span className="badge">{card.absences.length}</span></Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="grades" className="stack">
            <GradeMonthGrid subject={assignment.subjectName} card={card} open={setGradeDialog} />
          </Tabs.Content>
          <Tabs.Content value="absences" className="stack">
            {!card.absences.length ? <Empty title={text("Нема изостанака за овај предмет.")} />
              : <div className="table-frame"><table><thead><tr><th scope="col">{text("Датум")}</th><th scope="col">{text("Час и тема")}</th><th scope="col">{text("Статус")}</th></tr></thead>
                <tbody>{card.absences.map((row) => <tr key={row.id}><td>{formatDate(row.date)}</td><td>{row.periodNo}. {text(row.topic)}</td><td><span className="badge badge-warning">{text("Нерешено")}</span></td></tr>)}</tbody>
              </table></div>}
          </Tabs.Content>
        </Tabs.Root>
        {gradeDialog && <GradeDialog assignment={assignment} student={card.student} grade={gradeDialog === "new" ? undefined : gradeDialog}
          original={gradeDialog === "new" ? undefined : card.grades.find((grade) => grade.id === gradeDialog.correctsGradeId)}
          fallbackFocus={() => addButton.current} close={() => setGradeDialog(undefined)} />}
      </>}
  </div>;
}

function GradeMonthGrid({ subject, card, open }: { subject: string; card: StudentCard; open: (grade: Grade) => void }) {
  const { text } = useRegister();
  if (!card.grades.length) return <Empty title={text("Још нема оцена за овај предмет.")} />;

  const grouped = new Map(monthOrder.map((month) => [month, card.grades.filter((grade) => Number(grade.date.slice(5, 7)) === month)]));
  const displayed = monthOrder.filter((month) => month !== 7 && month !== 8 || grouped.get(month)?.length);
  function chips(month: number) {
    return <div className="grade-chips">{grouped.get(month)?.map((grade) => {
      const description = text(`Оцена ${grade.value}, ${gradeLabels[grade.kind]}, ${formatDate(grade.date)}, ${subject}${grade.isSuperseded ? ", исправљена" : ""}`);
      return <button key={grade.id} className="grade-target" aria-label={description} title={description} onClick={() => open(grade)}>
        <span className={`grade-chip ${grade.isSuperseded ? "grade-old" : gradeColors[grade.value]}`}>{grade.value}<sup>{text(gradeLabels[grade.kind][0])}</sup></span>
      </button>;
    })}</div>;
  }
  return <section className="stack">
    <div className="between"><h2>{text("Оцене по месецима")}</h2><p className="muted text-sm">{text("Просек")} <strong className="text-text">{averageText(card.student.average)}</strong></p></div>
    <div className="table-frame month-table"><table aria-label={text("Оцене по месецима")}>
      <thead><tr><th scope="col">{text("Предмет")}</th>{displayed.map((month) => <th scope="col" key={month} title={text(months[month])}>{roman[month]}</th>)}</tr></thead>
      <tbody><tr><th scope="row">{text(subject)}</th>{displayed.map((month) => <td key={month}>{chips(month)}</td>)}</tr></tbody>
    </table></div>
    <div className="panel month-timeline">
      {displayed.filter((month) => grouped.get(month)?.length).map((month) => <div className="between" key={month}><span className="muted text-sm">{roman[month]} · {text(months[month])}</span>{chips(month)}</div>)}
    </div>
  </section>;
}
