"use client";

import { Download, Printer } from "lucide-react";
import { fullName, type Assignment, type RegisterExport, type Student } from "@/data/types";
import { formatDate, useMutation, useRegister, useResource } from "./context";
import { asCsv, download } from "./download";
import { gradeLabels } from "./grade";
import { addendumLines, asLocalTime } from "./lesson-history";
import { Button, Empty, Header, Loading, Notice } from "./primitives";

const contextHeader = ["Школа", "Одељење", "Предмет", "Наставник", "Школска година"];
const lessonHeader = ["Датум", "Час", "Смена", "Наставна јединица", "Редари", "Одсутни ученици", "Напомена", "Упис", "Траг измена"];
const gradeHeader = ["Редни број", "Ученик", "Оцена", "Врста", "Датум", "Напомена", "Траг измена"];

type Cells = (string | number)[];
type ExportRow = { cells: Cells; old?: boolean };

function contextFields(result: RegisterExport) {
  const { assignment, schoolName, teacherName } = result;
  return [schoolName, assignment.classLabel, assignment.subjectName, teacherName, assignment.year];
}

function registerRows(result: RegisterExport) {
  const students = new Map(result.students.map((student) => [student.id, student]));
  const names = (members: Student[]) => members.map((student) => {
    const roll = students.get(student.id)?.rollNo;
    return (roll ? roll + ". " : "") + fullName(student);
  }).join(", ");
  const absenceNames = (members: Student[]) => names([...members].sort((a, b) =>
    (students.get(a.id)?.rollNo ?? 0) - (students.get(b.id)?.rollNo ?? 0)));
  const lessons = result.lessons.map((row) => {
    const audit = row.addenda.length ? [
      "Првобитни изостанци: " + (absenceNames(row.originalAbsentStudents) || "нема"),
      ...addendumLines(row, absenceNames),
    ].join("\n") : "";
    const monitors = row.monitors.flatMap((id) => students.get(id) ?? []);
    return {
      cells: [formatDate(row.date), row.isBlock ? row.periodNo + " (блок)" : row.periodNo,
        row.shift === "morning" ? "Прва" : row.shift === "afternoon" ? "Друга" : "",
        row.topic, names(monitors), absenceNames(row.absentStudents), row.note ?? "", asLocalTime(row.createdAt), audit],
    };
  });
  const gradeNumbers = new Map(result.grades.map(({ grade }, index) => [grade.id, index + 1]));
  // Earlier grades in a voided correction chain were removed by that void, not deleted on their own.
  const byId = new Map(result.grades.map(({ grade }) => [grade.id, grade]));
  const voidedBy = new Map<string, string | undefined>();
  for (const { grade } of result.grades) {
    if (!grade.voided) continue;
    for (let parent = grade.correctsGradeId; parent && !voidedBy.has(parent); parent = byId.get(parent)?.correctsGradeId) {
      // Stop at a grade deleted separately: the void marks its whole chain with one timestamp.
      if (byId.get(parent)?.deletedAt !== grade.deletedAt) break;
      voidedBy.set(parent, grade.deleteReason);
    }
  }
  const grades = result.grades.map(({ student, grade, correctedFrom }, index) => ({
    old: grade.isSuperseded || Boolean(grade.deletedAt),
    cells: [student.rollNo, fullName(student), grade.value, gradeLabels[grade.kind], formatDate(grade.date), grade.note ?? "", [
      "Запис " + (index + 1),
      "Упис: " + asLocalTime(grade.createdAt),
      correctedFrom && ("Исправка оцене " + correctedFrom.value + " од " + formatDate(correctedFrom.date) + " (запис " + gradeNumbers.get(correctedFrom.id) + ")"),
      grade.isSuperseded && "Исправљена",
      grade.deletedAt && ((grade.voided || voidedBy.has(grade.id) ? "Поништена: " : "Обрисана: ") + asLocalTime(grade.deletedAt)),
      grade.deleteReason ?? voidedBy.get(grade.id),
    ].filter(Boolean).join(" · ")],
  }));
  return { lessons, grades };
}

function allRows(results: RegisterExport[]): Cells[] {
  return results.flatMap((result) => {
    const prefix = contextFields(result);
    const { lessons, grades } = registerRows(result);
    return [
      ...result.students.map((student) => [...prefix, "Ученик", "", "", "", "", "", "", student.rollNo, fullName(student), "", "", "", "", ""]),
      ...lessons.map(({ cells: [date, period, shift, topic, monitors, absences, note, entered, audit] }) =>
        [...prefix, "Час", date, period, shift, topic, monitors, absences, "", "", "", "", note, entered, audit]),
      ...grades.map(({ cells: [roll, student, value, kind, date, note, audit] }) =>
        [...prefix, "Оцена", date, "", "", "", "", "", roll, student, value, kind, note, "", audit]),
    ];
  });
}

