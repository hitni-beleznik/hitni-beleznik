import Dexie, { type Table } from "dexie";
import type { z } from "zod";
import {
  addDays, addendumInputSchema, backupSchema, bulkSchema, calendarDate, correctionSchema, gradeInputSchema, isLocked, lessonFields,
  label, lessonInputSchema, localDate, newId, RegisterError, schoolYear, setupSchema, studentName, weekOf,
  type AddendumInput, type Assignment, type Backup, type BackupStatus, type BulkGradeInput, type CorrectionInput, type DataLayer, type Grade,
  type GradeInput, type Lesson, type LessonInput, type LessonUpdate, type Preferences, type RegisterExport,
  type RestoreSummary, type RosterStudent, type SetupInput, type Student,
} from "./types";
import { active, byId, currentAbsences, lessonSlots, originalAbsences, readStoredBackup, validAddendum, validateBackup } from "./backup";

type AssignmentRow = Backup["assignments"][number];
type LessonRow = Backup["lessons"][number];
type GradeRow = Backup["grades"][number];

const collator = new Intl.Collator("sr");
const dedupe = <T>(values: T[]) => [...new Set(values)];
const need = <T>(row: T | undefined): T => {
  if (row === undefined) throw new RegisterError("missing");
  return row;
};
const parse = <T>(schema: z.ZodType<T>, input: unknown): T => {
  const result = schema.safeParse(input);
  if (!result.success) throw new RegisterError("invalid");
  return result.data;
};

function empty(): Backup {
  return { version: 2, preferences: { script: "cyrl", theme: "system", correctedGradeCounts: true },
    classes: [], subjects: [], students: [], enrollments: [], assignments: [], lessons: [], addenda: [], absences: [], grades: [], monitors: [] };
}

function assignmentView(data: Backup, row: AssignmentRow): Assignment {
  const schoolClass = need(byId(data.classes, row.classId));
  return { ...row, classLabel: schoolClass.label, year: schoolClass.year, subjectName: need(byId(data.subjects, row.subjectId)).name };
}

function lessonView(data: Backup, row: LessonRow): Lesson {
  const assignment = assignmentView(data, need(byId(data.assignments, row.assignmentId)));
  const students = (ids: Iterable<string>) => [...ids].map((id) => need(byId(data.students, id)));
  return { ...row, subjectName: assignment.subjectName,
    absentStudents: students(currentAbsences(data, row.id)), originalAbsentStudents: students(originalAbsences(data, row.id)),
    addenda: data.addenda.filter(({ lessonId }) => lessonId === row.id).map((entry) => ({
      ...entry, addedStudents: students(entry.added), removedStudents: students(entry.removed),
    })),
  };
}

function lessonOrder(a: LessonRow, b: LessonRow) {
  return a.date.localeCompare(b.date) || a.periodNo - b.periodNo;
}

function gradesFor(data: Backup, studentId: string, subjectId: string): Grade[] {
  const rows = active(data.grades).filter((row) => row.studentId === studentId && row.subjectId === subjectId);
  const superseded = new Set(rows.map(({ correctsGradeId }) => correctsGradeId));
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((row) => ({ ...row, isSuperseded: superseded.has(row.id) }));
}

function roster(data: Backup, assignment: AssignmentRow): RosterStudent[] {
  const attendance = active(data.lessons).filter((row) => row.assignmentId === assignment.id).map(({ id }) => currentAbsences(data, id));
  return data.enrollments.filter(({ classId }) => classId === assignment.classId).map((enrollment) => {
    const student = need(byId(data.students, enrollment.studentId));
    const grades = gradesFor(data, student.id, assignment.subjectId);
    const counted = grades.filter((grade) => data.preferences.correctedGradeCounts || !grade.isSuperseded);
    const absenceCount = attendance.filter((ids) => ids.has(student.id)).length;
    return { ...student, rollNo: enrollment.rollNo, average: counted.length ? counted.reduce((sum, grade) => sum + grade.value, 0) / counted.length : null,
      gradeCount: grades.length, lastGradeDate: grades.at(-1)?.date, absenceCount };
  }).sort((a, b) => a.rollNo - b.rollNo);
}

