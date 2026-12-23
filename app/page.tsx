"use client";

import { useEffect, useRef, useState } from "react";
import { initialAnimals } from "../lib/animals";
import { isVisitDate, visitFor, type Animal, type Note } from "../lib/notebook";
import { Community } from "./community";
import { focusAfterRender } from "./focus";
import { Icon } from "./icons";
import { JournalBackup } from "./journal-backup";
import { Notes } from "./notes";
import { Observations } from "./observations";
import { useJournal } from "./use-journal";
import { exportBook, History, visitLabel } from "./visit-history";

const sections = { animals: "観察する", history: "履歴", community: "みんなのノート" };
type Section = keyof typeof sections;

function sectionFromHash(): Section {
  const hash = window.location.hash;
  return hash === "#community" ? "community" : hash === "#history" ? "history" : "animals";
}

export default function Home() {
  const { journal, status, date, today, selectDate, save, restore, clear, message, setMessage } =
    useJournal();
  const [section, setSection] = useState<Section>("animals");
  const [historyQuery, setHistoryQuery] = useState("");
  const [visitedCommunity, setVisitedCommunity] = useState(false);
  const [writing, setWriting] = useState(false);
  const noteOrigin = useRef<number | null>(null);
  const [draft, setDraft] = useState<Note | null>(null);
  const [tools, setTools] = useState<"closed" | "backup" | "clear">("closed");
  const hasDraft = !!draft?.text.trim();
  const animals = [...initialAnimals, ...journal.species];
  const current = visitFor(journal, date);
  const loading = status === "loading";
  const isToday = loading || date === today;
  const shown = section === "animals";
  const hasRecords = Object.values(journal).some((rows) => rows.length > 0);
  const hasVisit = current.notes.length > 0 || current.sightings.length > 0;

  useEffect(() => {
    const sync = () => {
      if (window.location.hash === "#main-content") return;
      const destination = sectionFromHash();
      setWriting(false);
      setSection(destination);
      if (destination === "community") setVisitedCommunity(true);
      setTools("closed");
    };
    const timer = window.setTimeout(sync, 0);
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  useEffect(() => {
    if (!draft?.text.trim()) return;
    const beforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", beforeLeaving);
    return () => window.removeEventListener("beforeunload", beforeLeaving);
  }, [draft?.text]);

  function move(to: Section, keepMessage = false) {
    setWriting(false);
    if (to !== section) {
      window.history.pushState(null, "", "#" + to);
      setSection(to);
    }
    if (to === "community") setVisitedCommunity(true);
    if (!keepMessage) setMessage("");
    setTools("closed");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function chooseDate(next: string, noteId?: number) {
    if (
      next !== date &&
      draft?.text.trim() &&
      !window.confirm("日付を変更すると入力中のメモが消えます。移動しますか？")
    )
      return;
    if (next !== date) {
      setWriting(false);
      setDraft(null);
      noteOrigin.current = null;
    }
    selectDate(next === today ? null : next);
    if (section !== "animals") move("animals");
    if (noteId !== undefined) {
      focusAfterRender(() => document.getElementById("entry-" + noteId), "start");
    }
  }

  function finishNote() {
    setDraft(null);
    if (date === today) selectDate(null);
    returnToList();
    noteOrigin.current = null;
  }

  function returnToList() {
    setWriting(false);
    if (!writing || section !== "animals") return;
    const id = noteOrigin.current;
    const selector = id === null ? "animal-search" : "note-" + id;
    focusAfterRender(
      () => document.getElementById(selector) ?? document.getElementById("animal-search"),
      "center",
    );
  }

  function compose(animal?: Animal) {
    const area = animal?.name;
    if (area && draft?.text.trim() && draft.area !== area) {
      if (!window.confirm("入力中の内容を破棄して、別の動物のメモを開きますか？")) return;
    }
    if (animal) noteOrigin.current = animal.id;
    if (!date && !draft) selectDate(null);
    if (area && area !== draft?.area) {
      selectDate(date);
      setDraft({ id: 0, date, area, text: "", time: "" });
    }
    if (section !== "animals") move("animals");
    setMessage("");
    setWriting(true);
    focusAfterRender(() => document.getElementById("memo-text"), "center");
  }
  return (
    <main className="site-shell" data-writing={writing}>
      <a href="#main-content" className="skip">
        本文へ移動
      </a>
      <header className="topbar">
        <a
          href="#animals"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            move("animals");
          }}
          aria-label="どうぶつ園ノートのトップへ"
        >
          <span className="brand-mark">
            <Icon name="paw" size={25} solid />
          </span>
          <span>
            <strong>ZOONOTE</strong>
            <small>どうぶつ園ノート</small>
          </span>
        </a>
        <nav aria-label="ノートの切り替え">
          {(Object.keys(sections) as Section[]).map((key) => (
            <button
              type="button"
              aria-current={section === key ? "page" : undefined}
              key={key}
              onClick={() => move(key)}
            >
              {sections[key]}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className={writing || hasDraft ? "primary top-note" : "top-note quiet-note"}
          onClick={() => (writing ? returnToList() : compose())}
          disabled={loading}
        >
          {!writing && <Icon name="note" />}
          {writing ? "一覧に戻る" : hasDraft ? "書きかけに戻る" : "メモを書く"}
        </button>
      </header>
      <div id="main-content" tabIndex={-1}>
        <div hidden={!shown}>
          <header className="cover">
            <div className="cover-copy">
              <h1>{isToday ? "今日の来園ノート" : date ? visitLabel(date) + "の記録" : "日付不明の記録"}</h1>
              {hasVisit && (
                <div className="cover-count">
                  <span>
                    <Icon name="eye" size={18} />
                    見た動物 <b>{current.sightings.length}</b> 種類
                  </span>
                  <span>
                    <Icon name="note" size={17} />
                    メモ <b>{current.notes.length}</b> 件
                  </span>
                </div>
              )}
            </div>
          </header>
          <div className="datebar">
            <label className="date-field">
              来園日
              <input
                id="visit-date"
                aria-label="来園日"
                type="date"
                value={date}
                max={today || undefined}
                disabled={loading}
                onChange={(event) => {
                  const val = event.target.value;
                  if (isVisitDate(val) && val <= today) chooseDate(val);
                  else if (val > today) setMessage("今日以前の日付を選んでください");
                }}
              />
            </label>
            {date && (
              <span className="visit-summary">
                {visitLabel(date)}・見た {current.sightings.length} / {animals.length}
              </span>
            )}
            {!isToday && (
              <button type="button" className="plain" onClick={() => chooseDate(today)}>
                今日に戻る
              </button>
            )}
            <span className="storage">
              <Icon name="lock" size={15} />
              {status === "ready" ? "このブラウザに保存" : loading ? "読み込み中" : "自動保存を停止中"}
            </span>
          </div>
        </div>

        {(status === "unavailable" || status === "conflict") && (
          <div className="warning warning-banner" role="alert">
            <p>
              {status === "conflict"
                ? "別のタブで記録が更新されたため、自動保存を停止しました。"
                : "このブラウザの保存領域を読み書きできないため、自動保存を停止しました。"}
              メモを確定し、閉じる前に「履歴」でバックアップしてください。
            </p>
            <button className="secondary" onClick={() => exportBook(journal, animals)}>
              <Icon name="download" />
              記録を書き出す
            </button>
          </div>
        )}
        <div hidden={!shown}>
          <div className="notebook-layout" key={date}>
            <Observations
              journal={journal}
              animals={animals}
              sightings={current.sightings}
              date={date}
              today={today}
              disabled={loading || !date}
              selectedName={draft?.area}
              note={compose}
              save={save}
            />
            <Notes
              date={date}
              today={today}
              notes={current.notes}
              journal={journal}
              animals={animals}
              disabled={loading || (!date && !draft?.id)}
              draft={draft}
              change={(next) => {
                if (!next) return finishNote();
                if (next.id && next.id !== draft?.id) {
                  noteOrigin.current = null;
                  setWriting(true);
                }
                if (!draft) selectDate(date);
                setDraft(next);
              }}
              save={save}
            />
          </div>
        </div>
        {section === "history" && (
          <div className="history-wrap">
            <div className="history-heading">
              <h1>来園の履歴</h1>
              <button
                className="plain history-toggle"
                aria-controls="visit-tools"
                aria-expanded={tools !== "closed"}
                onClick={() => setTools(tools === "closed" ? "backup" : "closed")}
              >
                {hasRecords ? "バックアップと削除" : "バックアップ"}
                <Icon name="right" size={16} />
              </button>
            </div>
            <div id="visit-tools" hidden={tools === "closed"}>
              {tools === "backup" && (
                <JournalBackup
                  journal={journal}
                  hasEntries={hasRecords}
                  canImport={status === "ready"}
                  hasDraft={hasDraft}
                  restore={restore}
                />
              )}
              {hasRecords && tools === "backup" && (
                <button
                  id="clear-records"
                  className="delete-button"
                  disabled={status !== "ready" || hasDraft}
                  onClick={() => {
                    setTools("clear");
                    focusAfterRender(() => document.getElementById("clear-title"));
                  }}
                >
                  このブラウザの記録を削除
                </button>
              )}
              {hasRecords && tools === "clear" && (
                <section className="manage" aria-labelledby="clear-title">
                  <h2 id="clear-title" tabIndex={-1}>
                    全期間の記録を削除しますか？
                  </h2>
                  <p>
                    旧版を含むすべての観察メモ、動物の印、追加した動物をこのブラウザから消します。共有した投稿と保存済みのファイルは残ります。
                  </p>
                  <p>元に戻せません。必要な記録は先にバックアップしてください。</p>
                  <div className="inline-actions">
                    <button
                      className="secondary"
                      onClick={() => {
                        setTools("backup");
                        focusAfterRender(() => document.getElementById("clear-records"));
                      }}
                    >
                      キャンセル
                    </button>
                    <button
                      className="delete-button"
                      disabled={status !== "ready" || hasDraft}
                      onClick={() => {
                        if (clear()) {
                          noteOrigin.current = null;
                          setHistoryQuery("");
                          setDraft(null);
                          move("animals", true);
                        }
                      }}
                    >
                      すべて削除する
                    </button>
                  </div>
                </section>
              )}
            </div>
            <History
              journal={journal}
              animals={animals}
              openDay={chooseDate}
              startVisit={() => move("animals")}
              query={historyQuery}
              setQuery={setHistoryQuery}
            />
            {hasRecords && <p className="muted">このブラウザを使う人はメモを読めます。</p>}
          </div>
        )}
        <div hidden={section !== "community"}>{visitedCommunity && today && <Community date={today} />}</div>
      </div>
      <div className="toast" role="status" aria-live="polite">
        {message}
      </div>
    </main>
  );
}
