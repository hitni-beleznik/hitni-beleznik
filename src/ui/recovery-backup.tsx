"use client";

import { useState } from "react";
import { readRecoverableBackups, type RecoverableBackup } from "@/data/local";
import { localDate } from "@/data/types";
import { formatDate } from "./context";
import { download } from "./download";
import { Button, Notice } from "./primitives";

export function RecoveryBackup({ text, buttonLabel = "Преузми резервну копију" }: { text: (value: string) => string; buttonLabel?: string }) {
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"idle" | "failed" | "empty">("idle");
  const [choices, setChoices] = useState<RecoverableBackup[]>();

  function save(item: RecoverableBackup) {
    const name = item.source === "local"
      ? "hitni-beleznik-" + localDate() + ".json"
      : "hitni-beleznik-kopija-za-vracanje-" + (item.savedAt ? item.savedAt.slice(0, 10) : localDate()) + ".json";
    download(JSON.stringify(item.data, null, 2), "application/json", name);
  }

  async function start() {
    setBusy(true);
    setState("idle");
    try {
      const found = await readRecoverableBackups();
      if (!found.length) setState("empty");
      else if (found.length === 1) save(found[0]);
      else setChoices(found);
    } catch {
      setState("failed");
    } finally {
      setBusy(false);
    }
  }

  const label = (item: RecoverableBackup) => item.source === "local"
    ? text("Преузми тренутни бележник")
    : text("Преузми копију за враћање" + (item.savedAt ? " од " + formatDate(item.savedAt.slice(0, 10)) : ""));

  return <>
    {choices
      ? choices.map((item) => <Button key={item.source} onClick={() => save(item)}>{label(item)}</Button>)
      : <Button disabled={busy} onClick={() => { void start(); }}>{text(buttonLabel)}</Button>}
    {choices && <Notice>{text("Пронађена су два скупа података. Преузмите оба ако нисте сигурни који вам треба.")}</Notice>}
    {state === "empty" && <Notice>{text("На овом уређају нема сачуваних података бележника.")}</Notice>}
    {state === "failed" && <Notice variant="error">{text("Резервна копија није доступна. Проверите да ли прегледач дозвољава приступ локалним подацима.")}</Notice>}
  </>;
}
