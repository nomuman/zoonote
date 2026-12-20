import test from "node:test";
import assert from "node:assert/strict";
import {
  putNote,
  removeNote,
  journalText,
  addAnimal,
  matchingAnimal,
  renameAnimal,
  clearJournal,
  openJournal,
  writeJournal,
  emptyJournal,
  visitFor,
  recordedDates,
  toggleMark,
} from "../lib/notebook.ts";

const animals = [{ id: 1, seen: false, favorite: false, nextVisit: false, time: "" }];
const logs = [{ id: 3, area: "池", title: "観察", text: "見えた", accent: "sky", time: "12:30" }];

function storage() {
  const rows = new Map();
  return {
    getItem: (key) => rows.get(key) ?? null,
    setItem: (key, value) => rows.set(key, value),
  };
}

test("restore only recorded flags and valid notes, keeping unreadable data intact", () => {
  const db = storage();
  db.setItem("zoonote-animals-v1", JSON.stringify([{ ...animals[0], seen: true, name: "old label" }]));
  db.setItem("zoonote-logs-v1", JSON.stringify(logs));
  const restored = openJournal(db);
  assert.deepEqual(restored.journal.notes, [
    { id: 3, area: "池", date: "", title: "観察", text: "見えた", time: "12:30" },
  ]);
  assert.deepEqual(restored.journal.sightings, [{ id: 1, date: "", time: "" }]);
  for (const raw of ["{", "[null]", '[{"text":4}]']) {
    db.setItem("zoonote-logs-v1", raw);
    const damaged = openJournal(db);
    assert.equal(damaged.status, "unavailable");
    assert.deepEqual(damaged.journal.notes, []);
    assert.equal(damaged.journal.sightings.length, 1);
    assert.equal(db.getItem("zoonote-logs-v1"), raw);
  }
});

test("new sessions have no example entries and storage failures are visible", () => {
  const db = storage();
  assert.deepEqual(openJournal(db), { journal: emptyJournal(), status: "ready", revision: null });
  const denied = () => {
    throw new Error("storage unavailable");
  };
  assert.equal(openJournal({ getItem: denied }).status, "unavailable");
  assert.equal(
    writeJournal({ getItem: () => null, setItem: denied }, openJournal(db), emptyJournal()).status,
    "unavailable",
  );
});

test("a new visit starts without sightings, keeping the wish list and previous notes", () => {
  const db = storage();
  const blank = openJournal(db);
  const first = toggleMark(blank.journal, "2026-02-28", 1, "seen", "09:42");
  const marked = toggleMark(toggleMark(first, "2026-02-28", 1, "favorite"), "2026-02-28", 2, "nextVisit");
  marked.notes.push({ date: "2026-02-28", time: "10:04", id: 11, area: "池", text: "水面を見ている" });
  assert.equal(writeJournal(db, blank, marked).status, "ready");
  const stored = openJournal(db);
  assert.deepEqual(visitFor(stored.journal, "2026-03-01").sightings, []);
  assert.deepEqual(visitFor(stored.journal, "2026-03-01").notes, []);
  assert.deepEqual(stored.journal.favorite, [1]);
  assert.deepEqual(stored.journal.nextVisit, [2]);
  assert.deepEqual(recordedDates(stored.journal), ["2026-02-28"]);
  assert.equal(visitFor(stored.journal, "2026-02-28").notes[0].text, "水面を見ている");
  const more = toggleMark(stored.journal, "2026-03-01", 1, "seen", "11:00");
  assert.deepEqual(recordedDates(more), ["2026-03-01", "2026-02-28"]);
  const undo = toggleMark(more, "2026-03-01", 1, "seen", "");
  assert.deepEqual(undo, marked);
  assert.notEqual(first, blank.journal);
});

