export function download(contents: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 40_000);
}

export function asCsv(rows: (string | number)[][]) {
  return "\uFEFF" + rows.map((row) => row.map((field) => {
    // Keep user text inert in spreadsheets when a cell begins with a formula prefix.
    const string = String(field);
    const safe = typeof field === "string" && (/^[\t\r\n]/.test(string) || /^\s*[=+\-@]/.test(string)) ? "'" + string : string;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(";")).join("\r\n");
}