function monitorsFor(data: Backup, assignment: AssignmentRow, date: string): string[] {
  const week = weekOf(parse(calendarDate, date));
  const override = data.monitors.find((row) => row.classId === assignment.classId && row.week === week);
  if (override) return override.students;
  const students = data.enrollments.filter(({ classId }) => classId === assignment.classId)
    .map(({ studentId }) => need(byId(data.students, studentId)))
    .sort((a, b) => collator.compare(a.name, b.name));
  const yearStart = weekOf(`${schoolYear(date).slice(0, 4)}-09-01`);
  const elapsed = (Date.parse(week) - Date.parse(yearStart)) / 604_800_000;
  const offset = (elapsed * 2) % (students.length || 1);
  const suggested = [...students.slice(offset), ...students.slice(0, offset)].slice(0, 2).map(({ id }) => id);
  data.monitors.push({ classId: assignment.classId, week, students: suggested });
  return suggested;
}

function withinRoster(data: Backup, classId: string, ids: string[]) {
  const members = new Set(data.enrollments.filter((row) => row.classId === classId).map(({ studentId }) => studentId));
  if (ids.some((id) => !members.has(id))) throw new RegisterError("missing");
}

function checkSlot(data: Backup, lesson: LessonRow) {
  if (lesson.isBlock && lesson.periodNo === 12 && !lesson.legacySingleSlot) throw new RegisterError("block-period");
  const slots = lessonSlots(lesson);
  if (active(data.lessons).some((row) => row.id !== lesson.id && lessonSlots(row).some((slot) => slots.includes(slot)))) {
    throw new RegisterError("slot");
  }
}

function syncAbsences(data: Backup, lesson: LessonRow, ids: string[], stamp: string) {
  withinRoster(data, lesson.classId, ids);
  const remaining = new Set(ids);
  for (const row of data.absences.filter(({ lessonId }) => lessonId === lesson.id)) {
    const present = !remaining.delete(row.studentId);
    const deletedAt = present ? row.deletedAt ?? stamp : undefined;
    if (row.deletedAt !== deletedAt) Object.assign(row, { deletedAt, updatedAt: stamp });
  }
  for (const studentId of remaining) {
    data.absences.push({ id: newId(), schoolId: lesson.schoolId, lessonId: lesson.id, studentId,
      status: "unresolved", createdAt: stamp, updatedAt: stamp });
  }
}

function updateMonitors(data: Backup, lesson: LessonRow, monitors: string[]) {
  withinRoster(data, lesson.classId, monitors);
  const week = weekOf(lesson.date);
  const row = data.monitors.find((item) => item.classId === lesson.classId && item.week === week);
  if (row) row.students = dedupe(monitors);
  else data.monitors.push({ classId: lesson.classId, week, students: dedupe(monitors) });
}

function gradeRow(data: Backup, input: GradeInput, stamp: string): GradeRow {
  const enrollment = need(data.enrollments.find(({ studentId }) => studentId === input.studentId));
  const assignment = need(data.assignments.find(({ classId, subjectId }) => classId === enrollment.classId && subjectId === input.subjectId));
  return { ...input, classId: assignment.classId, schoolId: assignment.schoolId, teacherId: assignment.teacherId, createdAt: stamp, updatedAt: stamp };
}

function editable<T extends { deletedAt?: string; createdAt: string }>(row: T | undefined, now: number): T {
  const record = need(row);
  if (record.deletedAt) throw new RegisterError("missing");
  if (isLocked(record.createdAt, now)) throw new RegisterError("locked");
  return record;
}

type Snapshot = Backup & { key: string; startedAt?: string; lastBackupAt?: string; savedAt?: string; restoreId?: string };

const databaseName = "otvoreni-dnevnik";
const restoreLifetime = 7 * 86_400_000;