test("dates from old notes are retained, and missing dates are never guessed", () => {
  const db = storage();
  db.setItem(
    "zoonote-logs-v1",
    JSON.stringify([
      logs[0],
      { ...logs[0], id: 4, title: "2024-02-29" },
      { ...logs[0], id: 5, title: "2025-02-29" },
    ]),
  );
  db.setItem(
    "zoonote-animals-v1",
    JSON.stringify([{ ...animals[0], seen: true, favorite: true, time: "11:14" }]),
  );
  const old = openJournal(db);
  assert.deepEqual(recordedDates(old.journal), ["2024-02-29", ""]);
  assert.deepEqual(
    old.journal.notes.map((row) => row.date),
    ["", "2024-02-29", ""],
  );
  assert.deepEqual(old.journal.sightings, [{ date: "", id: 1, time: "11:14" }]);
  assert.deepEqual(old.journal.favorite, [1]);
  const revision = db.getItem("zoonote-logs-v1");
  assert.equal(writeJournal(db, old, old.journal).status, "ready");
  assert.equal(db.getItem("zoonote-logs-v1"), revision);
  assert.deepEqual(openJournal(db).journal, old.journal);
});

test("a stale tab cannot overwrite newer notes, and keeps its draft for recovery", () => {
  const db = storage();
  const old = openJournal(db);
  const other = openJournal(db);
  const one = writeJournal(db, other, toggleMark(other.journal, "2026-03-02", 2, "seen", "13:15"));
  const stale = writeJournal(db, old, toggleMark(old.journal, "2026-03-02", 1, "seen", "13:16"));
  assert.equal(stale.status, "conflict");
  assert.deepEqual(openJournal(db), one);
  assert.equal(stale.journal.sightings[0].id, 1);
});

test("damaged current data cannot be replaced by an empty book or older history", () => {
  for (const raw of [
    "",
    "{",
    "[]",
    '{"notes":null}',
    JSON.stringify({ ...emptyJournal(), notes: [{ date: "invalid" }] }),
    JSON.stringify({ ...emptyJournal(), favorite: [true] }),
    JSON.stringify({ ...emptyJournal(), sightings: [{ date: "2026-02-31", id: 1, time: "12:00" }] }),
  ]) {
    const db = storage();
    db.setItem("zoonote-journal-v2", raw);
    const current = openJournal(db);
    assert.equal(current.status, "unavailable");
    const local = writeJournal(db, current, toggleMark(current.journal, "2026-02-28", 2, "favorite"));
    assert.equal(local.status, "unavailable");
    assert.equal(db.getItem("zoonote-journal-v2"), raw);
    assert.deepEqual(local.journal.favorite, [2]);
  }
});

test("editing a note keeps its date and time, removing it keeps the animal observations", () => {
  const start = toggleMark(emptyJournal(), "2026-03-01", 1, "seen", "11:13");
  const first = putNote(start, { date: "2026-03-01", time: "10:42", area: "森", id: 3, text: "  木の上  " });
  assert.equal(first.notes[0].text, "木の上");
  const corrected = putNote(first, { ...first.notes[0], time: "23:00", area: "アジアの森", text: "枝の上" });
  assert.deepEqual(corrected.notes, [
    { date: "2026-03-01", time: "10:42", area: "アジアの森", id: 3, text: "枝の上" },
  ]);
  assert.equal(putNote(corrected, { ...first.notes[0], text: "   " }), corrected);
  assert.deepEqual(removeNote(corrected, corrected.notes[0]), start);
  assert.equal(first.notes.length, 1);
});

test("text export keeps the day's record, including undated notes, without storage IDs", () => {
  const book = toggleMark(emptyJournal(), "2026-01-02", 1, "seen", "12:03");
  const next = toggleMark(book, "2026-01-01", 1, "favorite");
  next.notes.push({ area: "池", date: "", id: 428912, time: "", text: "水しぶき" });
  const text = journalText(next, [{ id: 1, name: "ペンギン" }]);
  assert.match(text, /お気に入り.*ペンギン/);
  assert.match(text, /2026-01-02[\s\S]*12:03 ペンギン/);
  assert.match(text, /日付不明[\s\S]*池[\s\S]*水しぶき/);
  assert.doesNotMatch(text, /428912|undefined/);
});

