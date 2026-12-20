type AnimalFlags = { id: number; seen: boolean; favorite: boolean; nextVisit: boolean; time: string };

export type VisitLog = {
  id: number;
  time: string;
  area: string;
  title: string;
  text: string;
  accent: string;
};

const animalsKey = "zoonote-animals-v1";
const logsKey = "zoonote-logs-v1";

export function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function validLog(value: unknown): value is VisitLog {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(row.id) &&
    ["time", "area", "title", "text", "accent"].every((key) => typeof row[key] === "string")
  );
}

export function openNotebook<T extends AnimalFlags>(storage: Pick<Storage, "getItem"> | null, defaults: T[]) {
  let animals = defaults;
  let logs: VisitLog[] = [];
  if (!storage) return { animals, logs, writable: false };
  let writable = true;
  try {
    const raw = storage.getItem(animalsKey);
    if (raw !== null) {
      const saved: unknown = JSON.parse(raw);
      if (
        !Array.isArray(saved) ||
        !saved.every(
          (row) =>
            row &&
            Number.isSafeInteger(row.id) &&
            typeof row.time === "string" &&
            ["seen", "favorite", "nextVisit"].every((key) => typeof row[key] === "boolean"),
        )
      ) {
        writable = false;
      } else {
        animals = defaults.map((animal) => {
          const state = saved.find((row) => row.id === animal.id);
          if (!state) return animal;
          const { seen, favorite, nextVisit, time } = state;
          return { ...animal, seen, favorite, nextVisit, time };
        });
      }
    }
  } catch {
    writable = false;
  }
  try {
    const saved: unknown = JSON.parse(storage.getItem(logsKey) ?? "[]");
    if (Array.isArray(saved)) {
      logs = saved.filter(validLog);
      if (logs.length !== saved.length) writable = false;
    } else {
      writable = false;
    }
  } catch {
    writable = false;
  }
  return { animals, logs, writable };
}

export function saveNotebook(
  storage: Pick<Storage, "setItem"> | null,
  animals: AnimalFlags[],
  logs: VisitLog[],
) {
  if (!storage) return false;
  try {
    storage.setItem(logsKey, JSON.stringify(logs));
    storage.setItem(animalsKey, JSON.stringify(animals));
    return true;
  } catch {
    return false;
  }
}
