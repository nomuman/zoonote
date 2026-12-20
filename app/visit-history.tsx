import { journalText, recordedDates, visitFor, type Animal, type Journal } from "../lib/notebook";
import { Icon, Portrait } from "./icons";

export function exportBook(journal: Journal, animals: Animal[]) {
  const data = new Blob([journalText(journal, animals)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(data);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "zoonote.txt";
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
  const dates = recordedDates(journal);
  return (
    <section className="history-panel" aria-labelledby="history-title">
      <h2 id="history-title">これまでの記録</h2>
      {!dates.length && (
        <p>動物に「見た」をつけたり、メモを残したりすると、ここから来園日ごとに読み返せます。</p>
      )}
      {dates.map((date) => {
        const { sightings, notes } = visitFor(journal, date);
        return (
          <button className="history-row" key={date} onClick={() => openDay(date)}>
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
        );
      })}
      <p className="muted">
        このブラウザに保存した内容だけを表示します。共有した投稿は「みんなのノート」から開けます。
      </p>
      <button className="secondary" onClick={() => exportBook(journal, animals)}>
        <Icon name="download" />
        全日分をテキストで保存
      </button>
    </section>
  );
}
