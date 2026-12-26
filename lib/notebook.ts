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

export function isVisitDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function localDate(value = new Date()) {
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${value.getFullYear()}-${month}-${day}`;
}

function flags(value: unknown): value is AnimalFlags {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(row.id) &&
    typeof row.time === "string" &&
    ["seen", "favorite", "nextVisit"].every((key) => typeof row[key] === "boolean")
  );
}

function readLegacy(storage: NotebookStore): Session {
  const journal = emptyJournal();
  let failed = false;
  function array(key: string): unknown[] {
    try {
      const parsed: unknown = JSON.parse(storage.getItem(key) ?? "[]");
      if (Array.isArray(parsed)) return parsed;
    } catch {
      failed = true;
    }
    failed = true;
    return [];
  }
  for (const row of array(animalsKey)) {
    if (!flags(row)) {
      failed = true;
      continue;
    }
    if (row.seen) journal.sightings.push({ date: "", id: row.id, time: row.time });
    if (row.favorite) journal.favorite.push(row.id);
    if (row.nextVisit) journal.nextVisit.push(row.id);
  }
  for (const row of array(logsKey)) {
    if (!validLog(row)) {
      failed = true;
      continue;
    }
    const { id, time, area, text, title } = row;
    const date = isVisitDate(title) ? title : "";
    journal.notes.push({ date, id, time, area, text, ...(!date && title ? { title } : {}) });
  }
  return { journal, revision: null, status: failed || !validJournal(journal) ? "unavailable" : "ready" };
}

export type Note = Pick<VisitLog, "id" | "time" | "text" | "area"> & { date: string; title?: string };
export type Sighting = { date: string; time: string; id: number };
export type Animal = {
  id: number;
  name: string;
  area: string;
  reading?: string;
  category?: string;
  note?: string;
};
export type Journal = {
  species: Animal[];
  sightings: Sighting[];
  notes: Note[];
  favorite: number[];
  nextVisit: number[];
};
type NotebookStore = Pick<Storage, "getItem" | "setItem">;
export type Session = {
  journal: Journal;
  status: "ready" | "unavailable" | "conflict";
  revision: string | null;
};
export const journalKey = "zoonote-journal-v2";

export function emptyJournal(): Journal {
  return { species: [], sightings: [], favorite: [], nextVisit: [], notes: [] };
}

function validSighting(value: unknown): value is Sighting {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(item.id) &&
    typeof item.time === "string" &&
    (item.date === "" || isVisitDate(item.date))
  );
}

function validNote(value: unknown): value is Note {
  return (
    validSighting(value) &&
    "text" in value &&
    typeof value.text === "string" &&
    "area" in value &&
    typeof value.area === "string" &&
    (!("title" in value) || typeof value.title === "string")
  );
}

function unique(values: readonly (number | string)[]) {
  return new Set(values).size === values.length;
}

export function datedId(item: Sighting) {
  return item.date + "/" + item.id;
}

export function validJournal(value: unknown): value is Journal {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    Array.isArray(row.species) &&
    row.species.every(
      (species) =>
        species &&
        Number.isSafeInteger(species.id) &&
        species.id > 6 &&
        typeof species.area === "string" &&
        typeof species.name === "string" &&
        species.name.trim() &&
        ["reading", "category", "note"].every(
          (key) => species[key] === undefined || typeof species[key] === "string",
        ),
    ) &&
    unique(row.species.map((animal) => animal.id)) &&
    Array.isArray(row.sightings) &&
    row.sightings.every(validSighting) &&
    unique(row.sightings.map(datedId)) &&
    Array.isArray(row.notes) &&
    row.notes.every(validNote) &&
    unique(row.notes.map(datedId)) &&
    Array.isArray(row.favorite) &&
    row.favorite.every(Number.isSafeInteger) &&
    unique(row.favorite) &&
    Array.isArray(row.nextVisit) &&
    row.nextVisit.every(Number.isSafeInteger) &&
    unique(row.nextVisit)
  );
}

export function openJournal(storage: NotebookStore | null): Session {
  try {
    const revision = storage?.getItem(journalKey) ?? null;
    if (revision !== null) {
      const parsed: unknown = JSON.parse(revision);
      if (!validJournal(parsed)) return { journal: emptyJournal(), status: "unavailable", revision };
      return { journal: parsed, status: "ready", revision };
    }
    if (storage) return readLegacy(storage);
    return { journal: emptyJournal(), status: "unavailable", revision: null };
  } catch {
    return { journal: emptyJournal(), status: "unavailable", revision: null };
  }
}

export function writeJournal(storage: NotebookStore | null, session: Session, journal: Journal): Session {
  if (!storage || session.status !== "ready" || !validJournal(journal))
    return { ...session, journal, status: session.status === "conflict" ? "conflict" : "unavailable" };
  try {
    if (storage.getItem(journalKey) !== session.revision) return { ...session, journal, status: "conflict" };
    const revision = JSON.stringify(journal);
    storage.setItem(journalKey, revision);
    return { status: "ready", revision, journal };
  } catch {
    return { ...session, journal, status: "unavailable" };
  }
}

export function toggleMark(
  journal: Journal,
  date: string,
  id: number,
  mark: "seen" | "favorite" | "nextVisit",
  time = "",
): Journal {
  if (mark === "seen") {
    const sightings = journal.sightings.filter((item) => item.date !== date || item.id !== id);
    if (sightings.length === journal.sightings.length) sightings.push({ date, id, time });
    return { ...journal, sightings };
  }
  const values = journal[mark];
  return {
    ...journal,
    [mark]: values.includes(id) ? values.filter((value) => value !== id) : [...values, id],
  };
}

export function visitFor(journal: Journal, date: string) {
  return {
    sightings: journal.sightings.filter((item) => item.date === date),
    notes: journal.notes.filter((item) => item.date === date),
  };
}

export function visitHistory(journal: Journal) {
  type Visit = { date: string; sightings: Sighting[]; notes: Note[] };
  const visits = new Map<string, Visit>();
  function day(date: string) {
    let visit = visits.get(date);
    if (!visit) {
      visit = { date, sightings: [], notes: [] };
      visits.set(date, visit);
    }
    return visit;
  }
  for (const row of journal.sightings) day(row.date).sightings.push(row);
  for (const note of journal.notes) day(note.date).notes.push(note);
  return [...visits.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function recordedDates(journal: Journal) {
  return visitHistory(journal).map(({ date }) => date);
}

function sameNote(a: Note, b: Note) {
  return a.id === b.id && a.date === b.date;
}

export function putNote(journal: Journal, note: Note): Journal {
  const text = note.text.trim();
  if (!text) return journal;
  const exists = journal.notes.some((other) => sameNote(other, note));
  const notes = exists
    ? journal.notes.map((row) => (sameNote(row, note) ? { ...row, area: note.area, text } : row))
    : [{ ...note, text }, ...journal.notes];
  return { ...journal, notes };
}

export function removeNote(journal: Journal, note: Note): Journal {
  return { ...journal, notes: journal.notes.filter((row) => !sameNote(row, note)) };
}

export function journalText(journal: Journal, animals: ReadonlyArray<{ id: number; name: string }>) {
  const names = new Map(animals.map(({ id, name }) => [id, name]));
  const nameOf = (id: number) => names.get(id) ?? "動物名不明";
  const lines = [
    "どうぶつ園ノート",
    "お気に入り　" + (journal.favorite.map(nameOf).join("、") || "なし"),
    "次回見たい　" + (journal.nextVisit.map(nameOf).join("、") || "なし"),
  ];
  for (const visit of visitHistory(journal)) {
    lines.push("", visit.date || "日付不明");
    for (const row of visit.sightings) lines.push([row.time, nameOf(row.id)].filter(Boolean).join(" "));
    for (const note of visit.notes)
      lines.push([note.time, note.area, note.title].filter(Boolean).join(" "), note.text);
  }
  return lines.join("\n") + "\n";
}

export function normalized(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[ぁ-ゖ]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 0x60));
}

export function animalSearchText(animal: Animal) {
  return normalized([animal.name, animal.reading, animal.area].join(" "));
}

export function matchingAnimal(animal: Animal, query: string) {
  const text = animalSearchText(animal);
  return normalized(query)
    .split(/\s+/)
    .every((term) => text.includes(term));
}

export function searchVisits(days: ReturnType<typeof visitHistory>, animals: Animal[], query: string) {
  const terms = [...new Set(normalized(query).split(/\s+/).filter(Boolean))];
  if (!terms.length) return days.map((day) => ({ ...day, excerpt: day.notes[0] }));
  const names = new Map<number, string>();
  const subjects = new Map<string, { name: string; text: string }>();
  for (const animal of animals) {
    const text = animalSearchText(animal);
    names.set(animal.id, text);
    subjects.set(normalized(animal.name), {
      name: normalized([animal.name, animal.reading].join(" ")),
      text,
    });
  }
  return days.flatMap((day) => {
    const words = terms.filter((term) => !day.date.includes(term));
    if (!words.length) return [{ ...day, excerpt: day.notes[0] }];
    const seen = day.sightings.map(({ id }) => names.get(id)).join(" ");
    const remaining = words.filter((term) => !seen.includes(term));
    const notes = day.notes.map((note) => {
      const area = normalized(note.area);
      const animal = subjects.get(area);
      const text = (animal?.text ?? area) + " " + normalized([note.title, note.text].join(" "));
      return { note, animal, text };
    });
    if (!remaining.every((term) => notes.some(({ text }) => text.includes(term)))) return [];

    // 全語がそろうメモは動物名・英名で一致した語数を優先し、エリアだけの一致は本文より上に置く。
    // 同順位なら、先に見つけた新しいメモを開く。
    let best: (typeof notes)[number] | undefined;
    let bestRank = -1;
    for (const row of notes) {
      if (!words.every((term) => row.text.includes(term))) continue;
      const nameHits = words.filter((term) => row.animal?.name.includes(term)).length;
      const rank = words.some((term) => row.animal?.text.includes(term)) ? 1 + nameHits : 0;
      if (rank > bestRank) {
        best = row;
        bestRank = rank;
      }
    }
    const first = remaining[0] ?? words[0];
    const match = best ?? notes.find(({ text }) => text.includes(first));
    return [{ ...day, excerpt: match?.note ?? day.notes[0] }];
  });
}

function availableName(journal: Journal, standard: Animal[], name: string, except?: number) {
  return (
    name.length > 0 &&
    name.length <= 50 &&
    ![...standard, ...journal.species].some(
      (row) => row.id !== except && normalized(row.name) === normalized(name),
    )
  );
}

export function addAnimal(journal: Journal, standard: Animal[], input: string, area: string): Journal {
  const name = input.normalize("NFKC").trim();
  if (!availableName(journal, standard, name) || area.trim().length > 50) return journal;
  const id = 1 + Math.max(6, ...standard.map((row) => row.id), ...journal.species.map((row) => row.id));
  return { ...journal, species: [...journal.species, { id, name, area: area.trim() }] };
}

export function renameAnimal(
  journal: Journal,
  standard: Animal[],
  id: number,
  input: string,
  area: string,
): Journal {
  const name = input.normalize("NFKC").trim();
  if (!availableName(journal, standard, name, id) || area.trim().length > 50) return journal;
  return {
    ...journal,
    species: journal.species.map((row) => (row.id === id ? { ...row, name, area: area.trim() } : row)),
  };
}

export function clearJournal(
  storage: Pick<Storage, "getItem" | "removeItem"> | null,
  session: Session,
): Session {
  if (!storage || session.status !== "ready") return session;
  try {
    if (storage.getItem(journalKey) !== session.revision) return { ...session, status: "conflict" };
    for (const key of [animalsKey, logsKey, journalKey]) storage.removeItem(key);
    return { journal: emptyJournal(), status: "ready", revision: null };
  } catch {
    return { ...session, status: "unavailable" };
  }
}

// visitHistory yields newest dates first. Use one saved note per day and species.
export function memoryPairs(days: ReturnType<typeof visitHistory>, animals: Animal[]) {
  const known = new Map(animals.map(({ name }) => [normalized(name), name]));
  const alternative = new Map<string, Note>();
  const pairs = new Map<string, { animal: string; first: Note; last: Note }>();
  for (const day of days) {
    if (!day.date) continue;
    for (const note of day.notes) {
      const key = normalized(note.area);
      const animal = known.get(key);
      if (!animal || key === "来園メモ" || !note.text.trim()) continue;
      const pair = pairs.get(animal);
      if (!pair) pairs.set(animal, { animal, first: note, last: note });
      else if (day.date === pair.last.date) {
        if (!alternative.has(animal) && note.text.trim() !== pair.last.text.trim()) {
          alternative.set(animal, note);
        }
      } else if (day.date !== pair.first.date) {
        const other = alternative.get(animal);
        if (note.text.trim() !== pair.last.text.trim()) pair.first = note;
        else if (other && pair.first === pair.last) {
          // A later note repeated an old observation. Keep the distinct one from that visit.
          pair.last = other;
          pair.first = note;
        }
      }
    }
  }
  return [...pairs.values()].filter(({ first, last }) => first.date !== last.date);
}

export function midwayMemory(
  days: ReturnType<typeof visitHistory>,
  { animal, first, last }: ReturnType<typeof memoryPairs>[number],
) {
  const midpoint = (Date.parse(first.date) + Date.parse(last.date)) / 2;
  const name = normalized(animal);
  const skip = new Set(["", first.text.trim(), last.text.trim()]);
  let closest: Note | undefined;
  let distance = Infinity;
  for (const day of days) {
    if (day.date <= first.date || day.date >= last.date) continue;
    const gap = Math.abs(Date.parse(day.date) - midpoint);
    if (gap > distance || (gap === distance && closest && day.date > closest.date)) continue;
    const note = day.notes.find(
      (item) => normalized(item.area) === name && !skip.has(item.text.trim()),
    );
    if (note) {
      closest = note;
      distance = gap;
    }
  }
  return closest;
}