// "Empty" means no notebook at all. A snapshot missing its school but still holding rows is damaged, not empty,
// and must never be pruned or overwritten silently.
function holdsData(snapshot?: Partial<Snapshot>) {
  if (!snapshot) return false;
  if (snapshot.school) return true;
  // Any non-empty record list counts (subjects, absences, monitors ...); preferences alone do not.
  return Object.values(snapshot).some((value) => Array.isArray(value) && value.length > 0);
}

// A restore copy is offered and installed only if it passes the same checks as an imported backup,
// including references between records. Timestamps are not checked: the copy came from this device.
function isRestorable(snapshot: Snapshot) {
  try {
    // Normalise first so readable mixed v1/v2 snapshots pass, then check references like an import.
    validateBackup(readStoredBackup(snapshot), 8.64e15 - 1);
    return true;
  } catch {
    return false;
  }
}

function normalize(snapshot?: Snapshot) {
  return snapshot ? readStoredBackup(snapshot) : empty();
}

function rawBackup(snapshot?: Snapshot): Backup {
  if (!snapshot) return empty();
  const data = { ...snapshot };
  const metadata: Partial<Snapshot> = data;
  delete metadata.key;
  delete metadata.startedAt;
  delete metadata.lastBackupAt;
  delete metadata.savedAt;
  delete metadata.restoreId;
  return data;
}

// Open the installed version without requesting an upgrade, even from a stale build.
export async function readRawBackup(name = databaseName): Promise<Backup> {
  const db = new Dexie(name);
  try {
    await db.open();
    const snapshots = db.table<Snapshot, string>("snapshots");
    return rawBackup(await snapshots.get("local"));
  } finally {
    db.close();
  }
}

export type RecoverableBackup = { source: "local" | "undo"; data: Backup; savedAt?: string };

// Every snapshot that still holds a notebook, read in one transaction, for the emergency download.
export async function readRecoverableBackups(name = databaseName, now = Date.now()): Promise<RecoverableBackup[]> {
  const db = new Dexie(name);
  try {
    await db.open();
    const snapshots = db.table<Snapshot, string>("snapshots");
    return await db.transaction("r", snapshots, async () => {
      const [local, undo] = await Promise.all([snapshots.get("local"), snapshots.get("undo")]);
      const result: RecoverableBackup[] = [];
      if (holdsData(local)) result.push({ source: "local", data: rawBackup(local) });
      const savedAt = undo?.savedAt ?? local?.startedAt;
      const fresh = !savedAt || now < Date.parse(savedAt) + restoreLifetime;
      if (holdsData(undo) && fresh) result.push({ source: "undo", data: rawBackup(undo), savedAt });
      return result;
    });
  } finally {
    db.close();
  }
}

function schoolClass(data: Backup, id: string) {
  return need(byId(data.classes, id));
}

function checkClassLabel(data: Backup, year: string, value: string, except?: string) {
  if (data.classes.some((row) => row.id !== except && row.year === year
    && collator.compare(row.label.toUpperCase(), value.toUpperCase()) === 0)) throw new RegisterError("duplicate");
}

function enroll(data: Backup, classroom: Backup["classes"][number], name: string, rollNo: number, enrolledOn: string) {
  const { id: classId, schoolId } = classroom;
  if (data.enrollments.some((row) => row.classId === classId && row.rollNo === rollNo)) throw new RegisterError("duplicate");
  const student: Student = { id: newId(), schoolId, name };
  data.students.push(student);
  data.enrollments.push({ id: newId(), schoolId, classId, studentId: student.id, enrolledOn, rollNo });
}

function assign(data: Backup, classroom: Backup["classes"][number], name: string) {
  const { id: classId, schoolId } = classroom;
  const subject = data.subjects.find((row) => collator.compare(row.name.toLowerCase(), name.toLowerCase()) === 0)
    ?? { id: newId(), schoolId, name, shortName: name };
  if (data.assignments.some((row) => row.classId === classId && row.subjectId === subject.id)) return false;
  if (!byId(data.subjects, subject.id)) data.subjects.push(subject);
  data.assignments.push({ id: newId(), schoolId, classId, subjectId: subject.id, teacherId: need(data.teacherId) });
  return true;
}

