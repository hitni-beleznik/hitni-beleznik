"use client";

import { Download, ShieldCheck, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { RegisterError, type Preferences, type RestoreSummary } from "@/data/types";
import { useClock, useMutation, useRegister } from "./context";
import { backupDate, useBackupDownload, useBackupStatus } from "./backup";
import { asLocalTime } from "./lesson-history";
import { ClassSettings } from "./class-settings";
import { Button, Confirm, Field, Header, Notice } from "./primitives";
import { RecoveryBackup } from "./recovery-backup";

export function Settings() {
  const { text, data, refresh, notify, state } = useRegister();
  const status = useBackupStatus();
  const backup = useBackupDownload();
  const now = useClock();
  const restore = status?.value?.restore;
  const available = !status?.updating && restore && now < restore.expiresAt ? restore : undefined;
  const mutation = useMutation();
  const [dialog, setDialog] = useState<"import" | "clear" | "permanent" | "undo">();
  const [confirmation, setConfirmation] = useState("");
  const [file, setFile] = useState<File>();
  const [swapCopy, setSwapCopy] = useState<RestoreSummary>();
  if (!state) return null;
  const theme = state.preferences.theme;
  const confirmationWord = text("ОБРИШИ");
  const summary = ({ counts }: RestoreSummary) => `Одељења: ${counts.classes} · Ученици: ${counts.students} · Часови: ${counts.lessons} · Оцене: ${counts.grades}`;
  const copyDate = ({ savedAt }: RestoreSummary) => `Копија за враћање од ${asLocalTime(savedAt)}`;
  const description = {
    clear: "Брисање уклања све записе и подешавања из бележника. Копија за враћање доступна је седам дана.",
    permanent: "Трајно се бришу сви локални записи, подешавања и копија за враћање. Преузете датотеке остају на уређају.",
    import: "Увоз замењује тренутне записе и подешавања садржајем из изабране датотеке.",
    undo: `Копија постаје текуће стање. Текући садржај, са свим новим уносима, постаје копија за враћање. ${swapCopy ? copyDate(swapCopy) + ". " + summary(swapCopy) : ""}`,
  };
  const titles = { clear: "Обриши све локалне податке", permanent: "Трајно обриши и копију за враћање", import: "Замени садржај бележника", undo: "Замени текуће стање копијом" };
  const actions = { clear: "Обриши податке", permanent: "Трајно обриши податке", import: "Замени податке", undo: "Замени стања" };
  const open = (next: "clear" | "permanent" | "undo") => {
    mutation.setError("");
    setConfirmation("");
    if (next === "undo") setSwapCopy(available);
    setDialog(next);
  };
  const blocked = dialog !== "import" && (confirmation.trim() !== confirmationWord || (dialog === "undo" && (!available || swapCopy?.id !== available.id)));
  const change = (patch: Partial<Preferences>) => { void mutation.run(async () => { await data.setPreferences(patch); await refresh(); }); };

  return <div className="stack form-width">
    <Header title={text("Подешавања")} />
    {mutation.error && !dialog && <Notice variant="error">{text(mutation.error)}</Notice>}
    <section className="panel stack">
      <h2>{text("Приказ и оцене")}</h2>
      <form className="stack" key={state.preferences.teacherName ?? ""} onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("teacherName");
        change({ teacherName: String(value ?? "").trim() || undefined });
      }}>
        <Field label={text("Име наставника (необавезно)")}><input name="teacherName" className="input" maxLength={150} defaultValue={state.preferences.teacherName ?? ""} /></Field>
        <div className="row"><Button type="submit" disabled={mutation.busy}>{text("Сачувај име наставника")}</Button></div>
      </form>
      <Field label={text("Тема")}><select className="input" value={theme} disabled={mutation.busy} onChange={(event) => change({ theme: event.target.value as Preferences["theme"] })}>
        <option value="system">{text("Као на уређају")}</option><option value="light">{text("Светла")}</option><option value="dark">{text("Тамна")}</option>
      </select></Field>
      <label className="check"><input type="checkbox" checked={state.preferences.correctedGradeCounts} disabled={mutation.busy} onChange={(event) => change({ correctedGradeCounts: event.target.checked })} />
        {text("Рачунај и првобитну оцену после исправке")}</label>
    </section>
    <section className="panel stack">
      <h2 className="row"><ShieldCheck size={20} aria-hidden="true" />{text("Подаци на уређају")}</h2>
      <p className="muted text-sm">{text("Резервна копија обухвата цео бележник, укључујући обрисане записе. Чувајте датотеку на сигурном месту.")}</p>
      <p className="muted text-sm">{text(backupDate(status?.value?.lastBackupAt))}</p>
      <details className="stack">
        <summary className="text-sm">{text("Хитно преузимање сирових података")}</summary>
        <p className="muted text-sm">{text("Ако бележник или копија за враћање изгледају оштећено, преузмите податке онако како су сачувани у прегледачу, без провере.")}</p>
        <div className="row"><RecoveryBackup text={text} buttonLabel="Преузми сирове податке" /></div>
      </details>
      {backup.error && <Notice variant="error">{text(backup.error)}</Notice>}
      <div className="row">
        <Button onClick={backup.save} disabled={backup.busy || mutation.busy}><Download size={18} aria-hidden="true" />{text("Преузми резервну копију")}</Button>
        <label className="btn btn-secondary relative"><Upload size={18} aria-hidden="true" />{text("Увези резервну копију")}
          <input type="file" accept=".json,application/json" className="absolute inset-0 w-full opacity-0 cursor-pointer" aria-label={text("Увези резервну копију")}
            disabled={mutation.busy}
            onFocus={(event) => event.currentTarget.parentElement?.classList.add("file-focused")}
            onBlur={(event) => event.currentTarget.parentElement?.classList.remove("file-focused")}
            onChange={(event) => {
              const selected = event.target.files?.[0];
              event.target.value = "";
              if (selected) { setFile(selected); mutation.setError(""); setDialog("import"); }
            }} />
        </label>
      </div>
      <div className="row">
        <Button variant="danger" onClick={() => open("clear")} disabled={mutation.busy}><Trash2 size={18} aria-hidden="true" />{text(titles.clear)}</Button>
        <Button variant="danger" onClick={() => open("permanent")} disabled={mutation.busy}>{text(titles.permanent)}</Button>
      </div>
      {available && <div className="stack gap-2">
        <p className="muted text-sm">{text(copyDate(available))}</p>
        <p className="muted text-sm">{text(summary(available))}</p>
        <div className="row"><Button onClick={() => open("undo")} disabled={mutation.busy}>{text(titles.undo)}</Button></div>
      </div>}
    </section>
    {state.school && <ClassSettings />}
    {dialog && <Confirm
      title={text(titles[dialog])} description={text(description[dialog])} action={text(actions[dialog])}
      busy={mutation.busy} error={mutation.error} blocked={blocked}
      close={() => { setDialog(undefined); mutation.setError(""); }}
      onConfirm={() => { void mutation.run(async () => {
        if (blocked) return;
        if (dialog === "clear" || dialog === "permanent") {
          await data.clearAll({ permanent: dialog === "permanent" });
          if (dialog === "permanent") {
            try { localStorage.removeItem("hitni-visits"); localStorage.removeItem("hitni-install-hidden"); } catch { /* Storage may be disabled. */ }
          }
        } else if (dialog === "undo") await data.undoReplace(swapCopy?.id);
        else {
          let input: unknown;
          try { input = JSON.parse(await file!.text()); } catch { throw new RegisterError("backup"); }
          await data.importBackup(input);
        }
        await refresh();
        setDialog(undefined);
        notify({ clear: "Подаци су обрисани.", permanent: "Подаци и копија за враћање су трајно обрисани.", import: "Резервна копија је увезена.", undo: "Текуће стање и копија су замењени." }[dialog]);
      }); }}>
        {dialog !== "import" && <Field label={text("Укуцајте ") + confirmationWord}>
          <input className="input" value={confirmation} autoComplete="off" onChange={(event) => setConfirmation(event.target.value)} />
        </Field>}
      </Confirm>}
  </div>;
}
