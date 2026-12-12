"use client";

import { useState, type FormEvent } from "react";
import { fullName, type Assignment } from "@/data/types";
import { useMutation, useRegister, useResource } from "./context";
import { Button, Field, Loading, Notice } from "./primitives";

export function ClassSettings() {
  const { text } = useRegister();
  const assignments = useResource("assignments", (data) => data.listAssignments());
  const classes = Array.from(new Map(assignments?.value?.map((row) => [row.classId, row])).values());
  const [selected, setSelected] = useState<string>();
  const classroom = selected ? classes.find((row) => row.classId === selected) : classes.length === 1 ? classes[0] : undefined;
  return <section className="panel stack">
    <h2>{text("Уређивање одељења")}</h2>
    {!assignments ? <Loading /> : assignments.error ? <Notice variant="error">{text(assignments.error)}</Notice> : <>
      <Field label={text("Одељење за уређивање")}><select className="input" value={classroom?.classId ?? ""} onChange={(event) => setSelected(event.target.value)}>
        {!classroom && <option value="">{text("Изаберите одељење")}</option>}
        {classes.map((row) => <option key={row.classId} value={row.classId}>{text(row.classLabel + " · " + row.year)}</option>)}
      </select></Field>
      {classroom && <ClassEditor key={classroom.classId} classroom={classroom} />}
    </>}
  </section>;
}

function ClassEditor({ classroom }: { classroom: Assignment }) {
  const { text, data, refresh, notify } = useRegister();
  const roster = useResource("class-editor/" + classroom.id, (layer) => layer.listStudents(classroom.id));
  const mutation = useMutation();
  const [student, setStudent] = useState("");
  const pupil = roster?.value?.find(({ id }) => id === student);
  function save(action: (value: string) => Promise<void>, reset = false) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = event.currentTarget;
      const name = String(new FormData(form).get("name") ?? "");
      void mutation.run(async () => {
        await action(name);
        if (reset) form.reset();
        await refresh();
        notify("Измена одељења је сачувана.");
      });
    };
  }
  return <div className="stack">
    {mutation.error && <Notice variant="error">{text(mutation.error)}</Notice>}
    <form className="stack" onSubmit={save((name) => data.renameClass(classroom.classId, name))}>
      <Field label={text("Нова ознака одељења")}><input key={classroom.classLabel} name="name" className="input" required maxLength={150} defaultValue={classroom.classLabel} /></Field>
      <div className="row"><Button type="submit" disabled={mutation.busy}>{text("Преименуј одељење")}</Button></div>
    </form>
    <form className="stack" onSubmit={save((name) => data.addSubject(classroom.classId, name), true)}>
      <Field label={text("Назив новог предмета")}><input name="name" className="input" required maxLength={150} /></Field>
      <div className="row"><Button type="submit" disabled={mutation.busy}>{text("Додај предмет")}</Button></div>
    </form>
    <form className="stack" onSubmit={save((name) => data.addStudent(classroom.classId, name), true)}>
      <Field label={text("Пуно име новог ученика")}><input name="name" className="input" required maxLength={150} /></Field>
      <div className="row"><Button type="submit" disabled={mutation.busy}>{text("Додај ученика")}</Button></div>
    </form>
    {roster?.error && <Notice variant="error">{text(roster.error)}</Notice>}
    <Field label={text("Ученик за преименовање")}><select className="input" value={student} onChange={(event) => setStudent(event.target.value)}>
      <option value="">{text("Изаберите ученика")}</option>
      {roster?.value?.map((row) => <option key={row.id} value={row.id}>{row.rollNo}. {text(fullName(row))}</option>)}
    </select></Field>
    {pupil && <form className="stack" key={pupil.id} onSubmit={save((name) => data.renameStudent(classroom.classId, pupil.id, name))}>
      <Field label={text("Ново пуно име ученика")}><input name="name" className="input" required maxLength={150} defaultValue={fullName(pupil)} /></Field>
      <div className="row"><Button type="submit" disabled={mutation.busy}>{text("Преименуј ученика")}</Button></div>
    </form>}
  </div>;
}