function registerExport(data: Backup, item: AssignmentRow): RegisterExport {
  const assignment = assignmentView(data, item);
  const lessons = active(data.lessons).filter((row) => row.assignmentId === item.id).sort(lessonOrder).map((row) => lessonView(data, row));
  const students = roster(data, assignment);
  const grades = students.flatMap((student) => {
    const history = data.grades.filter((row) => row.studentId === student.id && row.subjectId === assignment.subjectId);
    const superseded = new Set(active(history).map(({ correctsGradeId }) => correctsGradeId));
    const byGrade = new Map(history.map((row) => [row.id, row]));
    for (const row of history.filter(({ voided }) => voided)) {
      let parent = row.correctsGradeId;
      while (parent && !superseded.has(parent)) {
        superseded.add(parent);
        parent = byGrade.get(parent)?.correctsGradeId;
      }
    }
    const rows = history.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((row) => ({ ...row, isSuperseded: superseded.has(row.id) }));
    return rows.map((grade) => ({ student, grade, correctedFrom: byId(rows, grade.correctsGradeId ?? "") }));
  });
  return { assignment, schoolName: data.school?.name ?? "", teacherName: data.preferences.teacherName ?? "", lessons, grades, students };
}

export class LocalDataLayer implements DataLayer {
  private db: Dexie;
  private snapshots: Table<Snapshot, string>;

  constructor(private readonly name = databaseName, private readonly now = Date.now) {
    this.db = new Dexie(name);
    this.db.version(1).stores({ snapshots: "key" });
    this.db.version(2).stores({ snapshots: "key" }).upgrade(async (transaction) => {
      const table = transaction.table("snapshots");
      const previous = await table.get("local");
      if (previous) {
        try {
          await table.put({ ...normalize(previous), key: "local", startedAt: previous.startedAt ?? new Date(this.now()).toISOString(), lastBackupAt: previous.lastBackupAt });
        } catch (error) {
          if (!(error instanceof RegisterError)) throw error;
          // Leave malformed legacy data available for emergency export.
        }
      }
    });
    this.db.on("versionchange", () => {
      this.db.close();
      if (typeof window !== "undefined") window.location.reload();
    });
    this.snapshots = this.db.table("snapshots");
  }

  private async read(): Promise<Backup> {
    return normalize(await this.snapshots.get("local"));
  }

  // A single read/write transaction also serializes changes from separate browser tabs.
  private change<T>(operation: (data: Backup, stamp: string, now: number) => T): Promise<T> {
    return this.db.transaction("rw", this.snapshots, async () => {
      const previous = await this.snapshots.get("local");
      const data = normalize(previous);
      const now = this.now();
      const stamp = new Date(now).toISOString();
      const result = operation(data, stamp, now);
      await this.restoreCopy(now, previous?.startedAt);
      await this.snapshots.put({ ...data, key: "local", lastBackupAt: previous?.lastBackupAt,
        startedAt: previous?.startedAt ?? (data.school ? stamp : undefined) });
      return result;
    });
  }

  async getSchool() {
    return (await this.read()).school;
  }

  async getPreferences() {
    return (await this.read()).preferences;
  }

  setPreferences(patch: Partial<Preferences>) {
    return this.change((data) => {
      data.preferences = parse(backupSchema.shape.preferences, { ...data.preferences, ...patch });
      return data.preferences;
    });
  }

