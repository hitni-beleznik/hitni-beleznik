import { z } from "zod";

z.config({ jitless: true });

export const normalizeStudentName = (name: string) => name.trim().replace(/\s+/g, " ");

export const newId = () => globalThis.crypto.randomUUID();
export const EDIT_WINDOW_MS = 30 * 60_000;
export const isLocked = (createdAt: string, now = Date.now()) => now - Date.parse(createdAt) >= EDIT_WINDOW_MS;
export const fullName = (student: Student) => student.name;
export const gradeKinds = ["oral", "written", "test", "homework", "activity", "other"] as const;
export type GradeKind = typeof gradeKinds[number];
export type GradeValue = 1 | 2 | 3 | 4 | 5;

export function localDate(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

export function addDays(date: string, days: number) {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function weekOf(date: string) {
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

export function schoolYear(date: string) {
  const year = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 9 ? 1 : 0);
  return `${year}/${String(year + 1).slice(-2)}`;
}

export const identifier = z.uuid();
export const calendarDate = z.iso.date();
const timestamp = z.iso.datetime();
export const label = z.string().trim().min(1).max(150);
const shift = z.enum(["morning", "afternoon"]);
const note = z.string().max(2000);
const periodNo = z.number().int().min(0).max(12);
const value = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
const entry = { id: identifier, createdAt: timestamp, updatedAt: timestamp, deletedAt: timestamp.optional() };

const preferences = z.object({
  script: z.enum(["cyrl", "latn"]),
  theme: z.enum(["system", "light", "dark"]),
  correctedGradeCounts: z.boolean(),
  teacherName: label.optional(),
});

const storedName = z.string().transform(normalizeStudentName).pipe(z.string().min(1).max(301));
export const studentName = storedName.refine((name) => name.length <= 150);
export const rollNumber = z.number().int().positive().max(9999);
const rosterEntry = z.object({ name: studentName, rollNo: rollNumber });
export const setupSchema = z.object({
  schoolName: z.string().trim().max(150),
  teacherName: label.optional(),
  classes: z.array(z.object({ label, subjects: z.array(label).min(1), students: z.array(z.union([studentName, rosterEntry])).min(1) })).min(1),
});
const school = z.object({ id: identifier, name: z.string().max(150) });
const schoolClass = z.object({ id: identifier, schoolId: identifier, label, year: z.string().regex(/^\d{4}\/\d{2}$/) });
const subject = z.object({ id: identifier, schoolId: identifier, name: label, shortName: label });
const legacyStudent = z.object({ id: identifier, schoolId: identifier, firstName: label, lastName: z.string().max(150) });
const student = legacyStudent.pick({ id: true, schoolId: true }).extend({ name: storedName });
const enrollment = z.object({ id: identifier, schoolId: identifier, classId: identifier, studentId: identifier, rollNo: z.number().int().positive(), enrolledOn: calendarDate });
const assignment = z.object({ id: identifier, schoolId: identifier, classId: identifier, subjectId: identifier, teacherId: identifier, groupId: identifier.optional() });
export const lessonFields = z.object({
  date: calendarDate, periodNo, isBlock: z.boolean(), shift: shift.optional(),
  topic: z.string().trim().min(1).max(300), note: note.optional(), monitors: z.array(identifier).max(2).optional(),
});
export const lessonInputSchema = lessonFields.extend({ id: identifier, assignmentId: identifier, absentStudentIds: z.array(identifier) });
const lesson = lessonFields.extend({ ...entry, monitors: z.array(identifier).max(2), assignmentId: identifier,
  schoolId: identifier, classId: identifier, teacherId: identifier, groupId: identifier.optional(), deleteReason: note.optional() });
export const addendumInputSchema = z.object({
  id: identifier, note: note.trim(), added: z.array(identifier), removed: z.array(identifier),
});
const addendum = addendumInputSchema.extend({ lessonId: identifier, createdAt: timestamp });
const absence = z.object({ ...entry, schoolId: identifier, lessonId: identifier, studentId: identifier, status: z.literal("unresolved") });
export const gradeInputSchema = z.object({ id: identifier, studentId: identifier, subjectId: identifier,
  value, kind: z.enum(gradeKinds), date: calendarDate, note: note.optional() });
export const correctionSchema = gradeInputSchema.pick({ id: true, value: true, date: true, note: true });
export const bulkSchema = gradeInputSchema.pick({ subjectId: true, kind: true, date: true }).extend({
  rows: z.array(gradeInputSchema.pick({ id: true, studentId: true, value: true, note: true })).min(1),
});
const grade = gradeInputSchema.extend({ ...entry, schoolId: identifier, classId: identifier, teacherId: identifier,
  correctsGradeId: identifier.optional(), deleteReason: note.optional(), voided: z.literal(true).optional() });

export const backupSchema = z.object({
  version: z.literal(2), teacherId: identifier.optional(), school: school.optional(), preferences,
  classes: z.array(schoolClass), subjects: z.array(subject), students: z.array(student), enrollments: z.array(enrollment),
  assignments: z.array(assignment), lessons: z.array(lesson.extend({ legacySingleSlot: z.literal(true).optional() })),
  addenda: z.array(addendum), absences: z.array(absence), grades: z.array(grade),
  monitors: z.array(z.object({ classId: identifier, week: calendarDate, students: z.array(identifier).max(2) })),
});

export const v1BackupSchema = backupSchema.omit({ addenda: true }).extend({
  version: z.literal(1), students: z.array(legacyStudent), lessons: z.array(lesson),
  preferences: preferences.omit({ teacherName: true }),
});

export type Preferences = z.infer<typeof preferences>;
export type Backup = z.infer<typeof backupSchema>;
export type SetupInput = z.infer<typeof setupSchema>;
export type Student = z.infer<typeof student>;
export type Assignment = z.infer<typeof assignment> & { classLabel: string; subjectName: string; year: string };
export type LessonInput = z.infer<typeof lessonInputSchema>;
export type LessonUpdate = Partial<z.infer<typeof lessonFields>> & { absentStudentIds?: string[] };
export type AddendumInput = z.infer<typeof addendumInputSchema>;
export type Lesson = z.infer<typeof lesson> & {
  legacySingleSlot?: true;
  subjectName: string;
  monitors: string[];
  absentStudents: Student[];
  originalAbsentStudents: Student[];
  addenda: (z.infer<typeof addendum> & { addedStudents: Student[]; removedStudents: Student[] })[];
};
export type GradeInput = z.infer<typeof gradeInputSchema>;
export type BulkGradeInput = z.infer<typeof bulkSchema>;
export type CorrectionInput = z.infer<typeof correctionSchema>;
export type Grade = z.infer<typeof grade> & { isSuperseded: boolean };
export type RosterStudent = Student & { rollNo: number; average: number | null; gradeCount: number; absenceCount: number; lastGradeDate?: string };
export type StudentCard = { student: RosterStudent; grades: Grade[]; absences: Lesson[] };
export type RegisterExport = {
  assignment: Assignment; schoolName: string; teacherName: string; lessons: Lesson[]; students: RosterStudent[];
  grades: { student: RosterStudent; grade: Grade; correctedFrom?: Grade }[];
};
export type RestoreSummary = {
  id: string; savedAt: string; expiresAt: number;
  counts: Record<"classes" | "students" | "lessons" | "grades", number>;
};
export type BackupStatus = { canUndo: boolean; restore?: RestoreSummary; lastBackupAt?: string; reminder: boolean };

export class RegisterError extends Error {
  constructor(public readonly code: "invalid" | "block-period" | "slot" | "restore-changed" | "locked" | "corrected" | "missing" | "backup" | "backup-time" | "duplicate" | "conflict") {
    super(code);
    this.name = "RegisterError";
  }
}

export interface DataLayer {
  getSchool(): Promise<Backup["school"]>;
  getPreferences(): Promise<Preferences>;
  setPreferences(patch: Partial<Preferences>): Promise<Preferences>;
  setup(input: SetupInput): Promise<void>;
  renameClass(classId: string, label: string): Promise<void>;
  renameStudent(classId: string, studentId: string, name: string): Promise<void>;
  addStudent(classId: string, name: string): Promise<void>;
  addSubject(classId: string, name: string): Promise<void>;
  listAssignments(): Promise<Assignment[]>;
  getMonitors(assignmentId: string, date: string): Promise<string[]>;
  createLesson(input: LessonInput): Promise<Lesson>;
  updateLesson(lessonId: string, patch: LessonUpdate): Promise<Lesson>;
  addLessonAddendum(lessonId: string, input: AddendumInput): Promise<Lesson>;
  updateLessonAbsences(lessonId: string, absentStudentIds: string[]): Promise<Lesson>;
  deleteLesson(lessonId: string, reason?: string): Promise<void>;
  listLessons(classId: string, options?: { week?: string; assignmentId?: string }): Promise<Lesson[]>;
  listStudents(assignmentId: string): Promise<RosterStudent[]>;
  getStudentCard(studentId: string, subjectId: string): Promise<StudentCard | undefined>;
  addGrade(input: GradeInput): Promise<Grade>;
  addGradesBulk(input: BulkGradeInput): Promise<Grade[]>;
  correctGrade(gradeId: string, input: CorrectionInput): Promise<Grade>;
  deleteGrade(gradeId: string, reason?: string): Promise<void>;
  voidGrade(gradeId: string, reason: string): Promise<void>;
  getRegisterExport(assignmentId: string): Promise<RegisterExport>;
  getAllRegisterExports(): Promise<RegisterExport[]>;
  exportBackup(): Promise<Backup>;
  markBackupDownloaded(at: string): Promise<void>;
  getBackupStatus(): Promise<BackupStatus>;
  undoReplace(restoreId?: string): Promise<void>;
  importBackup(input: unknown): Promise<void>;
  clearAll(options?: { permanent?: boolean }): Promise<void>;
}
