import test from "node:test";
import assert from "node:assert/strict";
import { openNotebook, saveNotebook } from "../lib/notebook.ts";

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
  assert.equal(saveNotebook(db, [{ ...animals[0], seen: true, name: "old label" }], logs), true);
  const restored = openNotebook(db, animals);
  assert.deepEqual(restored.logs, logs);
  assert.deepEqual(restored.animals, [{ ...animals[0], seen: true }]);
  for (const raw of ["{", "[null]", '[{"text":4}]']) {
    db.setItem("zoonote-logs-v1", raw);
    const damaged = openNotebook(db, animals);
    assert.equal(damaged.writable, false);
    assert.deepEqual(damaged.logs, []);
    assert.equal(damaged.animals[0].seen, true);
    assert.equal(db.getItem("zoonote-logs-v1"), raw);
  }
});

test("new sessions have no example entries and storage failures are visible", () => {
  const db = storage();
  assert.deepEqual(openNotebook(db, animals), { animals, logs: [], writable: true });
  const denied = () => {
    throw new Error("storage unavailable");
  };
  assert.equal(openNotebook({ getItem: denied }, animals).writable, false);
  assert.equal(saveNotebook({ setItem: denied }, animals, logs), false);
});