  setup(input: SetupInput) {
    const setup = parse(setupSchema, input);
    return this.change((data, _, now) => {
      const school = data.school ?? { id: newId(), name: setup.schoolName };
      const teacherId = data.teacherId ?? newId();
      const date = localDate(new Date(now));
      const year = schoolYear(date);
      data.school = { ...school, name: setup.schoolName };
      data.teacherId = teacherId;
      if (setup.teacherName !== undefined) data.preferences.teacherName = setup.teacherName;
      for (const item of setup.classes) {
        checkClassLabel(data, year, item.label);
        const classroom = { id: newId(), schoolId: school.id, label: item.label, year };
        data.classes.push(classroom);
        const enrolledOn = `${year.slice(0, 4)}-09-01`;
        const reserved = new Set(item.students.flatMap((entry) => typeof entry === "string" ? [] : [entry.rollNo]));
        let next = 1;
        item.students.forEach((entry, index) => {
          if (typeof entry === "string") {
            next = Math.max(index + 1, next);
            while (reserved.has(next)) next++;
            enroll(data, classroom, entry, next++, enrolledOn);
          } else enroll(data, classroom, entry.name, entry.rollNo, enrolledOn);
        });
        for (const name of item.subjects) assign(data, classroom, name);
      }
    });
  }

  renameClass(classId: string, value: string) {
    const name = parse(label, value);
    return this.change((data) => {
      const classroom = schoolClass(data, classId);
      checkClassLabel(data, classroom.year, name, classId);
      classroom.label = name;
    });
  }

  renameStudent(classId: string, studentId: string, value: string) {
    const name = parse(studentName, value);
    return this.change((data) => {
      withinRoster(data, classId, [studentId]);
      need(byId(data.students, studentId)).name = name;
    });
  }

  addStudent(classId: string, value: string) {
    const name = parse(studentName, value);
    return this.change((data, _, now) => {
      const roll = data.enrollments.filter((row) => row.classId === classId).reduce((max, row) => Math.max(max, row.rollNo), 0);
      enroll(data, schoolClass(data, classId), name, roll + 1, localDate(new Date(now)));
    });
  }

  addSubject(classId: string, value: string) {
    const name = parse(label, value);
    return this.change((data) => {
      if (!assign(data, schoolClass(data, classId), name)) throw new RegisterError("duplicate");
    });
  }

  async listAssignments() {
    const data = await this.read();
    return data.assignments.map((row) => assignmentView(data, row));
  }

  getMonitors(assignmentId: string, date: string) {
    return this.change((data) => monitorsFor(data, need(byId(data.assignments, assignmentId)), date));
  }

  createLesson(input: LessonInput) {
    const { absentStudentIds, monitors, ...fields } = parse(lessonInputSchema, input);
    return this.change((data, stamp) => {
      const existing = byId(data.lessons, fields.id);
      if (existing) {
        if (existing.assignmentId !== fields.assignmentId || existing.deletedAt) throw new RegisterError("conflict");
        return lessonView(data, existing);
      }
      const assignment = need(byId(data.assignments, fields.assignmentId));
      const row: LessonRow = { ...fields, schoolId: assignment.schoolId, classId: assignment.classId, groupId: assignment.groupId,
        teacherId: assignment.teacherId, monitors: monitors ? dedupe(monitors) : monitorsFor(data, assignment, fields.date),
        createdAt: stamp, updatedAt: stamp };
      checkSlot(data, row);
      if (monitors) updateMonitors(data, row, monitors);
      syncAbsences(data, row, absentStudentIds, stamp);
      data.lessons.push(row);
      return lessonView(data, row);
    });
  }

  updateLesson(lessonId: string, patch: LessonUpdate) {
    const fields = parse(lessonFields.partial().extend({ absentStudentIds: lessonInputSchema.shape.absentStudentIds.optional() }), patch);
    return this.change((data, stamp, now) => {
      const row = editable(byId(data.lessons, lessonId), now);
      if (data.addenda.some((entry) => entry.lessonId === lessonId)) throw new RegisterError("locked");
      const { absentStudentIds, monitors, ...updates } = fields;
      const date = updates.date ?? row.date;
      const movedWeek = weekOf(date) !== weekOf(row.date);
      const next = { ...row, ...updates, updatedAt: stamp,
        monitors: monitors ? dedupe(monitors) : movedWeek ? monitorsFor(data, need(byId(data.assignments, row.assignmentId)), date) : row.monitors };
      if (next.date !== row.date || next.periodNo !== row.periodNo || next.isBlock !== row.isBlock) delete next.legacySingleSlot;
      checkSlot(data, next);
      if (monitors) updateMonitors(data, next, monitors);
      if (absentStudentIds) syncAbsences(data, next, absentStudentIds, stamp);
      Object.assign(row, next);
      return lessonView(data, row);
    });
  }

