"use client";

import { Link } from "./navigation";
import { ListPlus, Search } from "lucide-react";
import { useState } from "react";
import { fullName, type Assignment } from "@/data/types";
import { averageText, formatDate, useRegister, useResource } from "./context";
import { Avatar, Button, Empty, Header, Loading, Notice } from "./primitives";
import { countLabel } from "./serbian";
import { href } from "./routes";
import { BulkGradeSheet } from "./grade";

export function Roster({ assignment }: { assignment: Assignment }) {
  const { text } = useRegister();
  const resource = useResource(`roster/${assignment.id}`, (data) => data.listStudents(assignment.id));
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("roll");
  const [bulk, setBulk] = useState(false);
  const search = query.trim().toLocaleLowerCase("sr");
  const students = resource?.value?.filter((student) => {
    const name = fullName(student);
    return name.toLocaleLowerCase("sr").includes(search) || text(name).toLocaleLowerCase("sr").includes(search);
  }).sort((a, b) => sort === "average" ? (b.average ?? 0) - (a.average ?? 0) || a.rollNo - b.rollNo : a.rollNo - b.rollNo);

  return <div className="stack">
    <Header title={text("Именик")} detail={text(`${assignment.classLabel} · ${assignment.subjectName}`)}
      actions={<Button variant="primary" onClick={() => setBulk(true)} disabled={!resource?.value?.length}><ListPlus size={18} aria-hidden="true" />{text("Групни унос оцена")}</Button>} />
    {!resource ? <Loading /> : resource.error ? <Notice variant="error">{text(resource.error)}</Notice>
      : !resource.value?.length ? <Empty title={text("Нема ученика у овом одељењу.")}><Button asChild><Link href="/t/setup/">{text("Подеси одељења")}</Link></Button></Empty>
      : <>
        <div className="between">
          <label className="row search-box"><Search size={18} aria-hidden="true" /><input className="input" type="search" aria-label={text("Претрага ученика")} placeholder={text("Претрага ученика")} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <label className="row text-sm">{text("Поређај по")} <select className="input sort-control" value={sort} onChange={(event) => setSort(event.target.value)}><option value="roll">{text("Редном броју")}</option><option value="average">{text("Просеку")}</option></select></label>
        </div>
        {!students?.length ? <Empty title={text("Нема резултата претраге.")}><Button onClick={() => setQuery("")}>{text("Очисти претрагу")}</Button></Empty>
          : <div className="table-frame roster-table"><table>
            <thead><tr><th scope="col">#</th><th scope="col">{text("Ученик")}</th><th scope="col">{text("Просек")}</th><th scope="col" className="roster-extra">{text("Оцене")}</th><th scope="col" className="roster-extra">{text("Изостанци")}</th><th scope="col" className="roster-extra">{text("Последња оцена")}</th></tr></thead>
            <tbody>{students.map((student) => {
              const name = text(fullName(student));
              return <tr key={student.id}>
                <td>{student.rollNo}</td><th scope="row"><Link className="roster-link" href={href("/t/student/", { a: assignment.id, s: student.id })} aria-label={name}><Avatar name={name} /><span>{name}
                  <small className="roster-compact muted">{text(countLabel(student.gradeCount, "grade"))} · {text(countLabel(student.absenceCount, "absence"))}</small></span></Link></th>
                <td className="font-semibold">{averageText(student.average)}</td><td className="roster-extra">{student.gradeCount}</td><td className="roster-extra">{student.absenceCount}</td><td className="roster-extra">{student.lastGradeDate ? formatDate(student.lastGradeDate) : "—"}</td>
              </tr>;
            })}</tbody>
          </table></div>}
      </>}
    {bulk && resource?.value && <BulkGradeSheet assignment={assignment} students={resource.value} close={() => setBulk(false)} />}
  </div>;
}
