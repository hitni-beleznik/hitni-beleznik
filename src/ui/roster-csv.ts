import Papa from "papaparse";
import { normalizeStudentName, rollNumber, studentName, type SetupInput } from "../data/types";

export function rosterLines(value: string): SetupInput["classes"][number]["students"] {
  return value.split(/\r?\n/).filter((line) => line.trim()).map((raw) => {
    const tabbed = /^\s*(\d+)\t(.+)$/.exec(raw);
    if (tabbed) return { rollNo: Number(tabbed[1]), name: normalizeStudentName(tabbed[2]) };
    const line = normalizeStudentName(raw);
    const numbered = /^(\d+)(?:\.\s*|\s+)(\D.*)$/.exec(line);
    return numbered ? { rollNo: Number(numbered[1]), name: numbered[2] } : line;
  });
}

export function csvRoster(source: string) {
  const result = Papa.parse<string[]>(source, { skipEmptyLines: "greedy" });
  if (!result.data.length || result.errors.some(({ type }) => type !== "Delimiter")) throw new Error("CSV");
  const normalize = (value: string) => value.trim().toLowerCase().replace(/^\uFEFF/, "").replace(/[_-]/g, " ");
  const header = result.data[0].map(normalize);
  const column = (values: string[]) => header.findIndex((value) => values.includes(value));
  const first = column(["име", "ime", "first name"]);
  const last = column(["презиме", "prezime", "last name"]);
  const full = column(["име и презиме", "презиме и име", "ime i prezime", "prezime i ime", "full name", "name"]);
  const number = column(["редни број", "број", "р. бр.", "redni broj", "broj", "roll no.", "roll no", "roll number", "#"]);
  const names = full >= 0 ? [full] : [first, last].filter((index) => index >= 0).sort((a, b) => a - b);
  const hasHeader = names.length > 0 || number >= 0;
  const rows = result.data.slice(hasHeader ? 1 : 0);
  const used = new Set<number>();
  if (!rows.length) throw new Error("CSV");
  return rows.map((row) => {
    const numberColumn = hasHeader ? number : row.length > 1 && /^\d+$/.test(row[0].trim()) ? 0 : -1;
    const indexes = names.length ? names : row.map((_, index) => index).filter((index) => index !== numberColumn).slice(0, 2);
    const parts = indexes.map((index) => row[index] ?? "");
    const name = parts.join(" ");
    if (parts.some((part) => !part.trim()) || /[\r\n\t]/.test(name) || !studentName.safeParse(name).success) throw new Error("CSV");
    if (numberColumn < 0) return normalizeStudentName(name);
    const raw = row[numberColumn]?.trim() ?? "";
    const roll = Number(raw);
    if (!/^\d+$/.test(raw) || !rollNumber.safeParse(roll).success || used.has(roll)) throw new Error("CSV");
    used.add(roll);
    return roll + "\t" + normalizeStudentName(name);
  });
}
