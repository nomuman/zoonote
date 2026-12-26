import { protectBackup, readBackupFile, maxFileBytes } from "../lib/protected-backup.ts";
import { applyBackup, backupText, previewBackup } from "../lib/backup.ts";
import { initialAnimals } from "../lib/animals.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  putNote,
  removeNote,
  journalText,
  addAnimal,
  matchingAnimal,
  memoryPairs,
  midwayMemory,
  renameAnimal,
  clearJournal,
  openJournal,
  writeJournal,
  emptyJournal,
  visitFor,
  visitHistory,
  searchVisits,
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
  assert.equal(matchingAnimal(original[0], "水辺　ﾍﾟﾝｷﾞﾝ"), true);
  assert.equal(matchingAnimal(original[0], "penguin 森"), false);
  assert.equal(addAnimal(book, original, "こあら", "森"), book);
  assert.equal(addAnimal(book, original, "", "森"), book);
  assert.equal(addAnimal(book, original, "ふんぼるとぺんぎん", "森"), book);
  const db = storage();
  writeJournal(db, openJournal(db), book);
  const edited = renameAnimal(openJournal(db).journal, original, book.species[0].id, "コアラ", "森");
  assert.equal(edited.species[0].area, "森");
  assert.equal(edited.species[0].id, book.species[0].id);
});

test("visit results open the note matching both the animal and the observation", () => {
  const date = "2025-01-12";
  const animals = [{ id: 1, name: "レッサーパンダ", area: "森" }];
  const book = toggleMark(emptyJournal(), date, 1, "seen", "10:03");
  const panda = { id: 10, date, area: "レッサーパンダ", time: "10:04", text: "丸太で眠る" };
  const lion = { id: 11, date, area: "ライオン", time: "10:30", text: "丸太の横であくび" };
  const days = visitHistory(putNote(putNote(book, panda), lion));
  const find = (query) => searchVisits(days, animals, query)[0]?.excerpt;
  assert.deepEqual(find("れっさー　丸太"), panda);
  assert.deepEqual(find("丸太 ﾚｯｻｰ"), panda);
  assert.deepEqual(find("2025-01-12 れっさー"), panda);
  assert.deepEqual(find("2025-01-12"), lion);
  assert.deepEqual(find("森 眠る"), panda);
  assert.deepEqual(find("あくび 眠る"), lion);
  assert.deepEqual(find(""), lion);
  assert.equal(searchVisits(days, animals, "れっさー 竹").length, 0);
  assert.deepEqual(days[0].notes, [lion, panda]);
});

test("an animal's own note outranks a mention, including English names and areas", () => {
  const date = "2025-01-12";
  const panda = { id: 10, date, area: "レッサーパンダ", time: "10:04", text: "丸太で眠る" };
  const book = putNote(toggleMark(emptyJournal(), date, 1, "seen", "10:03"), panda);
  for (const text of ["丸太であくび", "レッサーパンダのように丸太であくび"]) {
    const lion = { id: 11, date, area: "ライオン", time: "10:30", text };
    const days = visitHistory(putNote(book, lion));
    const find = (query) => searchVisits(days, initialAnimals, query)[0]?.excerpt;
    for (const query of ["れっさー 丸太", "Red panda 丸太", "アジアの森 丸太"]) {
      assert.deepEqual(find(query), panda, query);
    }
    assert.deepEqual(find("れっさー あくび"), lion);
    assert.deepEqual(find("丸太"), lion);
  }
});

test("a shared area does not outweigh the animal's name or English name", () => {
  const date = "2025-01-12";
  const animals = [...initialAnimals, { id: 20, name: "リス", area: "アジアの森", reading: "Squirrel" }];
  const panda = { id: 10, date, area: "レッサーパンダ", time: "10:04", text: "丸太で眠る" };
  const squirrel = {
    id: 11, date, area: "リス", time: "10:30", text: "レッサーパンダ (red panda) のように丸太であくび",
  };
  const days = visitHistory(putNote(putNote(emptyJournal(), panda), squirrel));
  const find = (query) => searchVisits(days, animals, query)[0]?.excerpt;
  assert.deepEqual(find("森 れっさー 丸太"), panda);
  assert.deepEqual(find("丸太 ＲＥＤ panda アジアの森"), panda);
  assert.deepEqual(find("森 丸太"), squirrel);
  assert.deepEqual(find("森 れっさー あくび"), squirrel);
});

