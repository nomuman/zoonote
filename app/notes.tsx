import { useState, type FormEvent } from "react";
import { putNote, removeNote, type Animal, type Journal, type Note } from "../lib/notebook";
import { focusAfterRender } from "./focus";
import { Icon } from "./icons";
import { visitLabel } from "./visit-history";

type Props = {
  date: string;
  today: string;
  journal: Journal;
  notes: Note[];
  animals: Animal[];
  draft: Note | null;
  change: (note: Note | null) => void;
  save: (book: Journal, label: string) => void;
  disabled: boolean;
};

export function Notes({ date, today, journal, notes, animals, draft, change, save, disabled }: Props) {
  const [toDelete, setToDelete] = useState<Note | null>(null);
  const [error, setError] = useState("");
  const selected = draft ?? { id: 0, area: "来園メモ", date, time: "", text: "" };
  const prompt = animals.find((animal) => animal.name === selected.area)?.note;
  const areas = Array.from(
    new Set([
      "来園メモ",
      ...animals.map((row) => row.name),
      ...animals.map((row) => row.area).filter(Boolean),
      selected.area,
    ]),
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected.text.trim()) {
      setError("観察したことを入力してください。");
      return;
    }
    if (selected.date !== date) return;
    const entry = selected.id
      ? selected
      : {
          ...selected,
          id: Date.now(),
          time:
            date === today
              ? new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })
              : "",
        };
    save(putNote(journal, entry), selected.id ? "メモを変更しました" : "メモを残しました");
    change(null);
    setToDelete(null);
    setError("");
  }
  function edit(note: Note) {
    if (draft?.text.trim() && !window.confirm("入力中の内容を破棄して、保存済みのメモを開きますか？")) return;
    setToDelete(null);
    setError("");
    change(note);
    focusAfterRender(() => document.getElementById("memo-text"));
  }
  return (
    <aside className="notes-panel" id="notebook" aria-label="このブラウザの観察メモ">
      <form onSubmit={submit} className="notepad">
        <h2 id="memo-title">{selected.id ? "メモを編集" : "観察メモ"}</h2>
        <p className="memo-target">
          {selected.area}
          {animals.find((animal) => animal.name === selected.area)?.area &&
            "（" + animals.find((animal) => animal.name === selected.area)?.area + "）"}
        </p>
        {!date && disabled && notes.length > 0 && (
          <p className="muted">
            以前のメモは下の「編集」から直せます。新しく書くときは来園日を選んでください。
          </p>
        )}
        <label htmlFor="memo-area">メモの対象を変える</label>
        <div className="area-picker">
          <span aria-hidden="true">{selected.area}</span>
          <select
            id="memo-area"
            disabled={disabled}
            value={selected.area}
            onChange={(e) => change({ ...selected, area: e.target.value })}
          >
            {areas.map((area) => (
              <option key={area}>{area}</option>
            ))}
          </select>
        </div>
        <label htmlFor="memo-text">{visitLabel(date)}の観察</label>
        {prompt && <p id="memo-prompt">{prompt}</p>}
        <textarea
          rows={4}
          disabled={disabled}
          id="memo-text"
          aria-describedby={prompt ? "memo-prompt memo-scope" : "memo-scope"}
          value={selected.text}
          onChange={(e) => {
            setError("");
            change({ ...selected, text: e.target.value });
          }}
        />
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
        <button className="primary submit-button" type="submit" disabled={disabled || date !== selected.date}>
          <Icon name={selected.id ? "check" : "plus"} />
          {selected.id ? "変更を保存" : "メモを残す"}
        </button>
        <p className="note-scope" id="memo-scope">
          <Icon name="lock" size={15} />
          この端末のブラウザにだけ保存され、共有しません
        </p>
        {draft && (draft.id !== 0 || !!draft.text) && (
          <button
            type="button"
            className="plain discard-button"
            onClick={() => {
              const original = notes.find((note) => note.id === selected.id);
              const edited = original
                ? selected.text !== original.text || selected.area !== original.area
                : !!selected.text.trim();
              if (edited && !window.confirm("保存していない変更を破棄しますか？")) return;
              setError("");
              change(null);
            }}
          >
            {selected.id ? "編集をやめる" : "下書きを破棄"}
          </button>
        )}
      </form>
      {notes.length > 0 && (
        <section className="timeline" aria-labelledby="timeline-title">
          <h2 id="timeline-title">
            保存したメモ <span>{notes.length}件</span>
          </h2>
          {notes.map((note) => (
            <article className="timeline-item" key={note.id} id={"entry-" + note.id} tabIndex={-1}>
              <h3>
                {note.area}
                {note.title && "　" + note.title} <time>{note.time}</time>
              </h3>
              <p>{note.text}</p>
              {toDelete?.id === note.id ? (
                <div role="group" aria-label="メモの削除">
                  <p>このメモを削除しますか？</p>
                  <button
                    className="delete-button"
                    onClick={() => {
                      save(removeNote(journal, note), "メモを削除しました");
                      if (selected.id === note.id) change(null);
                      setToDelete(null);
                    }}
                  >
                    このメモを削除
                  </button>
                  <button className="plain" onClick={() => setToDelete(null)}>
                    キャンセル
                  </button>
                </div>
              ) : (
                <div className="inline-actions">
                  <button className="plain" onClick={() => edit(note)}>
                    編集
                  </button>
                  <button className="delete-button" onClick={() => setToDelete(note)}>
                    削除
                  </button>
                </div>
              )}
            </article>
          ))}
        </section>
      )}
    </aside>
  );
}