  addLessonAddendum(lessonId: string, input: AddendumInput) {
    const fields = parse(addendumInputSchema, input);
    return this.change((data, stamp, now) => {
      const lesson = need(byId(active(data.lessons), lessonId));
      const existing = byId(data.addenda, fields.id);
      if (existing) {
        if (existing.lessonId !== lessonId) throw new RegisterError("conflict");
        return lessonView(data, lesson);
      }
      const last = data.addenda.findLast((entry) => entry.lessonId === lessonId);
      if (!isLocked(lesson.createdAt, now) || (last && Date.parse(last.createdAt) > now)) throw new RegisterError("invalid");
      withinRoster(data, lesson.classId, [...fields.added, ...fields.removed]);
      const entry = { ...fields, lessonId, createdAt: stamp };
      if (!validAddendum(currentAbsences(data, lessonId), entry)) throw new RegisterError("invalid");
      data.addenda.push(entry);
      return lessonView(data, lesson);
    });
  }

  updateLessonAbsences(id: string, absentStudentIds: string[]) {
    return this.updateLesson(id, { absentStudentIds });
  }

  deleteLesson(lessonId: string, reason?: string) {
    return this.change((data, stamp, now) => {
      const row = editable(byId(data.lessons, lessonId), now);
      if (data.addenda.some((entry) => entry.lessonId === lessonId)) throw new RegisterError("locked");
      Object.assign(row, { deletedAt: stamp, updatedAt: stamp, deleteReason: reason?.slice(0, 2000) });
    });
  }

  async listLessons(classId: string, options: { week?: string; assignmentId?: string } = {}) {
    const data = await this.read();
    const end = options.week ? addDays(parse(calendarDate, options.week), 6) : undefined;
    return active(data.lessons).filter((row) => row.classId === classId
      && (!options.assignmentId || row.assignmentId === options.assignmentId)
      && (!options.week || !end || (row.date >= options.week && row.date <= end))).sort(lessonOrder).map((row) => lessonView(data, row));
  }

  async listStudents(assignmentId: string) {
    const data = await this.read();
    return roster(data, need(byId(data.assignments, assignmentId)));
  }

  async getStudentCard(studentId: string, subjectId: string) {
    const data = await this.read();
    const enrollment = data.enrollments.find((row) => row.studentId === studentId);
    const assignment = data.assignments.find((row) => row.classId === enrollment?.classId && row.subjectId === subjectId);
    if (!assignment) return undefined;
    const student = need(roster(data, assignment).find(({ id }) => id === studentId));
    return { student, grades: gradesFor(data, studentId, subjectId),
      absences: active(data.lessons).filter((row) => row.assignmentId === assignment.id && currentAbsences(data, row.id).has(studentId))
        .sort(lessonOrder).map((row) => lessonView(data, row)) };
  }

  addGrade(input: GradeInput) {
    const grade = parse(gradeInputSchema, input);
    return this.change((data, stamp) => this.insertGrade(data, grade, stamp));
  }

  private insertGrade(data: Backup, input: GradeInput, stamp: string): Grade {
    const existing = byId(data.grades, input.id);
    if (existing) {
      if (existing.studentId !== input.studentId || existing.subjectId !== input.subjectId || existing.deletedAt || existing.correctsGradeId) {
        throw new RegisterError("conflict");
      }
      return need(gradesFor(data, input.studentId, input.subjectId).find(({ id }) => id === input.id));
    }
    const row = gradeRow(data, input, stamp);
    data.grades.push(row);
    return { ...row, isSuperseded: false };
  }

  addGradesBulk(input: BulkGradeInput) {
    const { rows, ...shared } = parse(bulkSchema, input);
    if (dedupe(rows.map(({ studentId }) => studentId)).length !== rows.length) throw new RegisterError("duplicate");
    return this.change((data, stamp) => rows.map((row) => this.insertGrade(data, { ...shared, ...row }, stamp)));
  }

