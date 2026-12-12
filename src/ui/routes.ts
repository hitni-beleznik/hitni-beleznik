export const screens = ["/t/", "/t/setup/", "/t/lesson/new/", "/t/log/", "/t/roster/", "/t/student/", "/t/export/", "/t/settings/"];
export function href(path: string, values: Record<string, string | undefined> = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
  const query = params.toString();
  return query ? `${path}#${query}` : path;
}

export function selectedAssignment<T extends { id: string }>(list: T[], id: string | null) {
  return id === null ? (list.length === 1 ? list[0] : undefined) : list.find((item) => item.id === id);
}
