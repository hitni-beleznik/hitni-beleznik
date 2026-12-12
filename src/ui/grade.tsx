"use client";

import * as RadioGroup from "@radix-ui/react-radio-group";
import { LockKeyhole, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  fullName, gradeKinds, isLocked, newId,
  type Assignment, type Grade, type GradeKind, type GradeValue, type RosterStudent,
} from "@/data/types";
import { formatDate, useClock, useFormDate, useMutation, useRegister } from "./context";
import { Button, DateField, Field, Modal, Notice } from "./primitives";

export const gradeLabels: Record<GradeKind, string> = {
  oral: "Усмено", written: "Писмено", test: "Тест", homework: "Домаћи", activity: "Активност", other: "Остало",
};

function GradePicker({ value, change, focus }: { value?: GradeValue; change: (value: GradeValue) => void; focus: boolean }) {
  const { text } = useRegister();
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) group.current?.querySelector<HTMLElement>("[role=radio]")?.focus();
  }, [focus]);
  return <div className="stack gap-2">
    <strong className="text-sm">{text("Оцена *")}</strong>
    <RadioGroup.Root ref={group} required className="grade-picker" value={value ? String(value) : ""} onValueChange={(next) => change(Number(next) as GradeValue)} aria-label={text("Оцена")}>
      {([1, 2, 3, 4, 5] as const).map((grade) => <RadioGroup.Item className="grade-option" value={String(grade)} key={grade}>{grade}</RadioGroup.Item>)}
    </RadioGroup.Root>
  </div>;
}

function KindPicker({ value, change }: { value: GradeKind; change: (kind: GradeKind) => void }) {
  const { text } = useRegister();
  return <div className="stack gap-2">
    <strong className="text-sm">{text("Врста оцене")}</strong>
    <RadioGroup.Root className="kind-picker" value={value} onValueChange={(next) => change(next as GradeKind)} aria-label={text("Врста оцене")}>
      {gradeKinds.map((kind) => <RadioGroup.Item className="kind-option" value={kind} key={kind}>{text(gradeLabels[kind])}</RadioGroup.Item>)}
    </RadioGroup.Root>
  </div>;
}

export function GradeDialog({ assignment, student, grade, original, close, fallbackFocus }: {
  assignment: Assignment; student: RosterStudent; grade?: Grade; original?: Grade; close: () => void; fallbackFocus: () => HTMLElement | null;
}) {
  const { text, data, refresh, notify } = useRegister();
  const mutation = useMutation();
  const deleted = useRef(false);
  const [id] = useState(newId);
  const [mode, setMode] = useState<"new" | "detail" | "correct" | "delete" | "void">(grade ? "detail" : "new");
  const [value, setValue] = useState<GradeValue>();
  const [kind, setKind] = useState<GradeKind>(grade?.kind ?? "oral");
  const [date, setDate] = useFormDate(grade?.date);
  const [note, setNote] = useState(grade?.note ?? "");
  const [reason, setReason] = useState("");
  const now = useClock();
  const locked = Boolean(grade && isLocked(grade.createdAt, now));
  const title = { new: "Додај оцену", detail: "Детаљи оцене", correct: "Исправка оцене", delete: "Обриши оцену", void: "Поништи закључану оцену" }[mode];

  return <Modal title={text(title)} description={text(`${fullName(student)} · ${assignment.subjectName}`)} busy={mutation.busy} close={close} restoreFocus={() => deleted.current ? fallbackFocus() : null} onKeyDown={(event) => {
      if ((mode === "new" || mode === "correct") && /^[1-5]$/.test(event.key) && !(event.target as Element).matches("input, textarea, select") && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        setValue(Number(event.key) as GradeValue);
      }
    }}>
    {mutation.error && <Notice variant="error">{text(mutation.error)}</Notice>}
    {grade && <div className="panel surface stack gap-2">
      <div className="between"><strong className={grade.isSuperseded ? "line-through" : undefined}>{text(`Оцена ${grade.value} · ${gradeLabels[grade.kind]}`)}</strong><span>{formatDate(grade.date)}</span></div>
      {grade.note && <p className="muted text-sm break-words">{text(grade.note)}</p>}
      {original && <span className="muted text-sm">{text(`Исправка оцене ${original.value} од ${formatDate(original.date)}`)}</span>}
      {mode === "correct" && <span className="muted text-sm">{text("Погрешну исправку можете поново исправити. Ако је цела оцена грешка, после закључавања поништите цео ланац.")}</span>}
      {grade.isSuperseded && <span className="badge">{text("Исправљена оцена")}</span>}
    </div>}
    {locked && <Notice variant="warning"><span className="row"><LockKeyhole size={16} aria-hidden="true" />{text("Рок за брисање оцене је истекао.")}</span></Notice>}
    {mode === "detail" && grade && !grade.isSuperseded && <div className="row">
      <Button data-initial-focus="" variant="primary" onClick={() => setMode("correct")}>{text("Исправи оцену")}</Button>
      {locked
        ? <Button variant="danger" onClick={() => setMode("void")}>{text("Поништи оцену")}</Button>
        : <Button variant="danger" onClick={() => setMode("delete")}>{text("Обриши оцену")}</Button>}
    </div>}
    {mode === "void" && grade && <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      void mutation.run(async () => {
        await data.voidGrade(grade.id, reason);
        await refresh();
        deleted.current = true;
        notify("Оцена је поништена.");
        close();
      });
    }}>
      <p>{text("Цео ланац оцена уклања се из просека. Траг са датумом и разлогом остаје у извозу и резервној копији.")}</p>
      <Field label={text("Разлог поништења")}><textarea autoFocus className="input" rows={2} maxLength={2000}
        required value={reason} disabled={mutation.busy} onChange={(event) => setReason(event.target.value)} /></Field>
      <div className="row">
        <Button onClick={() => setMode("detail")} disabled={mutation.busy}>{text("Назад")}</Button>
        <Button type="submit" variant="danger" disabled={mutation.busy || !reason.trim()} aria-busy={mutation.busy}>{text("Потврди поништење")}</Button>
      </div>
    </form>}
    {mode === "delete" && grade && <>
      <p>{text("Оцена се уклања из приказа и просека. Запис остаје у резервној копији.")}</p>
      <div className="row">
        <Button onClick={() => setMode("detail")} disabled={mutation.busy}>{text("Назад")}</Button>
        <Button variant="danger" disabled={mutation.busy || locked} aria-busy={mutation.busy} onClick={() => {
          void mutation.run(async () => { await data.deleteGrade(grade.id); await refresh(); deleted.current = true; notify("Оцена је обрисана."); close(); });
        }}>{text("Потврди брисање")}</Button>
      </div>
    </>}
    {(mode === "new" || mode === "correct") && <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      if (!value) { mutation.setError("Изаберите оцену од 1 до 5."); return; }
      void mutation.run(async () => {
        if (mode === "correct" && grade) await data.correctGrade(grade.id, { id, value, date, note });
        else await data.addGrade({ id, studentId: student.id, subjectId: assignment.subjectId, value, kind, date, note });
        await refresh();
        notify(mode === "correct" ? "Исправка је сачувана." : "Оцена је сачувана на уређају.");
        close();
      });
    }}>
      <fieldset className="stack" disabled={mutation.busy}>
        <GradePicker value={value} change={setValue} focus={mode === "correct"} />
        {mode === "new" && <KindPicker value={kind} change={setKind} />}
        <DateField label={text("Датум")} value={date} onChange={setDate} />
        <Field label={text("Напомена")}><textarea rows={2} className="input" maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
      </fieldset>
      <div className="row">
        <Button variant="primary" type="submit" disabled={mutation.busy} aria-busy={mutation.busy}><Save size={16} aria-hidden="true" />{text(mutation.busy ? "Чување…" : "Сачувај оцену")}</Button>
        <Button disabled={mutation.busy} onClick={close}>{text("Откажи")}</Button>
      </div>
    </form>}
  </Modal>;
}

