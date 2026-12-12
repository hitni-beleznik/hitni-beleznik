"use client";

import { Plus, Upload } from "lucide-react";
import { useRegisterRouter } from "./navigation";
import { useState } from "react";
import { localDate, schoolYear } from "@/data/types";
import { useMutation, useRegister } from "./context";
import { csvRoster, rosterLines } from "./roster-csv";
import { Button, Field, Header, Notice } from "./primitives";

const lines = (value: string) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const fresh = () => ({ label: "", subjects: "", students: "" });

export function Setup({ existingSchool }: { existingSchool?: string }) {
  const { text, data, refresh, notify } = useRegister();
  const router = useRegisterRouter();
  const mutation = useMutation();
  const [step, setStep] = useState(existingSchool === undefined ? 1 : 2);
  const [teacherName, setTeacherName] = useState("");
  const [schoolName, setSchoolName] = useState(existingSchool ?? "");
  const [drafts, setDrafts] = useState([fresh()]);
  const [csvError, setCsvError] = useState("");
  const change = (index: number, patch: Partial<ReturnType<typeof fresh>>) => {
    setDrafts((old) => old.map((entry, i) => index === i ? { ...entry, ...patch } : entry));
  };

  return <div className="stack form-width">
    <Header title={text(existingSchool === undefined ? "Подесите бележник" : "Додајте одељење")} detail={text(step === 1 ? "Корак 1 од 2 · Школа" : "Корак 2 од 2 · Одељења и ученици")} />
    {mutation.error && <Notice variant="error">{text(mutation.error)}</Notice>}
    {csvError && <Notice variant="error">{text(csvError)}</Notice>}
    {step === 1 ? <form className="panel stack" onSubmit={(event) => { event.preventDefault(); setStep(2); }}>
      <Notice variant="warning">{text("Користите само свој уређај или свој профил у прегледачу. Свако ко користи исти профил може да види и мења податке.")}</Notice>
      <Field label={text("Назив школе (необавезно)")}><input className="input" value={schoolName} maxLength={150} onChange={(event) => setSchoolName(event.target.value)} /></Field>
      <Field label={text("Име наставника (необавезно)")}><input className="input" value={teacherName} maxLength={150} onChange={(event) => setTeacherName(event.target.value)} /></Field>
      <div className="row"><Button variant="primary" type="submit">{text("Даље")}</Button></div>
    </form> : <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      void mutation.run(async () => {
        await data.setup({ schoolName, teacherName: teacherName.trim() || undefined, classes: drafts.map(({ label, subjects, students }) => ({ label, subjects: lines(subjects), students: rosterLines(students) })) });
        await refresh();
        notify("Поставке су сачуване.");
        router.replace("/t/");
      });
    }}>
      {drafts.map((draft, index) => <fieldset className="panel stack" key={index}>
        <div className="between"><h2>{text("Одељење")} {index + 1}</h2><span className="badge">{schoolYear(localDate())}</span></div>
        <div className="form-grid">
          <Field label={text("Ознака одељења")}><input className="input" placeholder="IV-3" required maxLength={150} value={draft.label} onChange={(event) => change(index, { label: event.target.value })} /></Field>
          <Field label={text("Предмети")} hint={text("Један предмет по реду.")}><textarea className="input" rows={2} required value={draft.subjects} onChange={(event) => change(index, { subjects: event.target.value })} /></Field>
        </div>
        <Field label={text("Списак ученика")} hint={text("Унесите пуно име сваког ученика у посебан ред. Редни број можете уписати испред имена (нпр. 3. Ива Антић) или га увести из CSV датотеке.")}>
          <textarea className="input" rows={5} required value={draft.students} onChange={(event) => change(index, { students: event.target.value })} />
        </Field>
        <div className="between">
          <label className="btn btn-secondary relative"><Upload size={16} aria-hidden="true" />{text("Увези CSV")}
            <input type="file" accept=".csv,text/csv" className="absolute inset-0 w-full opacity-0 cursor-pointer" aria-label={text("Увези ученике из CSV")}
              onFocus={(event) => event.currentTarget.parentElement?.classList.add("file-focused")}
              onBlur={(event) => event.currentTarget.parentElement?.classList.remove("file-focused")}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setCsvError("");
                try {
                  const names = csvRoster(await file.text());
                  change(index, { students: names.join("\n") });
                } catch { setCsvError("CSV није прочитан. Проверите да ли датотека садржи списак имена."); }
              }} />
          </label>
          <span className="muted text-sm">{rosterLines(draft.students).length} {text("на списку")}</span>
          {drafts.length > 1 && <Button variant="ghost" onClick={() => setDrafts(drafts.filter((_, i) => i !== index))}>{text("Уклони одељење")}</Button>}
        </div>
      </fieldset>)}
      <div className="row">
        <Button type="submit" variant="primary" disabled={mutation.busy} aria-busy={mutation.busy}>{text(mutation.busy ? "Чување…" : "Сачувај поставке")}</Button>
        <Button onClick={() => setDrafts([...drafts, fresh()])}><Plus size={16} aria-hidden="true" />{text("Још једно одељење")}</Button>
        {existingSchool === undefined && <Button variant="ghost" onClick={() => setStep(1)}>{text("Назад")}</Button>}
      </div>
    </form>}
  </div>;
}
