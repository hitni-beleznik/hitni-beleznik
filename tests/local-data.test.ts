import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import Dexie from "dexie";
import v1 from "./fixtures/backup-v1.json";
import { LocalDataLayer, readRecoverableBackups } from "../src/data/local";
import { fullName, newId } from "../src/data/types";

async function classroom() {
  let now = Date.parse("2026-12-14T08:00:00Z");
  const data = new LocalDataLayer(newId(), () => now);
  await data.setup({ schoolName: "", classes: [{ label: "IV-3", subjects: ["Математика", "Музика"], students: ["Ива Антић", "Лука Јовић", "Мина Костић"] }] });
  const [assignment, other] = await data.listAssignments();
  const [student, second] = await data.listStudents(assignment.id);
  const lesson = { id: newId(), assignmentId: assignment.id, date: "2026-12-14", periodNo: 1, isBlock: false, topic: "Разломци", absentStudentIds: [student.id, student.id] };
  const grade = { id: newId(), subjectId: assignment.subjectId, studentId: student.id, value: 3 as const, kind: "oral" as const, date: lesson.date };
  return { data, assignment, other, student, second, lesson, grade, advance: (minutes: number) => { now += minutes * 60_000; } };
}

describe("restore copy", () => {
  it("keeps the clear-all copy when a backup is imported into the emptied notebook", async () => {
    const { data, lesson } = await classroom();
    await data.createLesson(lesson);
    const older = await data.exportBackup();
    await data.createLesson({ ...lesson, id: newId(), periodNo: 2, topic: "Децимални бројеви" });
    await data.clearAll();
    await data.importBackup(JSON.parse(JSON.stringify(older)));
    const status = await data.getBackupStatus();
    expect(status.restore?.counts.lessons).toBe(2);
    await data.undoReplace(status.restore?.id);
    expect((await data.exportBackup()).lessons.filter((row) => !row.deletedAt)).toHaveLength(2);
  });

  it("does not offer an empty notebook as a restore copy", async () => {
    const { data } = await classroom();
    const backup = await data.exportBackup();
    await data.clearAll({ permanent: true });
    await data.importBackup(JSON.parse(JSON.stringify(backup)));
    expect((await data.getBackupStatus()).restore).toBeUndefined();
  });
});

describe("restore copy hardening", () => {
  it("never offers or installs an empty restore copy left by an older build", async () => {
    const { data } = await classroom();
    // Simulate an older build that stored an empty notebook as the undo copy.
    const table = (data as unknown as { snapshots: { put: (row: object) => Promise<unknown> } }).snapshots;
    await table.put({ key: "undo", classes: [], students: [], assignments: [], lessons: [], grades: [], addenda: [], savedAt: new Date(Date.parse("2026-12-14T08:00:00Z")).toISOString(), restoreId: newId() });
    expect((await data.getBackupStatus()).restore).toBeUndefined();
    await expect(data.undoReplace()).rejects.toMatchObject({ code: "missing" });
    expect((await data.listAssignments()).length).toBeGreaterThan(0);
  });
});

describe("emergency download", () => {
  it("offers both the notebook and a live restore copy, labelled by source", async () => {
    const name = newId();
    const now = Date.parse("2026-12-14T08:00:00Z");
    const data = new LocalDataLayer(name, () => now);
    await data.setup({ schoolName: "", classes: [{ label: "IV-3", subjects: ["Математика"], students: ["Ива Антић"] }] });
    const backup = await data.exportBackup();
    await data.clearAll();
    expect((await readRecoverableBackups(name, now)).map(({ source }) => source)).toEqual(["undo"]);
    await data.importBackup(JSON.parse(JSON.stringify(backup)));
    expect((await readRecoverableBackups(name, now)).map(({ source }) => source)).toEqual(["local", "undo"]);
    expect(await readRecoverableBackups(name, now + 8 * 86_400_000)).toHaveLength(1);
  });
});

