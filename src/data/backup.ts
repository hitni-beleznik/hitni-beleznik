import { backupSchema, EDIT_WINDOW_MS, RegisterError, v1BackupSchema, normalizeStudentName, weekOf, type Backup } from "./types";

type LessonRow = Backup["lessons"][number];
type GradeRow = Backup["grades"][number];
export const active = <T extends { deletedAt?: string }>(rows: T[]) => rows.filter((row) => !row.deletedAt);
export const byId = <T extends { id: string }>(rows: T[], id: string) => rows.find((row) => row.id === id);
const unique = <T>(keys: T[]) => new Set(keys).size === keys.length;

// Old builds recorded only the first slot. Keep existing overlaps readable after upgrading.
export const slotKey = (row: LessonRow, period = row.periodNo) => [row.classId, row.groupId ?? "", row.date, period].join("/");
export const lessonSlots = (row: LessonRow) => row.isBlock && !row.legacySingleSlot
  ? [slotKey(row), slotKey(row, row.periodNo + 1)] : [slotKey(row)];

function legacyName({ firstName, lastName, ...row }: typeof v1BackupSchema.shape.students.element._output) {
  return { ...row, name: normalizeStudentName([firstName, lastName].filter(Boolean).join(" ")) };
}

function legacySlots(lessons: LessonRow[], migratingV1 = false) {
  const starts = new Set(active(lessons).map((row) => slotKey(row)));
  return lessons.map((row): LessonRow => row.isBlock && (row.periodNo === 12 || ((migratingV1 || !row.deletedAt) && starts.has(slotKey(row, row.periodNo + 1))))
    ? { ...row, legacySingleSlot: true } : row);
}

// A running v1 tab can spread the v2 snapshot and append v1-shaped pupils or lessons.
export function readStoredBackup(input: Backup): Backup {
  if (input.version !== 2) return readBackup(input);
  const students = Array.isArray(input.students) ? input.students.map((row) => {
    const legacy = v1BackupSchema.shape.students.element.safeParse(row);
    return legacy.success && !("name" in row) ? legacyName(legacy.data) : row;
  }) : input.students;
  const data = readBackup({ ...input, students });
  return { ...data, lessons: legacySlots(data.lessons) };
}

export function readBackup(input: unknown): Backup {
  const version = typeof input === "object" && input && "version" in input ? input.version : undefined;
  switch (version) {
    case 1: {
      const legacy = v1BackupSchema.safeParse(input);
      if (!legacy.success) break;
      const data = legacy.data;
      return {
        ...data, version: 2, addenda: [],
        students: data.students.map(legacyName),
        lessons: legacySlots(data.lessons, true),
      };
    }
    case 2: {
      const result = backupSchema.safeParse(input);
      if (result.success) return result.data;
      break;
    }
  }
  throw new RegisterError("backup");
}

export function originalAbsences(data: Backup, lessonId: string) {
  return active(data.absences).filter((row) => row.lessonId === lessonId).map(({ studentId }) => studentId);
}

export function applyAddendum(ids: Set<string>, { added, removed }: { added: string[]; removed: string[] }) {
  for (const id of removed) ids.delete(id);
  for (const id of added) ids.add(id);
}

export function currentAbsences(data: Backup, lessonId: string) {
  const ids = new Set(originalAbsences(data, lessonId));
  for (const entry of data.addenda) if (entry.lessonId === lessonId) applyAddendum(ids, entry);
  return ids;
}

export function validAddendum(ids: Set<string>, { note, added, removed }: Backup["addenda"][number]) {
  return Boolean(note || added.length || removed.length) && unique(added) && unique(removed)
    && added.every((id) => !ids.has(id)) && removed.every((id) => ids.has(id));
}

function acyclicCorrections(grades: Map<string, GradeRow>) {
  const checked = new Set<string>();
  for (const row of grades.values()) {
    const path = new Set<string>();
    let next: GradeRow | undefined = row;
    while (next && !checked.has(next.id)) {
      if (path.has(next.id)) return false;
      path.add(next.id);
      next = next.correctsGradeId ? grades.get(next.correctsGradeId) : undefined;
    }
    for (const id of path) checked.add(id);
  }
  return true;
}