export function ExportRegister({ assignment }: { assignment: Assignment }) {
  const { text, data } = useRegister();
  const mutation = useMutation();
  const resource = useResource("export/" + assignment.id, (layer) => layer.getRegisterExport(assignment.id));
  const result = resource?.value;
  const rows = result && registerRows(result);
  const fields = result ? contextFields(result) : [];
  const prefix = (assignment.classLabel + "-" + assignment.subjectName).replace(/[^\p{L}\p{N}-]+/gu, "-");
  const save = (csv: Cells[], name: string) => download(asCsv(csv.map((row) => row.map((field) =>
    typeof field === "string" ? text(field) : field))), "text/csv;charset=utf-8", name + ".csv");
  const saveAssignment = (columns: string[], records: ExportRow[], suffix: string) =>
    save([contextHeader, fields, [], columns, ...records.map(({ cells }) => cells)], prefix + "-" + suffix);

  return <article className="stack print-register">
    <Header title={text("Извоз евиденције")} detail={text(fields.filter(Boolean).join(" · "))} />
    {!resource ? <Loading /> : resource.error ? <Notice variant="error">{text(resource.error)}</Notice>
      : rows && <>
        <div className="panel surface stack no-print">
          <div className="row">
            <Button onClick={() => saveAssignment(lessonHeader, rows.lessons, "casovi")}><Download size={18} aria-hidden="true" />{text("Часови CSV")}</Button>
            <Button onClick={() => saveAssignment(gradeHeader, rows.grades, "ocene")}><Download size={18} aria-hidden="true" />{text("Оцене CSV")}</Button>
            <Button variant="primary" disabled={mutation.busy} onClick={() => { void mutation.run(async () => {
              const results = await data.getAllRegisterExports();
              save([[...contextHeader, "Запис", "Датум", "Час", "Смена", "Наставна јединица", "Редари", "Одсутни ученици",
                "Редни број", "Ученик", "Оцена", "Врста", "Напомена", "Упис", "Траг измена"], ...allRows(results)], "hitni-beleznik-evidencija");
            }); }}><Download size={18} aria-hidden="true" />{text("Извези све")}</Button>
            <Button onClick={() => window.print()}><Printer size={18} aria-hidden="true" />{text("Штампај / PDF")}</Button>
          </div>
          {mutation.error && <Notice variant="error">{text(mutation.error)}</Notice>}
          <p className="muted text-sm">{text("CSV и штампа приказују изабрано задужење. Целокупна евиденција садржи спискове, часове и оцене свих задужења.")}</p>
        </div>
        <section className="stack print-section"><h2>{text("Часови")}</h2>
          {rows.lessons.length ? <ExportTable columns={lessonHeader} rows={rows.lessons} /> : <Empty title={text("Нема часова за извоз.")} />}
        </section>
        <section className="stack print-section"><h2>{text("Оцене")}</h2>
          {rows.grades.length ? <ExportTable columns={gradeHeader} rows={rows.grades} /> : <Empty title={text("Нема оцена за извоз.")} />}
        </section>
      </>}
  </article>;
}

function ExportTable({ columns, rows }: { columns: string[]; rows: ExportRow[] }) {
  const { text } = useRegister();
  const display = (cell: string | number) => typeof cell === "string" ? text(cell) : cell;
  const cellClass = (old: boolean | undefined, index: number) => old && columns[index] === "Оцена" ? "export-cell line-through" : "export-cell";
  return <>
    <div className="table-frame export-table"><table>
      <thead><tr>{columns.map((column) => <th scope="col" key={column}>{text(column)}</th>)}</tr></thead>
      <tbody>{rows.map(({ cells, old }, index) => <tr key={index}>{cells.map((cell, i) => <td className={cellClass(old, i)} key={i}>{display(cell)}</td>)}</tr>)}</tbody>
    </table></div>
    <div className="export-cards">{rows.map(({ cells, old }, index) => <dl className="panel" key={index}>{cells.map((cell, i) =>
      <div className="export-field" key={i}><dt>{text(columns[i])}</dt><dd className={cellClass(old, i)}>{display(cell) || (cell === 0 ? 0 : "—")}</dd></div>)}</dl>)}</div>
  </>;
}
