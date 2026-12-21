import { useState } from "react";
import { journalText, visitHistory, type Animal, type Journal } from "../lib/notebook";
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
}: {
  journal: Journal;
  animals: Animal[];
  openDay: (date: string) => void;
}) {
  const visits = visitHistory(journal);
  const [limit, setLimit] = useState(30);
  function showMore() {
    const first = visits[limit].date;
    setLimit(limit + 30);
    requestAnimationFrame(() => document.getElementById("visit-" + first)?.focus());
  }
  return (
    <section className="history-panel" aria-labelledby="history-title">
      <h2 id="history-title">これまでの記録</h2>
      {!visits.length && (
        <p>動物に「見た」をつけたり、メモを残したりすると、ここから来園日ごとに読み返せます。</p>
      )}
      {visits.slice(0, limit).map(({ date, sightings, notes }) => (
        <button className="history-row" id={"visit-" + date} key={date} onClick={() => openDay(date)}>
          <span className="history-main">
            <strong>{visitLabel(date)}</strong>
            <span>
              見た動物 {sightings.length}種類　メモ {notes.length}件
            </span>
            {notes[0] && <span className="excerpt">{notes[0].text}</span>}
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
      <p className="muted">
        テキストは読み返すためのファイルです。別の端末に移すときは「記録を引き継ぐ」を使ってください。
      </p>
      <button className="secondary" onClick={() => exportBook(journal, animals)}>
        <Icon name="download" />
        全日分をテキストで保存
      </button>
    </section>
  );
}
