"use client";

import { Link, useRegisterRouter } from "./navigation";
import { Check, Minus, Plus, Save } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { calendarDate, fullName, isLocked, newId, weekOf, type Assignment, type Lesson, type RosterStudent } from "@/data/types";
import { formatDate, useClock, useFormDate, useMutation, useRegister, useResource } from "./context";
import { Avatar, Button, DateField, Field, Header, Loading, Notice } from "./primitives";
import { addendumLines } from "./lesson-history";
import { href } from "./routes";

export function LessonScreen({ assignment, edit, initialDate }: { assignment: Assignment; edit?: string; initialDate?: string }) {
  const { text } = useRegister();
  const data = useResource(`${assignment.id}/lesson/${edit}`, async (layer) => {
    const [students, lessons] = await Promise.all([layer.listStudents(assignment.id), layer.listLessons(assignment.classId)]);
    return { students, lessons };
  });
  const now = useClock();
  const existing = data?.value?.lessons.find((row) => row.id === edit && row.assignmentId === assignment.id);
  const locked = Boolean(existing && (isLocked(existing.createdAt, now) || existing.addenda.length));
  const title = text(locked ? "Допуни час" : edit ? "Измени час" : "Додај час");
  return <div className="stack">
    <Header title={title} detail={text(`${assignment.classLabel} · ${assignment.subjectName}`)} />
    {!data ? <Loading /> : data.error || !data.value ? <Notice variant="error">{text(data.error ?? "Час није доступан.")}</Notice>
      : edit && !existing
        ? <Notice variant="error">{text("Час није пронађен.")}</Notice>
        : existing && locked ? <AddendumForm key={existing.id} assignment={assignment} students={data.value.students} lesson={existing} />
        : <LessonForm key={`${assignment.id}/${edit}`} assignment={assignment} students={data.value.students} lessons={data.value.lessons}
          initialDate={initialDate} existing={existing} />}
  </div>;
}