export function BulkGradeSheet({ assignment, students, close }: { assignment: Assignment; students: RosterStudent[]; close: () => void }) {
  const { text, data, refresh, notify } = useRegister();
  const mutation = useMutation();
  const [kind, setKind] = useState<GradeKind>("written");
  const [date, setDate] = useFormDate();
  const [note, setNote] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [ids] = useState(() => Object.fromEntries(students.map((student) => [student.id, newId()])));
  const count = Object.values(values).filter(Boolean).length;

  return <Modal title={text("Групни унос оцена")} description={text(`${assignment.classLabel} · ${assignment.subjectName}`)} busy={mutation.busy} close={close}>
    {mutation.error && <Notice variant="error">{text(mutation.error)}</Notice>}
    <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      if (!count) { mutation.setError("Унесите оцену бар једном ученику."); return; }
      void mutation.run(async () => {
        await data.addGradesBulk({ subjectId: assignment.subjectId, kind, date,
          rows: students.filter(({ id }) => values[id]).map(({ id }) => ({ id: ids[id], studentId: id, value: Number(values[id]) as GradeValue, note })) });
        await refresh();
        notify(`Сачуване оцене: ${count}.`);
        close();
      });
    }}>
      <fieldset className="stack" disabled={mutation.busy}>
        <KindPicker value={kind} change={setKind} />
        <div className="form-grid">
          <DateField label={text("Датум")} value={date} onChange={setDate} />
          <Field label={text("Заједничка напомена")}><input className="input" maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        </div>
        <div className="between"><h2>{text("Ученици")}</h2><span className="badge" role="status">{text(`Попуњено: ${count} од ${students.length}`)}</span></div>
        <div className="table-frame"><table>
          <thead><tr><th scope="col">{text("Ученик")}</th><th scope="col">{text("Оцена 1–5")}</th></tr></thead>
          <tbody>{students.map((student) => <tr key={student.id}>
            <th scope="row">{student.rollNo}. {text(fullName(student))}</th>
            <td><input className="input bulk-value" aria-label={text(`Оцена за ${fullName(student)}`)} type="text" inputMode="numeric" pattern="[1-5]"
              aria-invalid={Boolean(values[student.id] && !/^[1-5]$/.test(values[student.id]))} maxLength={1} value={values[student.id] ?? ""}
              onChange={(event) => setValues({ ...values, [student.id]: event.target.value })} /></td>
          </tr>)}</tbody>
        </table></div>
      </fieldset>
      <div className="row">
        <Button type="submit" variant="primary" disabled={mutation.busy} aria-busy={mutation.busy}>{text(mutation.busy ? "Чување…" : "Сачувај оцене")}</Button>
        <Button onClick={close} disabled={mutation.busy}>{text("Откажи")}</Button>
      </div>
    </form>
  </Modal>;
}
