import { useEffect, useState } from "react";
import { applyBackup, type BackupPlan } from "../lib/backup";
import {
  browserStorage,
  clearJournal,
  emptyJournal,
  journalKey,
  localDate,
  openJournal,
  writeJournal,
  type Journal,
  type Session,
} from "../lib/notebook";

export function useJournal() {
  const [session, setSession] = useState<Session | null>(null);
  const [today, setToday] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [journalAtStart] = useState(emptyJournal);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const updateDay = () => setToday(localDate());
    const start = window.setTimeout(() => {
      updateDay();
      setSession(openJournal(browserStorage()));
    }, 0);
    const timer = window.setInterval(updateDay, 30000);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== journalKey && event.key !== null) return;
      setSession((current) =>
        current?.status === "ready" && current.revision !== event.newValue
          ? { ...current, status: "conflict" }
          : current,
      );
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", updateDay);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(start);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", updateDay);
    };
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 3400);
    return () => window.clearTimeout(timer);
  }, [message]);

  function save(book: Journal, label: string) {
    if (!session) return;
    const fresh = writeJournal(browserStorage(), session, book);
    setSession(fresh);
    setMessage(
      fresh.status === "ready" ? label : "このページを閉じると変更が失われます。記録を書き出してください。",
    );
  }

  function restore(plan: BackupPlan) {
    if (!session) return "unavailable";
    const result = applyBackup(browserStorage(), session, plan);
    setSession(result.session);
    return result.outcome;
  }

  function clear() {
    if (!session) return false;
    const next = clearJournal(browserStorage(), session);
    setSession(next);
    if (next.status !== "ready") return false;
    setSelected(null);
    setMessage("このブラウザの記録を削除しました");
    return true;
  }

  return {
    journal: session?.journal ?? journalAtStart,
    status: session?.status ?? "loading",
    date: selected ?? today,
    today,
    selectDate: setSelected,
    save,
    restore,
    clear,
    message,
    setMessage,
  };
}