function LessonForm({ assignment, students, lessons, existing, initialDate }: { assignment: Assignment; students: RosterStudent[]; lessons: Lesson[]; existing?: Lesson; initialDate?: string }) {
  const { text, data, refresh, notify } = useRegister();
  const router = useRegisterRouter();
  const mutation = useMutation();
  const [id] = useState(newId);
  const [date, setDate] = useFormDate(existing?.date ?? initialDate);
  const [manualPeriod, setManualPeriod] = useState(existing ? String(existing.periodNo) : undefined);
  const [block, setBlock] = useState(existing?.isBlock ?? false);
  const [shift, setShift] = useState<Lesson["shift"]>(existing?.shift);
  const [topic, setTopic] = useState(existing?.topic ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [absent, setAbsent] = useState(() => new Set(existing?.absentStudents.map(({ id }) => id)));
  const [override, setOverride] = useState<{ week: string; ids: string[] }>();
  const [invalidTopic, setInvalidTopic] = useState(false);
  const topicRef = useRef<HTMLTextAreaElement>(null);
  const validDate = calendarDate.safeParse(date).success;
  const monitorResource = useResource(`monitors/${assignment.id}/${date}`, (layer) => validDate ? layer.getMonitors(assignment.id, date) : Promise.resolve([]));
  const previous = lessons.filter((lesson) => lesson.assignmentId === assignment.id && lesson.date <= date && lesson.id !== existing?.id).at(-1);
  const lastPeriod = Math.max(0, ...lessons.filter((row) => row.date === date).map((row) =>
    row.periodNo + (row.isBlock && !row.legacySingleSlot ? 1 : 0)));
  const period = manualPeriod ?? String(Math.min(12, lastPeriod + 1));
  const stepPeriod = period === "" ? Math.min(12, lastPeriod + 1) : Number(period);
  const week = validDate ? weekOf(date) : "";
  const historicalMonitors = existing && week === weekOf(existing.date) ? existing.monitors : undefined;
  const monitors = override?.week === week ? override.ids : historicalMonitors ?? monitorResource?.value ?? [];

  function save() {
    if (!topic.trim()) {
      setInvalidTopic(true);
      topicRef.current?.focus();
      return;
    }
    const fields = { date, periodNo: Number(period), isBlock: block, shift, topic, note, absentStudentIds: [...absent],
      monitors: override?.week === week ? override.ids.filter(Boolean) : undefined };
    void mutation.run(async () => {
      if (existing) await data.updateLesson(existing.id, fields);
      else await data.createLesson({ ...fields, id, assignmentId: assignment.id });
      await refresh();
      notify("Час је сачуван на уређају.");
      router.push(href("/t/log/", { a: assignment.id, d: date }));
    });
  }


  return <form className="stack" onSubmit={(event) => { event.preventDefault(); save(); }}
    onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); if (!mutation.busy) event.currentTarget.requestSubmit(); } }}>
    {mutation.error && <Notice variant="error">{text(mutation.error)}</Notice>}
    <fieldset className="stack" disabled={mutation.busy}>
      <div className="lesson-work">
        <section className="panel stack">
          <h2>{text("Подаци о часу")}</h2>
          <div className="form-grid">
            <DateField label={text("Датум")} value={date} onChange={setDate} />
            <div className="stack gap-1">
              <label className="text-sm font-semibold" htmlFor="period">{text("Редни број часа")}</label>
              <div className="stepper">
                <Button className="icon-btn" disabled={stepPeriod <= 0} onClick={() => setManualPeriod(String(stepPeriod - 1))} aria-label={text("Претходни час")}><Minus size={16} /></Button>
                <input id="period" type="number" className="input" min={0} max={12} required value={period} onChange={(event) => setManualPeriod(event.target.value)} />
                <Button className="icon-btn" disabled={stepPeriod >= 12} onClick={() => setManualPeriod(String(stepPeriod + 1))} aria-label={text("Следећи час")}><Plus size={16} /></Button>
              </div>
            </div>
            <label className="check"><input type="checkbox" checked={block} onChange={(event) => setBlock(event.target.checked)} />{text("Блок час")}</label>
            <Field label={text("Смена")}><select className="input" value={shift ?? ""} onChange={(event) => setShift((event.target.value || undefined) as Lesson["shift"])}>
              <option value="">{text("Без ознаке")}</option><option value="morning">{text("Прва")}</option><option value="afternoon">{text("Друга")}</option>
            </select></Field>
          </div>
          <Field label={text("Наставна јединица *")}>
            <textarea className="input" ref={topicRef} rows={3} value={topic} required aria-invalid={invalidTopic} aria-describedby={invalidTopic ? "topic-error" : "topic-length"} maxLength={300}
              onInvalid={() => setInvalidTopic(true)} onChange={(event) => { setTopic(event.target.value); setInvalidTopic(false); }} />
          </Field>
          <div className="between">
            {invalidTopic && <p id="topic-error" className="text-danger text-sm">{text("Унесите тему часа.")}</p>}
            <span id="topic-length" className="muted text-xs">{topic.length}/300</span>
          </div>
        </section>
        <aside className="stack">
          <section className="panel surface stack">
            <h2>{text("Редари ове недеље")}</h2>
            <p className="muted text-sm">{text("Предлог се мења сваког понедељка.")}</p>
            {monitorResource?.error && <Notice variant="error">{text(monitorResource.error)}</Notice>}
            {[0, 1].map((position) => <Field label={text(position === 0 ? "Први редар" : "Други редар")} key={position}>
              <select className="input" value={monitors[position] ?? ""} onChange={(event) => {
                const ids = [monitors[0] ?? "", monitors[1] ?? ""];
                ids[position] = event.target.value;
                setOverride({ week, ids });
              }}>
                <option value="">{text("Без избора")}</option>
                {students.filter((student) => student.id !== monitors[1 - position]).map((student) => <option key={student.id} value={student.id}>{text(fullName(student))}</option>)}
              </select>
            </Field>)}
          </section>
          <section className="panel stack">
            <h2>{text("Претходни час")}</h2>
            {previous ? <><span className="muted text-sm">{formatDate(previous.date)} · {previous.periodNo}. {text("час")}</span><p>{text(previous.topic)}</p></>
              : <p className="muted text-sm">{text("Нема ранијих уноса за овај предмет.")}</p>}
          </section>
        </aside>
      </div>
      <section className="panel stack">
        <Attendance students={students} absent={absent} change={setAbsent} previous={previous} />
        <Field label={text("Напомена")}><textarea rows={2} className="input" maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
      </section>
    </fieldset>
    <div className="row">
      <Button type="submit" variant="primary" disabled={mutation.busy} aria-busy={mutation.busy}><Save size={16} aria-hidden="true" />{text(mutation.busy ? "Чување…" : "Сачувај час")}</Button>
      <Button asChild><Link href={href("/t/log/", { a: assignment.id, d: date })}>{text("Откажи")}</Link></Button>
      <kbd className="muted text-xs">Ctrl / ⌘ + Enter</kbd>
    </div>
  </form>;
}

