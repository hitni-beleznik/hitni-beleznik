"use client";

import { localDate } from "@/data/types";
import { formatDate, useMutation, useRegister, useResource, useToday } from "./context";
import { download } from "./download";

export function useBackupStatus() {
  const today = useToday();
  return useResource("backup-status/" + today, (data) => data.getBackupStatus());
}

export function useBackupDownload() {
  const { data, notify, refresh } = useRegister();
  const mutation = useMutation();
  return { ...mutation, save: () => { void mutation.run(async () => {
    const at = new Date();
    const backup = await data.exportBackup();
    download(JSON.stringify(backup, null, 2), "application/json", "hitni-beleznik-" + localDate(at) + ".json");
    await data.markBackupDownloaded(at.toISOString());
    await refresh();
    notify("Преузимање резервне копије је покренуто.");
  }); } };
}

export function backupDate(at?: string) {
  return at ? "Последња резервна копија: " + formatDate(localDate(new Date(at))) : "Још нема преузете резервне копије.";
}