test("an animal the visitor adds can be found by kana or name, even after returning", () => {
  const original = [{ id: 1, name: "フンボルトペンギン", area: "水辺", reading: "Humboldt penguin" }];
  const book = addAnimal(emptyJournal(), original, "  ｺｱﾗ  ", "  丘  ");
  assert.equal(book.species[0].name, "コアラ");
  assert.equal(book.species[0].area, "丘");
  assert.ok(book.species[0].id > 6);
  assert.equal(matchingAnimal(book.species[0], "こあら"), true);
  assert.equal(matchingAnimal(original[0], "  ペンギン "), true);
  assert.equal(matchingAnimal(original[0], "penguin"), true);
  assert.equal(addAnimal(book, original, "こあら", "森"), book);
  assert.equal(addAnimal(book, original, "", "森"), book);
  assert.equal(addAnimal(book, original, "ふんぼるとぺんぎん", "森"), book);
  const db = storage();
  writeJournal(db, openJournal(db), book);
  const edited = renameAnimal(openJournal(db).journal, original, book.species[0].id, "コアラ", "森");
  assert.equal(edited.species[0].area, "森");
  assert.equal(edited.species[0].id, book.species[0].id);
});

test("explicit clear removes only journal data and refuses to erase a newer visit", () => {
  const db = storage();
  db.removeItem = (key) => db.setItem(key, null);
  db.setItem("other", "keep");
  db.setItem("zoonote-logs-v1", JSON.stringify(logs));
  const first = openJournal(db);
  const current = writeJournal(db, first, toggleMark(first.journal, "2025-01-02", 1, "seen", "12:00"));
  assert.equal(clearJournal(db, first).status, "conflict");
  assert.deepEqual(openJournal(db), current);
  assert.equal(clearJournal(db, current).status, "ready");
  assert.equal(db.getItem("other"), "keep");
  assert.deepEqual(openJournal(db).journal, emptyJournal());
});

test("an undated title survives the switch from the old notebook, edits and text export", () => {
  const db = storage();
  db.setItem(
    "zoonote-logs-v1",
    JSON.stringify([
      { ...logs[0], title: "朝の池" },
      { ...logs[0], id: 4, title: "2025-02-03" },
    ]),
  );
  const before = openJournal(db);
  const note = before.journal.notes[0];
  const result = putNote(before.journal, { ...note, text: "池の奥に親子がいた" });
  const written = writeJournal(db, before, result);
  assert.equal(written.status, "ready");
  const text = journalText(openJournal(db).journal, []);
  assert.match(text, /日付不明[\s\S]*朝の池[\s\S]*池の奥に親子がいた/);
  assert.equal(text.match(/2025-02-03/g).length, 1);
});

test("an ambiguous identifier cannot silently edit or delete multiple records", () => {
  const note = { id: 7, text: "観察", area: "池", time: "", date: "2025-12-20" };
  const species = { id: 7, name: "コアラ", area: "丘" };
  const db = storage();
  for (const broken of [
    { notes: [note, { ...note, text: "もう一つ" }] },
    { notes: [{ ...note, title: 42 }] },
    { species: [species, { ...species, name: "シマウマ" }] },
    { sightings: [note, note] },
    { favorite: [1, 1] },
    { nextVisit: [1, 1] },
  ]) {
    const raw = JSON.stringify({ ...emptyJournal(), ...broken });
    db.setItem("zoonote-journal-v2", raw);
    const current = openJournal(db);
    assert.equal(current.status, "unavailable");
    assert.equal(writeJournal(db, current, emptyJournal()).status, "unavailable");
    assert.equal(db.getItem("zoonote-journal-v2"), raw);
  }
  db.setItem(
    "zoonote-journal-v2",
    JSON.stringify({ ...emptyJournal(), notes: [note, { ...note, date: "2025-12-19" }] }),
  );
  assert.equal(openJournal(db).status, "ready");
});
