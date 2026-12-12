import { fullName, type Lesson, type Student } from "@/data/types";

const dateTime = new Intl.DateTimeFormat("sr", { dateStyle: "short", timeStyle: "short" });
export const asLocalTime = (stamp: string) => dateTime.format(new Date(stamp));

export function addendumLines(lesson: Lesson, names = (students: Student[]) => students.map(fullName).join(", ")) {
  return lesson.addenda.map((entry) => [
    asLocalTime(entry.createdAt),
    entry.note,
    entry.addedStudents.length && ("Додати изостанци: " + names(entry.addedStudents)),
    entry.removedStudents.length && ("Уклоњени изостанци: " + names(entry.removedStudents)),
  ].filter(Boolean).join(" · "));
}
