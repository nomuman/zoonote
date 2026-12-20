import { initialAnimals } from "./animals.ts";
import {
  datedId,
  normalized,
  validJournal,
  writeJournal,
  type Journal,
  type Note,
  type Session,
} from "./notebook.ts";

export const maxBackupBytes = 20 * 1024 * 1024;

function journalData(journal: Journal): Journal {
  return {
    species: journal.species.map(({ id, name, area, reading, category, note }) => ({
      id,
      name,
      area,
      ...(reading !== undefined ? { reading } : {}),
      ...(category !== undefined ? { category } : {}),
      ...(note !== undefined ? { note } : {}),
    })),
    sightings: journal.sightings.map(({ date, time, id }) => ({ date, time, id })),
    favorite: journal.favorite,
    nextVisit: journal.nextVisit,
    notes: journal.notes.map(({ date, time, area, text, id, title }) => ({
      date,
      time,
      area,
      text,
      id,
      ...(title !== undefined ? { title } : {}),
    })),
  };
}

export function backupText(journal: Journal) {
  return JSON.stringify({ format: "ZooNote", version: 1, data: journalData(journal) });
}

function readBackup(raw: string): Journal {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("ファイルを読み取れません。バックアップ用のJSONを選んでください。");
  }
  if (!value || typeof value !== "object" || !("format" in value) || value.format !== "ZooNote")
    throw new Error("ZooNoteのバックアップ用ファイルを選んでください。");
  if (!("version" in value) || value.version !== 1)
    throw new Error("このバージョンのバックアップには対応していません。");
  if (!("data" in value) || !validJournal(value.data))
    throw new Error("記録の形式や日付に誤りがあります。ファイルを確認してください。");
  const journal = value.data;
  if (journal.notes.some(({ id }) => id <= 0))
    throw new Error("メモの番号に誤りがあります。ファイルを確認してください。");
  const animals = [...initialAnimals, ...journal.species];
  const known = new Set(animals.map((animal) => animal.id));
  if (
    new Set(animals.map((animal) => normalized(animal.name))).size !== animals.length ||
    journal.species.some(({ name, area }) => name.length > 50 || area.length > 50) ||
    journal.sightings.some(({ id }) => !known.has(id)) ||
    journal.favorite.some((id) => !known.has(id)) ||
    journal.nextVisit.some((id) => !known.has(id))
  )
    throw new Error("動物の名前や記録の対応が正しくありません。");
  return journalData(journal);
}

function newNotes(current: Note[], incoming: Note[]) {
  const key = (n: Note) => JSON.stringify([n.date, n.time, n.area, n.text, n.title]);
  const counts = new Map<string, number>();
  const used = new Set<string>();
  for (const note of current) {
    const content = key(note);
    counts.set(content, (counts.get(content) ?? 0) + 1);
    used.add(datedId(note));
  }

  const notes: Note[] = [];
  let nextId = 1;
  for (const note of incoming) {
    const content = key(note);
    const copies = counts.get(content) ?? 0;
    if (copies > 0) {
      counts.set(content, copies - 1);
      continue;
    }
    const row = { ...note };
    while (used.has(datedId(row))) row.id = nextId++;
    used.add(datedId(row));
    notes.push(row);
  }
  return notes;
}

function mergeAnimals(current: Journal, input: Journal) {
  const animals = [...initialAnimals, ...current.species];
  const names = new Map(animals.map(({ id, name }) => [normalized(name), id]));
  let nextId = animals.reduce((max, a) => Math.max(max, a.id), 0);
  const ids = new Map<number, number>();
  const species: Journal["species"] = [];
  for (const animal of input.species) {
    const existing = names.get(normalized(animal.name));
    const id = existing ?? ++nextId;
    ids.set(animal.id, id);
    if (existing === undefined) species.push({ ...animal, id });
  }

  const remap = (id: number) => ids.get(id) ?? id;
  const seen = new Set(current.sightings.map(datedId));
  const sightings = input.sightings
    .map((s) => ({ ...s, id: remap(s.id) }))
    .filter((s) => !seen.has(datedId(s)));
  function newMarks(mark: "favorite" | "nextVisit") {
    const existing = new Set(current[mark]);
    return input[mark].map(remap).filter((id) => !existing.has(id));
  }
  return { species, sightings, favorite: newMarks("favorite"), nextVisit: newMarks("nextVisit") };
}

export function previewBackup(current: Journal, raw: string) {
  const input = readBackup(raw);
  const { species, sightings, favorite, nextVisit } = mergeAnimals(current, input);
  const notes = newNotes(current.notes, input.notes);

  const journal: Journal = {
    species: [...current.species, ...species],
    sightings: [...current.sightings, ...sightings],
    favorite: [...current.favorite, ...favorite],
    nextVisit: [...current.nextVisit, ...nextVisit],
    notes: [...current.notes, ...notes],
  };
  const added = {
    species: species.length,
    sightings: sightings.length,
    favorite: favorite.length,
    nextVisit: nextVisit.length,
    notes: notes.length,
  };
  return {
    original: current,
    journal,
    added,
    count: Object.values(added).reduce((n, value) => n + value, 0),
  };
}
export type BackupPlan = ReturnType<typeof previewBackup>;
type Outcome = "saved" | "empty" | "changed" | "unavailable" | "conflict";

export function applyBackup(
  storage: Parameters<typeof writeJournal>[0],
  session: Session,
  plan: BackupPlan,
): { outcome: Outcome; session: Session } {
  if (session.status !== "ready") return { outcome: session.status, session };
  if (session.journal !== plan.original) return { outcome: "changed", session };
  if (plan.count === 0) return { outcome: "empty", session };
  const next = writeJournal(storage, session, plan.journal);
  if (next.status === "conflict") return { outcome: "conflict", session: { ...session, status: "conflict" } };
  if (next.status !== "ready") return { outcome: "unavailable", session };
  return { outcome: "saved", session: next };
}