  correctGrade(gradeId: string, input: CorrectionInput) {
    const correction = parse(correctionSchema, input);
    return this.change((data, stamp) => {
      const existing = byId(data.grades, correction.id);
      if (existing?.correctsGradeId === gradeId && !existing.deletedAt) {
        return need(gradesFor(data, existing.studentId, existing.subjectId).find(({ id }) => id === existing.id));
      }
      if (existing) throw new RegisterError("conflict");
      const original = need(byId(active(data.grades), gradeId));
      if (active(data.grades).some((row) => row.correctsGradeId === gradeId)) throw new RegisterError("corrected");
      const row = { ...original, ...correction, correctsGradeId: gradeId, createdAt: stamp, updatedAt: stamp };
      data.grades.push(row);
      return { ...row, isSuperseded: false };
    });
  }

  deleteGrade(gradeId: string, reason?: string) {
    return this.change((data, stamp, now) => {
      const row = editable(byId(data.grades, gradeId), now);
      if (active(data.grades).some(({ correctsGradeId }) => correctsGradeId === gradeId)) throw new RegisterError("corrected");
      Object.assign(row, { deletedAt: stamp, updatedAt: stamp, deleteReason: reason?.slice(0, 2000) });
    });
  }

  async voidGrade(gradeId: string, reason: string) {
    const explanation = parse(gradeInputSchema.shape.note.unwrap().trim().min(1), reason);
    return this.change((data, stamp, now) => {
      const row = need(byId(data.grades, gradeId));
      if (row.voided) return;
      if (row.deletedAt) throw new RegisterError("missing");
      if (!isLocked(row.createdAt, now)) throw new RegisterError("invalid");
      if (active(data.grades).some(({ correctsGradeId }) => correctsGradeId === gradeId)) throw new RegisterError("corrected");

      // Voiding a corrected grade must leave the entire erroneous entry out of the average.
      const byGrade = new Map(data.grades.map((grade) => [grade.id, grade]));
      let current: GradeRow | undefined = row;
      while (current && !current.deletedAt) {
        Object.assign(current, { deletedAt: stamp, updatedAt: stamp });
        current = current.correctsGradeId ? byGrade.get(current.correctsGradeId) : undefined;
      }
      Object.assign(row, { voided: true, deleteReason: explanation });
    });
  }

  async getRegisterExport(assignmentId: string): Promise<RegisterExport> {
    const data = await this.read();
    return registerExport(data, need(byId(data.assignments, assignmentId)));
  }

  async getAllRegisterExports() {
    const data = await this.read();
    return data.assignments.map((item) => registerExport(data, item));
  }

  async exportBackup() {
    const snapshot = await this.snapshots.get("local");
    try {
      return normalize(snapshot);
    } catch (error) {
      if (!(error instanceof RegisterError)) throw error;
      return rawBackup(snapshot);
    }
  }

  exportRawBackup() {
    return readRawBackup(this.name);
  }

  async importBackup(input: unknown) {
    const data = validateBackup(input, this.now());
    await this.replace(data);
  }

  // This method runs inside a write transaction. Old copies had no save time.
  private async restoreCopy(now: number, legacyStamp?: string) {
    const copy = await this.snapshots.get("undo");
    if (!copy) return undefined;
    // A copy of an empty notebook can only wipe data; older builds could write one.
    if (!holdsData(copy)) {
      await this.snapshots.delete("undo");
      return undefined;
    }
    const savedAt = copy.savedAt ?? legacyStamp ?? new Date(now).toISOString();
    if (now >= Date.parse(savedAt) + restoreLifetime) {
      await this.snapshots.delete("undo");
      return undefined;
    }
    const result = { ...copy, savedAt, restoreId: copy.restoreId ?? newId() };
    if (!copy.savedAt || !copy.restoreId) await this.snapshots.put(result);
    return result;
  }