test("a full animal name outranks a partial match even if a query word is repeated", () => {
  const date = "2025-01-12";
  const animals = [...initialAnimals, { id: 20, name: "Giant panda", area: "アジアの森" }];
  const red = { id: 10, date, area: "レッサーパンダ", time: "10:04", text: "丸太で眠る" };
  const giant = { id: 11, date, area: "Giant panda", time: "10:30", text: "Red panda と同じ丸太で眠る" };
  const days = visitHistory(putNote(putNote(emptyJournal(), red), giant));
  const find = (query) => searchVisits(days, animals, query)[0]?.excerpt;
  assert.deepEqual(find("Red panda 丸太"), red);
  assert.deepEqual(find("丸太 PＡNDA red panda"), red);
  assert.deepEqual(find("panda 丸太"), giant);
});

test("visit search retains sighting-only days and can find undated notes by their old title", () => {
  const book = toggleMark(emptyJournal(), "2025-01-18", 1, "seen", "12:00");
  const note = { id: 10, date: "", area: "池", title: "朝の散歩", time: "", text: "水浴び" };
  const days = visitHistory(putNote(book, note));
  const animals = [{ id: 1, name: "アミメキリン", area: "サバンナ" }];
  assert.deepEqual(searchVisits(days, animals, "ｷﾘﾝ"), [{ ...days[0], excerpt: undefined }]);
  assert.deepEqual(searchVisits(days, animals, "散歩 水浴び")[0].excerpt, note);
  assert.equal(searchVisits(days, animals, "キリン 水浴び").length, 0);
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

test("the local backup restores dated and undated entries, custom animals and both lists", () => {
  const other = addAnimal(emptyJournal(), [], "コアラ", "丘");
  const diary = {
    ...other,
    sightings: [
      { date: "2026-03-01", time: "10:00", id: 7 },
      { date: "", time: "", id: 1 },
    ],
    favorite: [2, 7],
    nextVisit: [7],
    notes: [{ date: "", area: "池", text: "水浴び", title: "池の朝", time: "", id: 42 }],
  };
  const raw = backupText(diary);
  const plan = previewBackup(emptyJournal(), raw);
  assert.deepEqual(plan.journal, diary);
  assert.equal(plan.added.notes, 1);
  assert.equal(plan.added.sightings, 2);
  assert.equal(plan.added.species, 1);
  assert.equal(previewBackup(plan.journal, raw).count, 0);
});

test("matching names merge by kana and different animals sharing an ID keep their own marks", () => {
  const existing = addAnimal(emptyJournal(), [], "コアラ", "丘");
  const current = toggleMark(existing, "2025-04-01", 7, "seen", "10:00");
  const source = {
    ...emptyJournal(),
    species: [
      { id: 7, name: "ラッコ", area: "海" },
      { id: 8, name: "こあら", area: "森" },
    ],
    favorite: [7],
    nextVisit: [8],
    sightings: [
      { date: "2025-04-01", time: "15:00", id: 7 },
      { date: "2025-04-01", time: "12:00", id: 8 },
    ],
  };
  const before = JSON.stringify(current);
  const raw = backupText(source);
  const { journal, added } = previewBackup(current, raw);
  assert.equal(JSON.stringify(current), before);
  assert.deepEqual(
    journal.species.map((item) => item.name),
    ["コアラ", "ラッコ"],
  );
  assert.equal(journal.species[0].area, "丘");
  const otter = journal.species[1].id;
  assert.notEqual(otter, 7);
  assert.deepEqual(journal.favorite, [otter]);
  assert.deepEqual(journal.nextVisit, [7]);
  assert.deepEqual(journal.sightings, [current.sightings[0], { ...source.sightings[0], id: otter }]);
  assert.deepEqual(added, { species: 1, sightings: 1, favorite: 1, nextVisit: 1, notes: 0 });
  assert.equal(previewBackup(journal, raw).count, 0);
});

test("editing the same note on two devices retains both versions without multiplying repeated imports", () => {
  const first = { id: 1, date: "2026-01-08", time: "09:00", area: "森", text: "枝の上" };
  const other = { ...first, text: "木の下" };
  const local = putNote(emptyJournal(), first);
  const raw = backupText({ ...emptyJournal(), notes: [other, { ...first, id: 3, date: "2026-01-07" }] });
  const result = previewBackup(local, raw);
  assert.deepEqual(
    result.journal.notes.map((n) => n.text),
    ["枝の上", "木の下", "枝の上"],
  );
  assert.equal(result.added.notes, 2);
  assert.equal(result.journal.notes[0].id, first.id);
  assert.notEqual(result.journal.notes[1].id, first.id);
  assert.equal(previewBackup(result.journal, raw).count, 0);
  assert.equal(removeNote(result.journal, first).notes.length, 2);
  const twice = { ...emptyJournal(), notes: [first, { ...first, id: 2 }] };
  assert.deepEqual(previewBackup(emptyJournal(), backupText(twice)).journal, twice);
  assert.equal(previewBackup(local, backupText(twice)).journal.notes.length, 2);
});

test("invalid, incomplete or foreign files cannot become import candidates", () => {
  const raw = (data) => JSON.stringify({ format: "ZooNote", version: 1, data });
  const book = emptyJournal();
  const animal = { id: 7, name: "コアラ", area: "丘" };
  const seen = { date: "2024-02-29", time: "11:30", id: 1 };
  for (const text of [
    "{",
    "どうぶつ園ノート",
    "null",
    "{}",
    JSON.stringify({ format: "Other", version: 1, data: book }),
    JSON.stringify({ format: "ZooNote", version: 2, data: book }),
    raw({ notes: [] }),
    raw({ ...book, sightings: [{ ...seen, date: "2026-02-29" }] }),
    raw({ ...book, sightings: [{ ...seen, id: 7 }] }),
    raw({ ...book, sightings: [seen, seen] }),
    raw({ ...book, favorite: [77] }),
    raw({ ...book, nextVisit: [2, 2] }),
    raw({ ...book, notes: [{ ...seen, text: "水浴び", area: "池", id: 0 }] }),
    raw({ ...book, species: [animal, { ...animal, name: "ラッコ" }] }),
    raw({ ...book, species: [animal, { ...animal, id: 8, name: "こあら" }] }),
    raw({ ...book, species: [{ ...animal, name: "れっさーぱんだ" }] }),
    raw({ ...book, species: [{ ...animal, area: "森".repeat(51) }] }),
  ]) {
    assert.throws(() => previewBackup(book, text), /ファイル|バージョン|正しく/);
  }
  assert.deepEqual(book, emptyJournal());
});

test("only journal fields cross the file boundary in either direction", () => {
  const data = {
    ...emptyJournal(),
    species: [{ id: 7, name: "コアラ", area: "丘" }],
    notes: [{ date: "", time: "", id: 1, text: "水浴び", area: "池" }],
    sightings: [{ date: "", time: "", id: 7 }],
  };
  const extra = structuredClone(data);
  extra.account = "omit-me";
  extra.species[0].photo = "omit-me";
  extra.sightings[0].owner = "omit-me";
  extra.notes[0].privateLink = "omit-me";
  assert.doesNotMatch(backupText(extra), /omit-me/);
  const imported = previewBackup(
    emptyJournal(),
    JSON.stringify({ format: "ZooNote", version: 1, data: extra }),
  );
  assert.deepEqual(imported.journal, data);
});
test("the preview is read-only and only confirmation can write the additional entries", () => {
  const db = storage();
  const current = openJournal(db);
  const favorite = { ...emptyJournal(), favorite: [1] };
  const raw = backupText(favorite);
  const plan = previewBackup(current.journal, raw);
  assert.deepEqual(openJournal(db), current);
  const saved = applyBackup(db, current, plan);
  assert.equal(saved.outcome, "saved");
  assert.deepEqual(saved.session, openJournal(db));
  assert.deepEqual(saved.session.journal, favorite);
  const again = previewBackup(saved.session.journal, raw);
  const result = applyBackup({ ...db, setItem: assert.fail }, saved.session, again);
  assert.equal(result.outcome, "empty");
  assert.equal(result.session, saved.session);
});

test("a changed preview or tab never overwrites newer data, even just before confirmation", () => {
  const db = storage();
  const session = openJournal(db);
  const plan = previewBackup(session.journal, backupText({ ...emptyJournal(), favorite: [1] }));
  const latest = writeJournal(db, session, { ...emptyJournal(), favorite: [2] });
  const stale = applyBackup(db, latest, plan);
  assert.equal(stale.outcome, "changed");
  assert.equal(stale.session, latest);
  const elsewhere = applyBackup(db, session, plan);
  assert.equal(elsewhere.outcome, "conflict");
  assert.equal(elsewhere.session.status, "conflict");
  assert.equal(elsewhere.session.journal, session.journal);
  assert.deepEqual(openJournal(db), latest);
});

test("running out of space keeps the original session and storage intact", () => {
  const db = storage();
  const session = writeJournal(db, openJournal(db), { ...emptyJournal(), favorite: [2] });
  const plan = previewBackup(session.journal, backupText({ ...emptyJournal(), favorite: [1] }));
  const full = {
    ...db,
    setItem() {
      throw new Error("quota");
    },
  };
  const failed = applyBackup(full, session, plan);
  assert.equal(failed.outcome, "unavailable");
  assert.equal(failed.session, session);
  assert.deepEqual(openJournal(db), session);
  const stopped = { ...session, status: "unavailable" };
  assert.equal(applyBackup(db, stopped, plan).outcome, "unavailable");
  assert.deepEqual(openJournal(db), session);
});

test("a protected backup reopens on another device without exposing the journal in the file", async () => {
  const source = {
    ...emptyJournal(),
    notes: [{ id: 1, area: "水辺", time: "13:45", date: "2026-06-27", text: "水の中から顔を出した" }],
  };
  const passphrase = "たんぽぽの綿毛を見つけた朝";
  const raw = backupText(source);
  const file = await protectBackup(raw, passphrase);
  assert.equal(Buffer.from(file).includes(Buffer.from(source.notes[0].text)), false);
  assert.notDeepEqual(file, await protectBackup(raw, passphrase));
  assert.equal(await readBackupFile(file), null);
  assert.deepEqual(previewBackup(emptyJournal(), await readBackupFile(file, passphrase)).journal, source);
});

test("invalid or incomplete transfers never produce an import preview", async () => {
  const passphrase = "とても長い冬眠から目覚めた";
  const raw = backupText(emptyJournal());
  await assert.rejects(protectBackup(raw, "   短すぎる   "), /12文字/);
  const file = await protectBackup(raw, passphrase);
  await assert.rejects(readBackupFile(file, "別の保護ファイル用の文字列"), /パスワード/);
  await assert.rejects(readBackupFile(file.slice(0, -1), passphrase), /開けません/);
  await assert.rejects(readBackupFile(file.slice(0, 11)), /壊れて/);
  const unknown = file.slice(0);
  new Uint8Array(unknown)[8] = 99;
  await assert.rejects(readBackupFile(unknown), /バージョン/);
  await assert.rejects(readBackupFile(new ArrayBuffer(maxFileBytes + 1)), /20 MB/);
  assert.equal(await readBackupFile(new TextEncoder().encode(raw).buffer), raw);
  const combined = passphrase + "が";
  const protectedFile = await protectBackup(raw, combined.normalize("NFD"));
  assert.equal(await readBackupFile(protectedFile, combined), raw);
});

test("memory pairs compare distinct days and skip mentions, repeats, and undated notes", () => {
  const row = (id, date, text, area = "レッサーパンダ") => ({ id, date, text, area, time: "" });
  const first = row(1, "2024-03-01", "しっぽで顔を隠す");
  const last = row(1, "2025-05-14", "丸太からしっぽが垂れていた");
  const book = {
    ...emptyJournal(),
    notes: [
      last, row(2, last.date, "同じ日"), row(3, "", "日付不明"),
      row(4, "2025-03-04", "中間"), first,
      row(5, "2025-01-01", "レッサーパンダ", "来園メモ"),
      row(6, "2025-01-02", "レッサーパンダに会う", "来園メモ"),
      row(7, "2025-01-02", "同じ", "ライオン"), row(8, "2025-05-20", "同じ", "ライオン"),
    ],
  };
  const pairs = (j) => memoryPairs(visitHistory(j), initialAnimals);
  assert.deepEqual(pairs(book), [{ animal: "レッサーパンダ", first, last }]);
  assert.deepEqual(pairs({ ...book, notes: book.notes.slice(0, 3) }), []);
});

test("an extra note repeating yesterday does not hide a distinct memory on the same day", () => {
  const animal = "レッサーパンダ";
  const first = { id: 21, date: "2025-01-01", area: animal, time: "10:00", text: "寝てる" };
  const last = { ...first, id: 22, date: "2025-01-02", text: "木に登った" };
  const repeat = { ...last, id: 23, time: "10:30", text: "寝てる" };
  const journal = [first, last, repeat].reduce(putNote, emptyJournal());
  assert.deepEqual(memoryPairs(visitHistory(journal), initialAnimals), [{ animal, first, last }]);
});

test("the midway memory picks the nearest distinct observation, breaking ties toward the earlier date", () => {
  const area = "レッサーパンダ";
  const note = (id, date, text, animal = area) => ({ id, date, text, area: animal, time: "" });
  const first = note(1, "2024-02-27", "眠る");
  const last = note(2, "2024-03-02", "立つ");
  const middle = note(3, "2024-02-29", "あくび");
  const before = note(4, "2024-02-28", "登る");
  const after = note(5, "2024-03-01", "走る");
  const find = (...notes) => midwayMemory(
    visitHistory({ ...emptyJournal(), notes: [
      first, last, note(6, "", "日付なし"), note(7, first.date, "同じ日"),
      note(8, middle.date, "立つ　"), note(9, middle.date, "眠る"),
      note(10, middle.date, "レッサーパンダ", "来園メモ"), note(11, middle.date, "泳ぐ", "ペンギン"),
      note(12, "2023-05-11", "食べる"), ...notes,
    ] }), { animal: area, first, last },
  );
  assert.equal(find(), undefined);
  assert.equal(find(after, before), before);
  assert.equal(find(after, before, middle), middle);
});

test("editing a species spelling keeps all three original memory links", () => {
  const added = addAnimal(emptyJournal(), initialAnimals, "コアラ", "森");
  const original = [
    { id: 14, date: "2024-01-01", area: "コアラ", text: "寝る", time: "" },
    { id: 32, date: "2024-01-03", area: "ｺｱﾗ", text: "歩く", time: "" },
    { id: 29, date: "2024-01-05", area: "コアラ", text: "食べる", time: "" },
  ];
  const journal = { ...added, notes: original };
  const renamed = renameAnimal(journal, initialAnimals, added.species[0].id, "こあら", "森");
  const days = visitHistory(renamed);
  const pairs = memoryPairs(days, [...initialAnimals, ...renamed.species]);
  assert.equal(pairs.length, 1);
  const pair = pairs[0];
  assert.equal(pair.animal, "こあら");
  assert.equal(pair.first, original[0]);
  assert.equal(midwayMemory(days, pair), original[1]);
  assert.equal(pair.last, original[2]);
  assert.deepEqual(renamed.notes.map((note) => note.area), ["コアラ", "ｺｱﾗ", "コアラ"]);
});
