import { useMemo, useRef, useState } from "react";
import {
  animalSearchText,
  journalText,
  normalized,
  visitHistory,
  type Animal,
  type Journal,
} from "../lib/notebook";
import { focusAfterRender } from "./focus";
import { Icon, Portrait } from "./icons";

export function exportBook(journal: Journal, animals: Animal[]) {
  downloadFile("zoonote.txt", journalText(journal, animals), "text/plain");
}

export function downloadFile(filename: string, contents: string | ArrayBuffer, type: string) {
  const data = new Blob([contents], { type: typeof contents === "string" ? type + ";charset=utf-8" : type });
  const url = URL.createObjectURL(data);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function visitLabel(date: string) {
  if (!date) return "日付不明";
  return new Date(date + "T12:00:00").toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
}

export function History({
  journal,
  animals,
  openDay,
  startVisit,
  query,
  setQuery,
}: {
  journal: Journal;
  animals: Animal[];
  openDay: (date: string, noteId?: number) => void;
  startVisit: () => void;
  query: string;
  setQuery: (value: string) => void;
}) {
  const search = useRef<HTMLInputElement>(null);
  const [limit, setLimit] = useState(30);
  const days = useMemo(() => visitHistory(journal), [journal]);
  const visits = useMemo(() => {
    const terms = normalized(query).split(/\s+/).filter(Boolean);
    if (!terms.length) return days.map((day) => ({ ...day, excerpt: day.notes[0] }));
    const names = new Map(animals.map((animal) => [animal.id, animalSearchText(animal)]));
    return days.flatMap((day) => {
      const seen = [day.date, ...day.sightings.map(({ id }) => names.get(id))].join(" ");
      const remaining = terms.filter((term) => !seen.includes(term));
      if (!remaining.length) return [{ ...day, excerpt: day.notes[0] }];
      const notes = day.notes.map((note) => normalized(note.area + " " + note.text));
      if (!remaining.every((term) => notes.some((text) => text.includes(term)))) return [];
      const first = notes.findIndex((text) => text.includes(remaining[0]));
      return [{ ...day, excerpt: day.notes[first] }];
    });
  }, [animals, days, query]);
  function filterDays(value: string) {
    setQuery(value);
    setLimit(30);
  }
  function showMore() {
    const first = visits[limit].date;
    setLimit(limit + 30);
    focusAfterRender(() => document.getElementById("visit-" + first));
  }
  return (
    <section className="history-panel" aria-label="来園日ごとの記録">
      {!days.length && (
        <>
          <p>動物に「見た」をつけるかメモを残すと、ここに来園日が並びます。</p>
          <button className="primary" onClick={startVisit}>
            動物の記録を始める
          </button>
        </>
      )}
      {days.length > 0 && (
        <>
          <label className="search">
            <Icon name="search" size={18} />
            <input
              type="search"
              ref={search}
              aria-label="来園の履歴を検索"
              placeholder="動物名・エリア・メモで検索"
              autoComplete="off"
              maxLength={100}
              value={query}
              onChange={(event) => filterDays(event.target.value)}
            />
          </label>
          {query && (
            <div className="history-results">
              <span role="status">
                {visits.length ? `${days.length}日中 ${visits.length}日` : "一致する記録がありません。"}
              </span>
              <button
                className="plain"
                onClick={() => {
                  filterDays("");
                  search.current?.focus();
                }}
              >
                検索を解除
              </button>
            </div>
          )}
        </>
      )}
      {visits.slice(0, limit).map(({ date, sightings, notes, excerpt }) => (
        <button
          className="history-row"
          id={"visit-" + date}
          key={date}
          onClick={() => openDay(date, excerpt?.id)}
        >
          <span className="history-main">
            <strong>{visitLabel(date)}</strong>
            <span>
              見た動物 {sightings.length}種類　メモ {notes.length}件
            </span>
            {excerpt && <span className="excerpt">{excerpt.text}</span>}
          </span>
          <span className="portrait-group">
            {sightings.slice(0, 3).map((s) => (
              <Portrait key={s.id} id={s.id} />
            ))}
          </span>
          <Icon name="right" />
        </button>
      ))}
      {visits.length > limit && (
        <button className="plain" onClick={showMore}>
          以前の記録を表示
        </button>
      )}
      {days.length > 0 && !query && (
        <button className="secondary" onClick={() => exportBook(journal, animals)}>
          <Icon name="download" />
          全日分をテキストで保存
        </button>
      )}
    </section>
  );
}