describe("damaged snapshots", () => {
  it("keeps a restore copy that lost its school but still holds pupils", async () => {
    const name = newId();
    const now = Date.parse("2026-12-14T08:00:00Z");
    const data = new LocalDataLayer(name, () => now);
    await data.setup({ schoolName: "", classes: [{ label: "IV-3", subjects: ["Математика"], students: ["Ива Антић"] }] });
    const table = (data as unknown as { snapshots: { put: (row: object) => Promise<unknown> } }).snapshots;
    await table.put({ key: "undo", classes: [], students: [{ id: newId(), name: "Лука Јовић" }], assignments: [], lessons: [], grades: [], addenda: [], savedAt: new Date(now).toISOString(), restoreId: newId() });
    await data.getBackupStatus();
    const found = await readRecoverableBackups(name, now);
    expect(found.map(({ source }) => source)).toEqual(["local", "undo"]);
    expect(found[1].data.students).toHaveLength(1);
  });
});

describe("restore copy integrity", () => {
  it("does not offer or install a copy whose assignments point at missing subjects", async () => {
    const { data } = await classroom();
    const broken = await data.exportBackup();
    const table = (data as unknown as { snapshots: { put: (row: object) => Promise<unknown> } }).snapshots;
    await table.put({ ...broken, subjects: [], key: "undo", savedAt: new Date(Date.parse("2026-12-14T08:00:00Z")).toISOString(), restoreId: newId() });
    expect((await data.getBackupStatus()).restore).toBeUndefined();
    await expect(data.undoReplace()).rejects.toMatchObject({ code: "missing" });
    expect((await data.listAssignments()).length).toBeGreaterThan(0);
  });

  it("does not let a notebook with broken references push out a usable restore copy", async () => {
    const { data, lesson } = await classroom();
    await data.createLesson(lesson);
    await data.clearAll();
    const good = (await data.getBackupStatus()).restore;
    expect(good?.counts.lessons).toBe(1);
    const table = (data as unknown as { snapshots: { put: (row: object) => Promise<unknown>; get: (key: string) => Promise<Record<string, unknown>> } }).snapshots;
    const copy = await table.get("undo");
    await table.put({ ...copy, key: "local", subjects: [], savedAt: undefined, restoreId: undefined });
    await data.clearAll();
    const after = (await data.getBackupStatus()).restore;
    expect(after?.id).toBe(good?.id);
  });

  it("keeps a snapshot that holds only subjects for the emergency download", async () => {
    const name = newId();
    const now = Date.parse("2026-12-14T08:00:00Z");
    const data = new LocalDataLayer(name, () => now);
    await data.setup({ schoolName: "", classes: [{ label: "IV-3", subjects: ["Математика"], students: ["Ива Антић"] }] });
    const backup = await data.exportBackup();
    const table = (data as unknown as { snapshots: { put: (row: object) => Promise<unknown> } }).snapshots;
    await table.put({ key: "undo", subjects: backup.subjects, savedAt: new Date(now).toISOString(), restoreId: newId() });
    await data.getBackupStatus();
    expect((await readRecoverableBackups(name, now)).map(({ source }) => source)).toEqual(["local", "undo"]);
  });
});