function AddendumForm({ assignment, students, lesson }: { assignment: Assignment; students: RosterStudent[]; lesson: Lesson }) {
  const { text, data, refresh, notify } = useRegister();
  const router = useRegisterRouter();
  const mutation = useMutation();
  const [id] = useState(newId);
  const [baseline] = useState(() => new Set(lesson.absentStudents.map((student) => student.id)));
  const [absent, setAbsent] = useState(() => new Set(baseline));
  const [note, setNote] = useState("");
  const added = [...absent].filter((studentId) => !baseline.has(studentId));
  const removed = [...baseline].filter((studentId) => !absent.has(studentId));
  const back = href("/t/log/", { a: assignment.id, d: lesson.date });

  return <form className="stack" onSubmit={(event) => {
    event.preventDefault();
    void mutation.run(async () => {
      await data.addLessonAddendum(lesson.id, { id, note, added, removed });
      await refresh();
      notify("Допуна часа је сачувана.");
      router.push(back);
    });
  }}>
    <Notice variant="warning">{text("Час је закључан. Допуна се чува са временом уноса, а првобитни запис остаје сачуван.")}</Notice>
    {mutation.error && <Notice variant="error">{text(mutation.error)}</Notice>}
    <section className="panel stack">
      <h2>{text(lesson.topic)}</h2>
      <p className="muted text-sm">{formatDate(lesson.date)} · {lesson.periodNo}. {text("час")}</p>
      {lesson.note && <p className="break-words">{text(lesson.note)}</p>}
      {lesson.addenda.length > 0 && <ul className="stack">{addendumLines(lesson).map((line, index) => <li className="break-words" key={lesson.addenda[index].id}>{text(line)}</li>)}</ul>}
    </section>
    <fieldset className="panel stack" disabled={mutation.busy}>
      <Field label={text("Напомена у допуни")}><textarea rows={2} className="input" maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
      <Attendance students={students} absent={absent} change={setAbsent} />
    </fieldset>
    <div className="row">
      <Button type="submit" variant="primary" disabled={mutation.busy || (!note.trim() && !added.length && !removed.length)}>
        <Save size={16} aria-hidden="true" />{text("Сачувај допуну")}
      </Button>
      <Button asChild><Link href={back}>{text("Откажи")}</Link></Button>
    </div>
  </form>;
}

function Attendance({ students, absent, change, previous }: {
  students: RosterStudent[]; absent: Set<string>; change: (next: Set<string>) => void; previous?: Lesson;
}) {
  const { text } = useRegister();
  const tiles = useRef<HTMLDivElement>(null);
  const group = useId();
  function moveTile(event: KeyboardEvent, index: number) {
    const buttons = Array.from(tiles.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const columns = buttons.findIndex((button) => button.offsetTop !== buttons[0]?.offsetTop);
    const step = columns < 1 ? buttons.length : columns;
    const offsets: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: step, ArrowUp: -step };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    buttons[Math.max(0, Math.min(buttons.length - 1, index + offsets[event.key]))]?.focus();
  }

  return <>
        <div className="between"><div className="row"><h2 id={group}>{text("Изостанци")}</h2><span className="badge" role="status">{text(`Одсутно: ${absent.size} од ${students.length}`)}</span></div>
          <Button variant="ghost" onClick={() => change(new Set())} disabled={!absent.size}>{text("Сви присутни")}</Button></div>
        {students.length === 0 && <p className="muted">{text("Нема ученика у овом одељењу.")}</p>}
        <div className="student-tiles" ref={tiles} role="group" aria-labelledby={group}>{students.map((student, index) => {
          const selected = absent.has(student.id);
          const name = text(fullName(student));
          const missedPrevious = previous?.absentStudents.some(({ id }) => id === student.id);
          const hint = group + "-" + student.id;
          return <button type="button" className="student-tile" role="checkbox" aria-checked={selected} aria-label={name} aria-describedby={missedPrevious ? hint : undefined} key={student.id} onKeyDown={(event) => moveTile(event, index)}
            onClick={() => {
              const next = new Set(absent);
              if (!next.delete(student.id)) next.add(student.id);
              change(next);
            }}>
            <Avatar name={name} /><span><span className="muted text-xs">{student.rollNo}. </span>{name}
              {selected && <span className="tile-state"><Check size={12} aria-hidden="true" />{text("Означен изостанак")}</span>}
              {missedPrevious && <span id={hint} className={selected ? "sr-only" : "muted block text-xs"}>{text("Изостанак и прошли час")}</span>}</span>
          </button>;
        })}</div>
  </>;
}