export function validateBackup(input: unknown, now: number): Backup {
  const data = readBackup(input);
  const ahead = now + 48 * 60 * 60_000;
  if ([...data.lessons, ...data.absences, ...data.grades, ...data.addenda].some(({ createdAt }) => Date.parse(createdAt) > ahead)) {
    throw new RegisterError("backup-time");
  }
  const grades = new Map(data.grades.map((row) => [row.id, row]));
  const tables = [data.classes, data.subjects, data.students, data.enrollments, data.assignments,
    data.lessons, data.absences, data.grades];
  const inClass = (classId: string, studentId: string) => data.enrollments.some((row) => row.classId === classId && row.studentId === studentId);
  const validMonitors = (classId: string, ids: string[]) => unique(ids) && ids.every((id) => inClass(classId, id));
  if (tables.some((rows) => !unique(rows.map(({ id }) => id)) || rows.some(({ schoolId }) => schoolId !== data.school?.id))
    || Boolean(data.school) !== Boolean(data.teacherId)
    || Boolean(data.classes.length) !== Boolean(data.school)
    || data.classes.some(({ id }) => !data.assignments.some(({ classId }) => classId === id) || !data.enrollments.some(({ classId }) => classId === id))
    || data.students.some(({ id }) => !data.enrollments.some(({ studentId }) => studentId === id))
    || !unique(data.enrollments.map(({ studentId }) => studentId))
    || !unique(data.enrollments.map(({ classId, rollNo }) => `${classId}/${rollNo}`))
    || data.enrollments.some((row) => !byId(data.classes, row.classId) || !byId(data.students, row.studentId))
    || !unique(data.assignments.map(({ classId, subjectId }) => `${classId}/${subjectId}`))
    || data.assignments.some((row) => !byId(data.classes, row.classId) || !byId(data.subjects, row.subjectId) || row.teacherId !== data.teacherId)
    || !unique(active(data.lessons).flatMap(lessonSlots))
    || data.lessons.some((row) => {
      const assignment = byId(data.assignments, row.assignmentId);
      return !assignment || assignment.classId !== row.classId || assignment.groupId !== row.groupId
        || row.teacherId !== data.teacherId || !validMonitors(row.classId, row.monitors)
        || Boolean(row.legacySingleSlot && !row.isBlock)
        || Boolean(row.isBlock && row.periodNo === 12 && !row.legacySingleSlot);
    })
    || !unique(data.absences.map((row) => `${row.lessonId}/${row.studentId}`))
    || data.absences.some((row) => !inClass(byId(data.lessons, row.lessonId)?.classId ?? "", row.studentId))
    || !unique(active(data.grades).flatMap(({ correctsGradeId }) => correctsGradeId ? [correctsGradeId] : []))
    || !acyclicCorrections(grades)
    || data.grades.some((row) => {
      const original = row.correctsGradeId ? grades.get(row.correctsGradeId) : undefined;
      return !inClass(row.classId, row.studentId) || row.teacherId !== data.teacherId
        || !data.assignments.some((assignment) => assignment.classId === row.classId && assignment.subjectId === row.subjectId)
        || Boolean(row.voided && (!row.deletedAt || !row.deleteReason?.trim()))
        || Boolean(row.correctsGradeId && (!original || (!row.deletedAt && original.deletedAt)
          || (row.voided && original.deletedAt !== row.deletedAt)
          || original.studentId !== row.studentId || original.subjectId !== row.subjectId));
    })
    || !unique(data.monitors.map((row) => `${row.classId}/${row.week}`))
    || data.monitors.some((row) => !byId(data.classes, row.classId) || weekOf(row.week) !== row.week || !validMonitors(row.classId, row.students))
    || !unique(data.addenda.map(({ id }) => id))) {
    throw new RegisterError("backup");
  }
  const audit = new Map<string, { ids: Set<string>; last: number }>();
  for (const entry of data.addenda) {
    const lesson = byId(data.lessons, entry.lessonId);
    if (!lesson || lesson.deletedAt || [...entry.added, ...entry.removed].some((id) => !inClass(lesson.classId, id))) throw new RegisterError("backup");
    const time = Date.parse(entry.createdAt);
    const previous = audit.get(lesson.id) ?? { ids: new Set(originalAbsences(data, lesson.id)), last: Date.parse(lesson.createdAt) + EDIT_WINDOW_MS };
    if (time < previous.last || !validAddendum(previous.ids, entry)) throw new RegisterError("backup");
    applyAddendum(previous.ids, entry);
    audit.set(lesson.id, { ids: previous.ids, last: time });
  }
  return data;
}
