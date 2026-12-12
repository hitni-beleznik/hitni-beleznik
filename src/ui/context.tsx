"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { LocalDataLayer } from "@/data/local";
import { EDIT_WINDOW_MS, localDate, RegisterError, type Backup, type DataLayer, type Preferences } from "@/data/types";

import { translate } from "./serbian";

const messages = {
  invalid: "Проверите обавезна поља и унете вредности.",
  "block-period": "Блок час не може да почне у 12. термину јер заузима два узастопна термина.",
  slot: "За овај датум и редни број већ постоји час у одељењу.",
  "restore-changed": "Копија за враћање је промењена у другој картици. Поново учитајте подешавања.",
  locked: "Запис је закључан. Измене су могуће само у првих 30 минута.",
  corrected: "Оцена је већ део исправке.",
  missing: "Запис није пронађен. Вратите се на почетну страну.",
  backup: "Датотека није исправна резервна копија овог бележника.",
  "backup-time": "Копија има записе више од 48 сати у будућности. Проверите датум и време на уређајима.",
  duplicate: "Ова ознака или ставка је већ унета.",
  conflict: "Исти идентификатор већ припада другом запису.",
};
export const errorText = (error: unknown) => error instanceof RegisterError ? messages[error.code] : "Операција није успела. Покушајте поново.";

export function formatDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}.`;
}

export const averageText = (value: number | null) => value === null ? "—" : new Intl.NumberFormat("sr", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

type RegisterState = { school: Backup["school"]; preferences: Preferences; version: number };
type RegisterContext = {
  data: DataLayer; state?: RegisterState; failure?: string; text: (value: string) => string;
  refresh: () => Promise<void>; toast: string; notify: (message: string) => void;
};
const Context = createContext<RegisterContext | undefined>(undefined);

export function RegisterProvider({ children }: { children: ReactNode }) {
  const [data] = useState<DataLayer>(() => new LocalDataLayer());
  const [state, setState] = useState<RegisterState>();
  const [failure, setFailure] = useState<string>();
  const [toast, setToast] = useState("");
  const refresh = useCallback(async () => {
    try {
      const [school, preferences] = await Promise.all([data.getSchool(), data.getPreferences()]);
      setState((previous) => ({ school, preferences, version: (previous?.version ?? 0) + 1 }));
      setFailure(undefined);
    } catch (error) {
      setFailure(error instanceof RegisterError && error.code === "backup"
        ? "Локални записи имају неочекиван формат." : errorText(error));
    }
  }, [data]);
  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);
  useEffect(() => {
    if (!state) return;
    document.documentElement.lang = state.preferences.script === "latn" ? "sr-Latn" : "sr-Cyrl";
    document.documentElement.dataset.theme = state.preferences.theme;
  }, [state]);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timeout);
  }, [toast]);

  const text = useCallback((value: string) => state?.preferences.script === "latn" ? translate(value) : value, [state?.preferences.script]);
  return <Context.Provider value={{ data, state, failure, text, refresh, toast, notify: setToast }}>{children}</Context.Provider>;
}

export function useRegister() {
  const context = useContext(Context);
  if (!context) throw new Error("Missing register provider");
  return context;
}

export function useResource<T>(key: string, read: (data: DataLayer) => Promise<T>) {
  const { data, state } = useRegister();
  const version = state?.version;
  const [result, setResult] = useState<{ key: string; version: number | undefined; value?: T; error?: string }>();
  const readRef = useRef(read);
  useEffect(() => { readRef.current = read; }, [read]);
  useEffect(() => {
    let current = true;
    Promise.resolve().then(() => readRef.current(data)).then(
      (value) => { if (current) setResult({ key, version, value }); },
      (error: unknown) => { if (current) setResult({ key, version, error: errorText(error) }); },
    );
    return () => { current = false; };
  }, [key, version, data]);
  return result?.key === key ? { ...result, updating: result.version !== version } : undefined;
}

export function useMutation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (error) { setError(errorText(error)); }
    finally { running.current = false; setBusy(false); }
  }
  return { busy, error, setError, run };
}

export function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, Math.min(EDIT_WINDOW_MS, 5000));
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return now;
}

// An untouched date follows the local calendar. Explicit dates, including blank input, stay put.
export const useToday = () => localDate(new Date(useClock()));

export function useFormDate(initial?: string) {
  const today = useToday();
  const [picked, setPicked] = useState(initial);
  return [picked ?? today, setPicked] as const;
}
