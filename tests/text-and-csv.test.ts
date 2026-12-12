import { expect, it } from "vitest";
import { asCsv } from "../src/ui/download";
import { csvRoster, rosterLines } from "../src/ui/roster-csv";
import { countLabel, translate } from "../src/ui/serbian";

it("transliterates all-caps digraphs anywhere in a word", () => {
  expect(translate("КРАЉ, КОЊ, БЕЏ, ЊЕГОШ, Љубица, Његош, Џез, љ њ џ")).toBe("KRALJ, KONJ, BEDŽ, NJEGOŠ, Ljubica, Njegoš, Džez, lj nj dž");
});

it("uses Serbian plural categories, including 11 and 21", () => {
  expect([1, 2, 5, 11, 21, 24].map((n) => countLabel(n, "absence")))
    .toEqual(["1 изостанак", "2 изостанка", "5 изостанака", "11 изостанака", "21 изостанак", "24 изостанка"]);
});

it("escapes quotes and newlines and neutralizes spreadsheet formulas", () => {
  expect(asCsv([["А;Б", '„А“ и "Б"', "први\nдруги", " =2+2", -2], ["\t=4", "@name"]]))
    .toBe('\uFEFF"А;Б";"„А“ и ""Б""";"први\nдруги";"\' =2+2";"-2"\r\n"\'\t=4";"\'@name"');
});

it("imports roster names in their column order and preserves explicit roll numbers", () => {
  expect(csvRoster('\uFEFFредни број;презиме;име\n7;"Јовић";"Лука"\n2;"Антић";"Ива"'))
    .toEqual(["7\tЈовић Лука", "2\tАнтић Ива"]);
  expect(rosterLines("7\t2 Марко")).toEqual([{ name: "2 Марко", rollNo: 7 }]);
  expect(rosterLines("7\tЈовић  Лука\n2\tАнтић Ива")).toEqual([{ name: "Јовић Лука", rollNo: 7 }, { name: "Антић Ива", rollNo: 2 }]);
  expect(csvRoster('Име и презиме\n"Мина  Костић"\n')).toEqual(["Мина Костић"]);
  expect(csvRoster("Мина Костић\nИва Антић")).toEqual(["Мина Костић", "Ива Антић"]);
});

it.each(["", 'име и презиме\n"незатворено', "редни број;име и презиме\n2;Ива\n2;Мина", "редни број;име и презиме\n0;Ива", "презиме;име\nИва;"])("rejects malformed roster CSV %j", (source) => {
  expect(() => csvRoster(source)).toThrow();
});

it("recognizes space, dot and tab roll numbers in pasted rosters", () => {
  expect(rosterLines(" 3 Марко  Марковић \n 4. Ива Антић\n5\tЛука Јовић\n  Мина  Костић  ")).toEqual([
    { rollNo: 3, name: "Марко Марковић" }, { rollNo: 4, name: "Ива Антић" },
    { rollNo: 5, name: "Лука Јовић" }, "Мина Костић",
  ]);
});
