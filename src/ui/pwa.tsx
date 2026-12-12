"use client";

import { Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { useRegister } from "./context";
import { backupDate, useBackupDownload, useBackupStatus } from "./backup";
import { Button, Notice } from "./primitives";

interface InstallEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

let visitResult: Promise<boolean> | undefined;
let dismissed = false;
let nativeInstall: InstallEvent | undefined;
let persistenceRequest: Promise<boolean> | undefined;
async function requestPersistence() {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return await navigator.storage?.persist?.() === true;
  } catch { return false; }
}
function visit() {
  visitResult ??= Promise.resolve().then(() => {
    try {
      const visits = Number(localStorage.getItem("hitni-visits") ?? 0) + 1;
      localStorage.setItem("hitni-visits", String(visits));
      return visits >= 2 && !localStorage.getItem("hitni-install-hidden")
        && !matchMedia("(display-mode: standalone)").matches
        && !(navigator as Navigator & { standalone?: boolean }).standalone;
    } catch { return false; }
  });
  return visitResult;
}

export function InstallPrompt() {
  const { text, state } = useRegister();
  const configured = Boolean(state?.school);
  const status = useBackupStatus();
  const backup = useBackupDownload();
  const [persisted, setPersisted] = useState<boolean>();
  const [instructions, setInstructions] = useState(false);
  useEffect(() => {
    if (!configured) return;
    persistenceRequest ??= requestPersistence();
    let current = true;
    void persistenceRequest.then((value) => { if (current) setPersisted(value); });
    return () => { current = false; };
  }, [configured]);
  const [event, setEvent] = useState<InstallEvent>();
  const [show, setShow] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const install = (next: Event) => { next.preventDefault(); nativeInstall = next as InstallEvent; setEvent(nativeInstall); };
    const installed = () => {
      dismissed = true;
      nativeInstall = undefined;
      setShow(false);
      setEvent(undefined);
      persistenceRequest = requestPersistence();
      void persistenceRequest.then(setPersisted);
    };
    window.addEventListener("beforeinstallprompt", install);
    window.addEventListener("appinstalled", installed);
    let active = true;
    void visit().then((eligible) => {
      if (active) { setShow(eligible && !dismissed); setEvent(nativeInstall); }
    });
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", install);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  function install() {
    if (!event) { setInstructions(true); return; }
    void event.prompt().then(({ outcome }) => {
      nativeInstall = undefined;
      setEvent(undefined);
      if (outcome === "accepted") { dismissed = true; setShow(false); }
    }, () => {
      nativeInstall = undefined;
      setEvent(undefined);
      setInstructions(true);
    });
  }

  return <>
    {offline && <Notice variant="warning">{text("Радите без интернета. Уноси се чувају на овом уређају.")}</Notice>}
    {configured && (persisted === false || status?.value?.reminder) && <Notice variant="warning">
      <div className="stack gap-2">
        {persisted === false && <p>{text("Прегледач може да уклони локалне податке. Додајте бележник на почетни екран и редовно преузимајте резервну копију.")}</p>}
        {status?.value?.reminder && <p>{text("Време је за нову резервну копију бележника.")}</p>}
        {status?.value && <p className="text-sm">{text(backupDate(status.value.lastBackupAt))}</p>}
        <div className="row">
          {persisted === false && <Button onClick={install}>{text("Додај на почетни екран")}</Button>}
          <Button onClick={backup.save} disabled={backup.busy}>{text("Направи копију сада")}</Button>
        </div>
        {instructions && persisted === false && <p role="status">{text("У менију прегледача или менију за дељење изаберите „Додај на почетни екран“ или „Инсталирај“.")}</p>}
        {backup.error && <p role="alert">{text(backup.error)}</p>}
      </div>
    </Notice>}
    {show && (!configured || persisted === true) && <div className="notice notice-info between">
      <span className="row"><Smartphone size={18} aria-hidden="true" />{text(event
        ? "Инсталирајте бележник за бржи приступ." : "Бележник можете додати на почетни екран преко менија прегледача.")}</span>
      <div className="row">{event && <Button onClick={install}>{text("Инсталирај")}</Button>}
        <Button variant="ghost" onClick={() => { dismissed = true; try { localStorage.setItem("hitni-install-hidden", "1"); } catch { /* Storage may be disabled. */ } setShow(false); }}>{text("Сакриј подсетник")}</Button></div>
    </div>}
  </>;
}