describe("local register", () => {
  it("writes one absence per student and retries the same lesson UUID safely", async () => {
    const { data, lesson, assignment, student } = await classroom();
    await data.createLesson(lesson);
    await data.createLesson(lesson);
    expect(await data.listLessons(assignment.classId)).toHaveLength(1);
    expect((await data.getStudentCard(student.id, assignment.subjectId))?.absences).toHaveLength(1);
  });

  it("serializes concurrent writes to the same class slot across subjects", async () => {
    const { data, lesson, other } = await classroom();
    const results = await Promise.allSettled([data.createLesson(lesson), data.createLesson({ ...lesson, id: newId(), assignmentId: other.id })]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("locks both lessons and grades at 30 minutes from creation", async () => {
    const { data, lesson, grade, advance } = await classroom();
    await data.createLesson(lesson);
    await data.addGrade(grade);
    advance(29);
    await data.updateLessonAbsences(lesson.id, []);
    advance(1);
    await expect(data.updateLesson(lesson.id, { topic: "Нова тема" })).rejects.toMatchObject({ code: "locked" });
    await expect(data.updateLessonAbsences(lesson.id, [])).rejects.toMatchObject({ code: "locked" });
    await expect(data.deleteLesson(lesson.id)).rejects.toMatchObject({ code: "locked" });
    await expect(data.deleteGrade(grade.id)).rejects.toMatchObject({ code: "locked" });
    await expect(data.correctGrade(grade.id, { id: newId(), value: 5, date: grade.date })).resolves.toMatchObject({ correctsGradeId: grade.id, value: 5 });
  });

  it("retains corrected grades, counts them by default, and blocks branching corrections", async () => {
    const { data, assignment, grade } = await classroom();
    await data.addGrade(grade);
    const correction = { id: newId(), value: 5 as const, date: grade.date };
    await data.correctGrade(grade.id, correction);
    expect((await data.getStudentCard(grade.studentId, grade.subjectId))?.grades.find(({ id }) => id === grade.id)?.isSuperseded).toBe(true);
    expect((await data.listStudents(assignment.id))[0].average).toBe(4);
    await data.setPreferences({ correctedGradeCounts: false });
    expect((await data.listStudents(assignment.id))[0].average).toBe(5);
    await expect(data.correctGrade(grade.id, { ...correction, id: newId() })).rejects.toMatchObject({ code: "corrected" });
  });

  it("keeps soft deletes in a restorable backup and frees the lesson slot", async () => {
    const { data, lesson, grade, assignment } = await classroom();
    await data.createLesson(lesson);
    await data.addGrade(grade);
    await data.deleteLesson(lesson.id);
    await data.deleteGrade(grade.id, "Duplicate");
    expect(await data.listLessons(assignment.classId)).toEqual([]);
    const backup = await data.exportBackup();
    expect(backup.lessons[0].deletedAt).toBeTruthy();
    expect(backup.grades[0].deleteReason).toBe("Duplicate");
    await data.clearAll();
    await data.importBackup(JSON.parse(JSON.stringify(backup)));
    await data.createLesson({ ...lesson, id: newId() });
    expect((await data.exportBackup()).lessons).toHaveLength(2);
  });

  it("keeps existing records when backup validation or a bulk write fails", async () => {
    const { data, grade } = await classroom();
    const original = await data.exportBackup();
    await expect(data.importBackup({ ...original, assignments: [] })).rejects.toMatchObject({ code: "backup" });
    await expect(data.addGradesBulk({ subjectId: grade.subjectId, kind: "written", date: grade.date,
      rows: [{ id: grade.id, studentId: grade.studentId, value: 4 }, { id: newId(), studentId: newId(), value: 5 }] })).rejects.toMatchObject({ code: "missing" });
    expect(await data.exportBackup()).toEqual(original);
  });

  it("rotates alphabetical monitors and shares a weekly override across subjects", async () => {
    const { data, assignment, other, second, student, lesson } = await classroom();
    const first = await data.getMonitors(assignment.id, "2026-12-14");
    const weekly = await data.getMonitors(assignment.id, "2026-12-21");
    expect(first).toHaveLength(2);
    expect(weekly).not.toEqual(first);
    await data.createLesson({ ...lesson, monitors: [second.id, student.id] });
    expect(await data.getMonitors(other.id, "2026-12-15")).toEqual([second.id, student.id]);
  });
});

it("allows a different group in the same slot and rejects a repeat within a group", async () => {
  const { data, lesson, other } = await classroom();
  const backup = await data.exportBackup();
  const groupId = newId();
  backup.assignments[1].groupId = groupId;
  await data.importBackup(backup);
  await data.createLesson(lesson);
  await expect(data.createLesson({ ...lesson, id: newId(), assignmentId: other.id })).resolves.toMatchObject({ groupId });
  await expect(data.createLesson({ ...lesson, id: newId(), assignmentId: other.id })).rejects.toMatchObject({ code: "slot" });
});

it("retains the absence UUID when an absence is removed and marked again", async () => {
  const { data, lesson, student } = await classroom();
  await data.createLesson(lesson);
  const initial = (await data.exportBackup()).absences[0];
  await data.updateLessonAbsences(lesson.id, []);
  expect((await data.exportBackup()).absences[0].deletedAt).toBeTruthy();
  await data.updateLessonAbsences(lesson.id, [student.id, student.id]);
  expect((await data.exportBackup()).absences).toEqual([expect.objectContaining({ id: initial.id, deletedAt: undefined })]);
});

it("recomputes the weekly monitor pair when moving a lesson to a different week", async () => {
  const { data, assignment, lesson } = await classroom();
  const created = await data.createLesson(lesson);
  const date = "2026-12-21";
  const expected = await data.getMonitors(assignment.id, date);
  expect(expected).not.toEqual(created.monitors);
  await expect(data.updateLesson(lesson.id, { date })).resolves.toMatchObject({ monitors: expected });
});

it("keeps typed roster order and names while supporting explicit CSV roll numbers", async () => {
  const data = new LocalDataLayer(newId());
  await data.setup({ schoolName: "", classes: [
    { label: "V-1", subjects: ["Математика"], students: ["  Јовић  Лука ", "Антић Ива"] },
    { label: "V-2", subjects: ["Математика"], students: [{ name: "Перић Мина", rollNo: 8 }, { name: "Антић Ива", rollNo: 2 }] },
  ] });
  const [a, b] = await data.listAssignments();
  expect((await data.listStudents(a.id)).map((row) => [row.rollNo, fullName(row)])).toEqual([[1, "Јовић Лука"], [2, "Антић Ива"]]);
  expect((await data.listStudents(b.id)).map((row) => [row.rollNo, fullName(row)])).toEqual([[2, "Антић Ива"], [8, "Перић Мина"]]);
});

it("edits class details without changing links to existing records", async () => {
  const { data, assignment, student, grade } = await classroom();
  await data.addGrade(grade);
  await data.renameClass(assignment.classId, "V-3");
  await data.renameStudent(assignment.classId, student.id, "Антић Ива");
  await data.addStudent(assignment.classId, "  Алекса  Перић  ");
  expect((await data.exportBackup()).enrollments.at(-1)?.enrolledOn).toBe(grade.date);
  await data.addSubject(assignment.classId, "Географија");
  const assignments = await data.listAssignments();
  expect(assignments[0]).toMatchObject({ id: assignment.id, classLabel: "V-3" });
  expect(assignments.at(-1)).toMatchObject({ subjectName: "Географија", classLabel: "V-3" });
  const students = await data.listStudents(assignment.id);
  expect(students[0]).toMatchObject({ id: student.id, name: "Антић Ива", rollNo: 1, gradeCount: 1 });
  expect(students.at(-1)).toMatchObject({ name: "Алекса Перић", rollNo: 4 });
  await expect(data.addSubject(assignment.classId, "географија")).rejects.toMatchObject({ code: "duplicate" });
});

it("can correct again after deletion and restore that grade history from backup", async () => {
  const { data, grade } = await classroom();
  await data.addGrade(grade);
  const old = await data.correctGrade(grade.id, { id: newId(), date: grade.date, value: 2 });
  await data.deleteGrade(old.id);
  const fresh = await data.correctGrade(grade.id, { id: newId(), date: grade.date, value: 4 });
  await data.importBackup(await data.exportBackup());
  expect((await data.getStudentCard(grade.studentId, grade.subjectId))?.grades.map(({ id }) => id)).toEqual([grade.id, fresh.id]);
});

it("keeps a locked correction chain and voids it without restoring earlier grades", async () => {
  const { data, assignment, grade, advance } = await classroom();
  await data.addGrade(grade);
  advance(30);
  const first = await data.correctGrade(grade.id, { id: newId(), date: grade.date, value: 2 });
  advance(30);
  const end = await data.correctGrade(first.id, { id: newId(), date: grade.date, value: 5 });
  expect((await data.listStudents(assignment.id))[0]).toMatchObject({ gradeCount: 3, average: 10 / 3 });
  await data.setPreferences({ correctedGradeCounts: false });
  expect((await data.listStudents(assignment.id))[0].average).toBe(5);
  await expect(data.voidGrade(end.id, "Погрешан ученик")).rejects.toMatchObject({ code: "invalid" });
  advance(30);
  await expect(data.voidGrade(first.id, "Погрешан ученик")).rejects.toMatchObject({ code: "corrected" });
  await expect(data.voidGrade(end.id, "   ")).rejects.toMatchObject({ code: "invalid" });
  await data.voidGrade(end.id, " Погрешан ученик ");
  await data.voidGrade(end.id, "Погрешан ученик");
  await data.importBackup(await data.exportBackup());
  expect((await data.listStudents(assignment.id))[0]).toMatchObject({ gradeCount: 0, average: null });
  const result = await data.getRegisterExport(assignment.id);
  const deletedAt = "2026-12-14T09:30:00.000Z";
  expect(result.grades).toMatchObject([
    { grade: { id: grade.id, deletedAt, isSuperseded: true } },
    { grade: { id: first.id, deletedAt, isSuperseded: true }, correctedFrom: { id: grade.id } },
    { grade: { id: end.id, deletedAt, voided: true, deleteReason: "Погрешан ученик" }, correctedFrom: { id: first.id } },
  ]);
});

it("rejects a cycle in a backup's grade correction chain", async () => {
  const { data, grade } = await classroom();
  await data.addGrade(grade);
  const first = await data.correctGrade(grade.id, { id: newId(), date: grade.date, value: 2 });
  const backup = await data.exportBackup();
  backup.grades[0].correctsGradeId = first.id;
  await expect(data.importBackup(backup)).rejects.toMatchObject({ code: "backup" });
});

it("accepts a backup from a clock up to 48 hours ahead", async () => {
  const { data, grade } = await classroom();
  await data.addGrade(grade);
  const backup = await data.exportBackup();
  backup.grades[0].createdAt = "2026-12-16T08:00:00.000Z";
  await data.importBackup(backup);
  backup.grades[0].createdAt = "2026-12-16T08:00:00.001Z";
  await expect(data.importBackup(backup)).rejects.toMatchObject({ code: "backup-time" });
});

it("keeps the first weekly monitor suggestion when the roster changes", async () => {
  const { data, assignment, other, lesson } = await classroom();
  const first = await data.getMonitors(assignment.id, lesson.date);
  await data.addStudent(assignment.classId, "Алекса Алексић");
  expect(await data.getMonitors(other.id, "2026-12-15")).toEqual(first);
  expect((await data.exportBackup()).monitors).toMatchObject([{ week: lesson.date, students: first }]);
});

it("reserves both block periods across subjects and releases them on deletion", async () => {
  const { data, lesson, other } = await classroom();
  await data.createLesson({ ...lesson, isBlock: true });
  const second = { ...lesson, assignmentId: other.id, id: newId(), periodNo: lesson.periodNo + 1 };
  await expect(data.createLesson(second)).rejects.toMatchObject({ code: "slot" });
  await expect(data.updateLesson(lesson.id, { periodNo: 12 })).rejects.toMatchObject({ code: "block-period" });
  await data.deleteLesson(lesson.id);
  await data.createLesson(second);
  expect((await data.exportBackup()).lessons[0]).not.toHaveProperty("legacySingleSlot");
  await expect(data.createLesson({ ...lesson, id: newId(), isBlock: true })).rejects.toMatchObject({ code: "slot" });
});

it("appends dated notes and absence changes after the lock while keeping the original", async () => {
  const { data, lesson, student, second, assignment, advance } = await classroom();
  await data.createLesson(lesson);
  const input = { id: newId(), note: "Провера изостанака", added: [second.id], removed: [student.id] };
  await expect(data.addLessonAddendum(lesson.id, input)).rejects.toMatchObject({ code: "invalid" });
  advance(30);
  await expect(data.addLessonAddendum(lesson.id, { ...input, added: [newId()] })).rejects.toMatchObject({ code: "missing" });
  await expect(data.addLessonAddendum(lesson.id, { ...input, added: [student.id] })).rejects.toMatchObject({ code: "invalid" });
  await data.addLessonAddendum(lesson.id, input);
  await data.addLessonAddendum(lesson.id, input);
  await data.addLessonAddendum(lesson.id, { id: newId(), note: "Накнадна напомена", added: [], removed: [] });
  const backup = await data.exportBackup();
  expect(backup.absences).toMatchObject([{ studentId: student.id }]);
  expect(backup.absences).toHaveLength(1);
  expect(backup.absences[0].deletedAt).toBeUndefined();
  await data.importBackup(backup);
  const [row] = (await data.getRegisterExport(assignment.id)).lessons;
  expect(row.absentStudents.map(({ id }) => id)).toEqual([second.id]);
  expect(row.originalAbsentStudents.map(({ id }) => id)).toEqual([student.id]);
  expect(row.addenda).toEqual([
    expect.objectContaining({ ...input, createdAt: "2026-12-14T08:30:00.000Z" }),
    expect.objectContaining({ note: "Накнадна напомена" }),
  ]);
  expect((await data.getStudentCard(student.id, assignment.subjectId))?.absences).toHaveLength(0);
  expect((await data.getStudentCard(second.id, assignment.subjectId))?.absences).toHaveLength(1);
});

it.each(["roll", "assignment", "future", "version", "shape"])("rejects malformed backup (%s) before replacing any data", async (defect) => {
  const { data, grade } = await classroom();
  await data.addGrade(grade);
  const original = await data.exportBackup();
  const invalid = structuredClone(original);
  if (defect === "roll") invalid.enrollments[1].rollNo = invalid.enrollments[0].rollNo;
  if (defect === "assignment") invalid.assignments.push({ ...invalid.assignments[0], id: newId() });
  if (defect === "future") invalid.grades[0].createdAt = "2026-12-17T00:00:00.000Z";
  const input = defect === "version" ? { ...invalid, version: 99 } : defect === "shape" ? [] : invalid;
  await expect(data.importBackup(input)).rejects.toMatchObject({ code: defect === "future" ? "backup-time" : "backup" });
  expect(await data.exportBackup()).toEqual(original);
  expect((await data.getBackupStatus()).canUndo).toBe(false);
});

it("migrates a v1 backup file and an installed v1 database", async () => {
  const name = newId();
  const db = new Dexie(name);
  db.version(1).stores({ snapshots: "key" });
  await db.table("snapshots").put({ ...v1, key: "local" });
  db.close();
  const installed = new LocalDataLayer(name);
  const imported = new LocalDataLayer(newId());
  await imported.importBackup(v1);
  for (const data of [installed, imported]) {
    expect((await data.exportBackup()).version).toBe(2);
    expect(await data.listStudents(v1.assignments[0].id)).toMatchObject([{ name: "Ива Антић", rollNo: 3 }]);
  }
});

it("swaps restore snapshots with later records and never overwrites a copy on an empty clear", async () => {
  const { data, grade } = await classroom();
  await data.addGrade(grade);
  const before = await data.exportBackup();
  await data.importBackup(v1);
  const imported = await data.exportBackup();
  await data.addGrade({ ...grade, id: newId(), studentId: imported.students[0].id, subjectId: imported.subjects[0].id });
  const later = await data.exportBackup();
  expect((await data.getBackupStatus()).restore).toMatchObject({
    savedAt: "2026-12-14T08:00:00.000Z", counts: { classes: 1, students: 3, lessons: 0, grades: 1 },
  });
  await data.undoReplace();
  expect(await data.exportBackup()).toEqual(before);
  await data.undoReplace();
  expect(await data.exportBackup()).toEqual(later);
  await data.clearAll();
  const status = await data.getBackupStatus();
  await data.setPreferences({ script: "latn" });
  await data.clearAll();
  expect(await data.getSchool()).toBeUndefined();
  expect((await data.getBackupStatus()).restore).toEqual(status.restore);
  await data.undoReplace();
  expect(await data.exportBackup()).toEqual(later);
});

it("rejects a swap when the restore copy changed after confirmation opened", async () => {
  const { data } = await classroom();
  await data.importBackup(v1);
  const oldId = (await data.getBackupStatus()).restore?.id;
  expect(oldId).toBeTruthy();
  await data.clearAll();
  await expect(data.undoReplace(oldId)).rejects.toMatchObject({ code: "restore-changed" });
  expect(await data.getSchool()).toBeUndefined();
  expect((await data.getBackupStatus()).restore?.id).not.toBe(oldId);
});

it("expires the restore copy after seven days and permanently clears both snapshots", async () => {
  const { data, advance } = await classroom();
  await data.clearAll();
  advance(7 * 24 * 60 - 1);
  expect((await data.getBackupStatus()).canUndo).toBe(true);
  advance(1);
  await expect(data.undoReplace()).rejects.toMatchObject({ code: "missing" });
  expect((await data.getBackupStatus()).canUndo).toBe(false);
  await data.importBackup(v1);
  await data.clearAll();
  expect((await data.getBackupStatus()).canUndo).toBe(true);
  await data.clearAll({ permanent: true });
  expect(await data.getSchool()).toBeUndefined();
  expect((await data.getBackupStatus()).canUndo).toBe(false);
  await expect(data.undoReplace()).rejects.toMatchObject({ code: "missing" });
});

it("normalizes v1 snapshots written after upgrade on both read and write", async () => {
  const name = newId();
  const data = new LocalDataLayer(name);
  await data.getSchool();
  const oldTab = new Dexie(name);
  oldTab.version(2).stores({ snapshots: "key" });
  const snapshots = oldTab.table("snapshots");
  const writeLegacy = () => snapshots.put({ ...v1, key: "local", lastBackupAt: "2026-12-14T08:00:00.000Z" });
  await writeLegacy();
  expect(await data.listStudents(v1.assignments[0].id)).toMatchObject([{ name: "Ива Антић" }]);
  expect((await data.exportBackup()).version).toBe(2);
  await writeLegacy();
  await data.setPreferences({ theme: "dark" });
  expect(await snapshots.get("local")).toMatchObject({
    version: 2, addenda: [], students: [{ name: "Ива Антић" }],
    preferences: { theme: "dark" }, lastBackupAt: "2026-12-14T08:00:00.000Z",
  });
  const mixed = await snapshots.get("local");
  await snapshots.put({ ...mixed, students: v1.students });
  expect(await data.listStudents(v1.assignments[0].id)).toMatchObject([{ name: "Ива Антић" }]);
  oldTab.close();
});

it("reminds after ten new records or seven days and records the last download time", async () => {
  const { data, grade, advance } = await classroom();
  for (let count = 0; count < 10; count++) await data.addGrade({ ...grade, id: newId() });
  expect((await data.getBackupStatus()).reminder).toBe(true);
  const lastBackupAt = "2026-12-14T08:00:00.000Z";
  await data.markBackupDownloaded(lastBackupAt);
  expect(await data.getBackupStatus()).toMatchObject({ reminder: false, lastBackupAt });
  advance(7 * 24 * 60);
  expect(await data.getBackupStatus()).toMatchObject({ reminder: true, lastBackupAt });
});

it("keeps a legacy block and its existing neighboring lesson during migration", async () => {
  const { data, lesson, other } = await classroom();
  const first = await data.createLesson(lesson);
  const second = await data.createLesson({ ...lesson, id: newId(), assignmentId: other.id, periodNo: lesson.periodNo + 1 });
  const backup = await data.exportBackup();
  const legacy = { ...backup, version: 1, students: backup.students.map(({ name, ...row }) => ({ ...row, firstName: name, lastName: "" })),
    lessons: backup.lessons.map((row) => row.id === first.id ? { ...row, isBlock: true } : row) };
  await data.importBackup(legacy);
  const migrated = await data.exportBackup();
  expect(migrated.lessons).toMatchObject([{ id: first.id, isBlock: true, legacySingleSlot: true }, { id: second.id }]);
  await expect(data.importBackup(migrated)).resolves.toBeUndefined();
});

it("can download a damaged snapshot as raw JSON for emergency recovery", async () => {
  const name = newId();
  const db = new Dexie(name);
  db.version(2).stores({ snapshots: "key" });
  await db.table("snapshots").put({ ...v1, key: "local", version: 2, preferences: null, extraRecoveryData: "raw entry" });
  db.close();
  const data = new LocalDataLayer(name);
  expect(await data.exportBackup()).toMatchObject({ version: 2, extraRecoveryData: "raw entry" });
  expect(await data.exportBackup()).not.toHaveProperty("key");
  expect(await data.exportRawBackup()).toMatchObject({ extraRecoveryData: "raw entry", preferences: null });
  await expect(data.getPreferences()).rejects.toMatchObject({ code: "backup" });
});