  private replace(data?: Backup) {
    return this.db.transaction("rw", this.snapshots, async () => {
      const now = this.now();
      const stamp = new Date(now).toISOString();
      const previous = await this.snapshots.get("local");
      const existing = await this.restoreCopy(now, previous?.startedAt);
      if (holdsData(previous)) {
        // Readable means it would also pass restore: a broken notebook must not push out a usable copy.
        const readable = previous ? isRestorable(previous) : false;
        // A damaged notebook must not push out a usable restore copy; with no copy, keep its raw bytes.
        if (previous && (readable || !existing || !isRestorable(existing))) await this.snapshots.put({ ...previous, key: "undo", savedAt: stamp, restoreId: newId() });
      }
      if (data) await this.snapshots.put({ ...data, key: "local", startedAt: stamp });
      else await this.snapshots.delete("local");
    });
  }

  clearAll(options?: { permanent?: boolean }) {
    if (!options?.permanent) return this.replace();
    return this.snapshots.bulkDelete(["local", "undo"]);
  }

  async undoReplace(restoreId?: string) {
    const swapped = await this.db.transaction("rw", this.snapshots, async () => {
      const now = this.now();
      const current = await this.snapshots.get("local");
      const previous = await this.restoreCopy(now, current?.startedAt);
      if (!previous || !isRestorable(previous)) return false;
      if (restoreId && previous.restoreId !== restoreId) throw new RegisterError("restore-changed");
      const savedAt = new Date(now).toISOString();
      await this.snapshots.put({ ...normalize(previous), key: "local", startedAt: previous.startedAt, lastBackupAt: previous.lastBackupAt });
      // Never keep an empty notebook as a restore copy: it would only offer to wipe data later.
      let kept: Snapshot | undefined;
      if (current && holdsData(current)) {
        // Keep a damaged notebook's raw rows rather than refusing the swap or dropping them.
        try { kept = { ...current, ...normalize(current) }; } catch { kept = { ...current }; }
      }
      if (current && kept) await this.snapshots.put({ ...kept, key: "undo", startedAt: current?.startedAt, lastBackupAt: current?.lastBackupAt, savedAt, restoreId: newId() });
      else await this.snapshots.delete("undo");
      return true;
    });
    if (!swapped) throw new RegisterError("missing");
  }

  markBackupDownloaded(at: string) {
    return this.db.transaction("rw", this.snapshots, async () => {
      const previous = await this.snapshots.get("local");
      await this.snapshots.put({ ...normalize(previous), key: "local", startedAt: previous?.startedAt, lastBackupAt: at });
    });
  }

  getBackupStatus(): Promise<BackupStatus> {
    return this.db.transaction("rw", this.snapshots, async () => {
      const stored = await this.snapshots.get("local");
      const data = normalize(stored);
      const copy = await this.restoreCopy(this.now(), stored?.startedAt);
      let restore: RestoreSummary | undefined;
      let restorable: Backup | undefined;
      if (copy) {
        // Unreadable copies stay stored for the emergency download; they are just not offered for restore.
        try { restorable = isRestorable(copy) ? normalize(copy) : undefined; } catch { restorable = undefined; }
      }
      if (copy && restorable) {
        const { classes, students, lessons, grades } = restorable;
        restore = { id: copy.restoreId, savedAt: copy.savedAt, expiresAt: Date.parse(copy.savedAt) + restoreLifetime,
          counts: { classes: classes.length, students: students.length, lessons: active(lessons).length, grades: active(grades).length } };
      }
      const at = stored?.lastBackupAt;
      if (!data.school) return { canUndo: Boolean(restore), restore, lastBackupAt: at, reminder: false };
      const entries = [...data.lessons, ...data.grades, ...data.addenda];
      const baseline = at ?? stored?.startedAt ?? entries[0]?.createdAt;
      const elapsed = baseline ? this.now() - Date.parse(baseline) : 0;
      const written = entries.filter(({ createdAt }) => !at || createdAt > at).length;
      return { canUndo: Boolean(restore), restore, lastBackupAt: at, reminder: elapsed >= restoreLifetime || written >= 10 };
    });
  }
}
