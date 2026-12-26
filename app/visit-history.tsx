import { useMemo, useRef, useState } from "react";
import {
  journalText,
  memoryPairs,
  midwayMemory,
  normalized,
  searchVisits,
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

function MemoryPair({
  days,
  pairs,
  openDay,
}: {
  days: ReturnType<typeof visitHistory>;
  pairs: ReturnType<typeof memoryPairs>;
  openDay: (date: string, noteId?: number) => void;
}) {
  const [english, setEnglish] = useState(false);
  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState<string>();
  const pair = pairs[index % pairs.length];
  const { animal, first, last } = pair;
  const middle = guess ? midwayMemory(days, pair) : undefined;
  // Keep the order stable during the round without putting dates in the question.
  const notes = first.text.localeCompare(last.text, "ja") < 0 ? [first, last] : [last, first];
  return (
    <details className="memory-pair" data-question={!guess}>
      <summary>{english ? "Two memories, dates hidden" : "日付を隠して読み比べる · Two memories"}</summary>
      <button className="plain" onClick={() => setEnglish(!english)}>
        {english ? "日本語" : "English"}
      </button>
      <p aria-live="polite">
        <strong>{animal}</strong>　{english ? (
          !guess ? "Which did you write first?" :
          guess === first.date ? "Yes! Open a date to revisit it." :
          "The other one came first. Open either date to revisit it."
        ) : !guess ? "先に書いたのはどっち？" :
          guess === first.date ? "その通り。先に書いた日の記録も開けます。" :
          "もう一方が先でした。日付を押すとその日の記録が開きます。"}
      </p>
      {notes.map((note) => (
        <button
          key={note.date}
          className="memory-note"
          onClick={() => guess ? openDay(note.date, note.id) : setGuess(note.date)}
        >
          {guess && <strong>{english ? note.date : visitLabel(note.date)}　›</strong>}
          <span>{note.text}</span>
        </button>
      ))}
      {middle && (
        <button className="memory-note" onClick={() => openDay(middle.date, middle.id)}>
          <strong>
            {english ? "In between · " + middle.date : "そのあいだに　" + visitLabel(middle.date)}　›
          </strong>
          <span>{middle.text}</span>
        </button>
      )}
      {guess && (
        <button className="plain" onClick={() => setGuess(undefined)}>
          {english ? "Hide dates again" : "もう一度日付を隠す"}
        </button>
      )}
      {pairs.length > 1 && (
        <button
          className="plain"
          onClick={() => {
            setIndex((index + 1) % pairs.length);
            setGuess(undefined);
          }}
        >
          {english ? "Another animal" : "ほかの動物へ"}
        </button>
      )}
    </details>
  );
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
  const pairs = useMemo(() => memoryPairs(days, animals), [days, animals]);
  const firstMemory = useMemo(() => {
    if (pairs.length) return;
    const names = new Set(animals.map(({ name }) => normalized(name)));
    return days.find((day) => day.date && day.notes.some((note) =>
      normalized(note.area) !== "来園メモ" && names.has(normalized(note.area)) && note.text.trim()
    ));
  }, [days, pairs, animals]);
  const visits = useMemo(() => searchVisits(days, animals, query), [animals, days, query]);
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
              placeholder="動物・場所・メモ"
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
      {!query && firstMemory && (
        <details className="memory-pair">
          <summary>次に同じ動物に会ったら · Next visit</summary>
          <p>別の日に違うしぐさを一つ書くと、日付を隠してふたつのメモを読み比べられます。</p>
          <p lang="en">Write a different note for the same animal on another day. Come back to 履歴 (History) to guess which memory came first.</p>
        </details>
      )}
      {!query && pairs.length > 0 && (
        <MemoryPair
          key={JSON.stringify(pairs.map(({ animal, first, last }) => [animal, first.date, last.date]))}
          days={days}
          pairs={pairs}
          openDay={openDay}
        />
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
