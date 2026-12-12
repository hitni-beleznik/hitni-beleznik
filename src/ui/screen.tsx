"use client";

import { Link, useContentFocus, useRegisterRouter, useRouteParams } from "./navigation";
import { BookOpen, ClipboardList, Download, Settings as SettingsIcon, ShieldCheck, UsersRound } from "lucide-react";
import { calendarDate, type Assignment } from "@/data/types";
import { useMutation, useRegister, useResource, useToday } from "./context";
import { ExportRegister } from "./export";
import { Home } from "./home";
import { LessonScreen } from "./lesson";
import { LessonLog } from "./log";
import { Button, Header, Loading, Notice } from "./primitives";
import { InstallPrompt } from "./pwa";
import { RecoveryBackup } from "./recovery-backup";
import { Roster } from "./roster";
import { href, selectedAssignment } from "./routes";
import { Settings } from "./settings";
import { Setup } from "./setup";
import { StudentScreen } from "./student";

const nav = [
  { path: "/t/log/", title: "Дневник", icon: ClipboardList },
  { path: "/t/roster/", title: "Именик", icon: UsersRound },
  { path: "/t/export/", title: "Извоз", icon: Download },
];

function TopBar({ assignment, assignments, path }: { assignment?: Assignment; assignments: Assignment[]; path: string }) {
  const { text, data, refresh, state } = useRegister();
  const router = useRegisterRouter();
  const mutation = useMutation();
  const script = state?.preferences.script ?? "cyrl";
  const switchPath = path === "/t/student/" ? "/t/roster/" : path;
  return <header className="topbar">
    <div className="wrap topbar-inner">
      <div className="top-actions brand-actions">
        <Link className="brand" href="/t/"><span className="brand-icon"><BookOpen size={19} aria-hidden="true" /></span>{text("Хитни бележник")}</Link>
        {state?.school?.name && <span className="school-name">{text(state.school.name)}</span>}
        {state?.preferences.teacherName && <span className="teacher-name">{text(state.preferences.teacherName)}</span>}
      </div>
      {assignment && <label className="top-context text-sm">
        <span className="sr-only">{text("Одељење и предмет")}</span>
        <select className="input top-select" value={assignment.id} onChange={(event) => router.push(href(switchPath, { a: event.target.value }))}>
          {assignments.map((item) => <option key={item.id} value={item.id}>{text(`${item.classLabel} · ${item.subjectName}`)}</option>)}
        </select>
      </label>}
      <div className="top-actions">
        <Button variant="ghost" disabled={!state || mutation.busy} aria-label={text(script === "cyrl" ? "Пређи на латиницу" : "Пређи на ћирилицу")}
          onClick={() => { void mutation.run(async () => { await data.setPreferences({ script: script === "cyrl" ? "latn" : "cyrl" }); await refresh(); }); }}>
          {script === "cyrl" ? "lat" : "ћир"}
        </Button>
        <Button asChild variant="ghost" className="icon-btn"><Link href="/t/settings/" aria-label={text("Подешавања")}><SettingsIcon size={20} /></Link></Button>
      </div>
    </div>
    {mutation.error && <div className="wrap"><Notice variant="error">{text(mutation.error)}</Notice></div>}
  </header>;
}

export function Screen({ path }: { path: string }) {
  const { text, state, failure, refresh, toast } = useRegister();
  useContentFocus(path);
  const params = useRouteParams();
  const today = useToday();
  const assignments = useResource("assignments", (data) => data.listAssignments());
  const list = assignments?.value ?? [];
  const selected = params.get("a");
  const isContextual = ["/t/lesson/new/", "/t/log/", "/t/roster/", "/t/student/", "/t/export/"].includes(path);
  const assignment = isContextual && state?.school ? selectedAssignment(list, selected) : undefined;
  const rawDate = calendarDate.safeParse(params.get("d"));
  const date = rawDate.success ? rawDate.data : today;

  const loadFailure = (message: string) => <section className="panel stack">
    <Header title={text("Бележник се није учитао")} />
    <Notice variant="error">{text(message)}</Notice>
    <div className="row">
      <RecoveryBackup text={text} />
      <Button onClick={() => { void refresh(); }}>{text("Покушај поново")}</Button>
    </div>
  </section>;
  let content = <Loading />;
  if (failure) content = loadFailure(failure);
  else if (state) {
    if (path === "/t/settings/") content = <Settings />;
    else if (!state.school || path === "/t/setup/") content = <Setup key={state.school?.id ?? "first"} existingSchool={state.school?.name} />;
    else if (assignments?.error) content = loadFailure(assignments.error);
    else if (assignments?.value) {
      if (path === "/" || path === "/t/") content = <Home assignments={list} />;
      else if (!assignment) content = <section className="panel stack">
        <Header title={text("Изаберите одељење и предмет")} />
        {list.map((item) => <Button asChild key={item.id}><Link href={href(path, { ...Object.fromEntries(params), a: item.id })}>
          {text(`${item.classLabel} · ${item.subjectName}`)}
        </Link></Button>)}
        <Button asChild variant="ghost"><Link href="/t/">{text("Моја одељења")}</Link></Button>
      </section>;
      else if (path === "/t/lesson/new/") content = <LessonScreen assignment={assignment} edit={params.get("edit") ?? undefined} initialDate={rawDate.success ? rawDate.data : undefined} />;
      else if (path === "/t/log/") content = <LessonLog assignment={assignment} date={date} />;
      else if (path === "/t/roster/") content = <Roster assignment={assignment} />;
      else if (path === "/t/student/") content = <StudentScreen key={params.get("s")} assignment={assignment} id={params.get("s") ?? ""} tab={params.get("tab") === "absences" ? "absences" : "grades"} />;
      else if (path === "/t/export/") content = <ExportRegister assignment={assignment} />;
    }
  }
  const active = path === "/t/student/" ? "/t/roster/" : path === "/t/lesson/new/" ? "/t/log/" : path;
  return <>
    <a className="skip no-print" href="#content">{text("Пређи на садржај")}</a>
    <TopBar assignment={assignment} assignments={list} path={path} />
    <main className="wrap shell stack">
      <div className="stack no-print">
        <div className="privacy-line"><ShieldCheck size={17} aria-hidden="true" />{text("Подаци су само на овом уређају")}</div>
        {!failure && <InstallPrompt />}
      </div>
      <div className={assignment ? "workspace" : undefined}>
        {assignment && <nav className="sidebar" aria-label={text("Рад у одељењу")}>{nav.map(({ path, title, icon: Icon }) =>
          <Button key={path} asChild variant="ghost"><Link href={href(path, { a: assignment.id })} aria-current={path === active ? "page" : undefined}><Icon size={18} aria-hidden="true" /><span>{text(title)}</span></Link></Button>
        )}</nav>}
        <div id="content" className="min-w-0" tabIndex={-1}>{content}</div>
      </div>
    </main>
    <footer className="footer"><div className="wrap">{text("Независан бесплатан алат отвореног кода. Није званични есДневник.")} <a href="https://github.com/hitni-beleznik/hitni-beleznik" rel="noopener noreferrer">{text("Изворни код")}</a> · <a href="/THIRD-PARTY-NOTICES.txt">{text("Лиценце")}</a></div></footer>
    {toast && <div className="toast" role="status">{text(toast)}</div>}
  </>;
}
