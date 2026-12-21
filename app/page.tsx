"use client";

import { useEffect, useState } from "react";
import { initialAnimals } from "../lib/animals";
import { isVisitDate, visitFor, type Note } from "../lib/notebook";
import { Community } from "./community";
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
  const { journal, status, date, today, selectDate, save, restore, clear, message, setMessage } = useJournal();
  const [section, setSection] = useState<Section>("animals");
  const [historyQuery, setHistoryQuery] = useState("");
  const [visitedCommunity, setVisitedCommunity] = useState(false);
  const [draft, setDraft] = useState<Note | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const animals = [...initialAnimals, ...journal.species];
  const current = visitFor(journal, date);
  const loading = status === "loading";
  const isToday = loading || date === today;
  const shown = section === "animals";

  useEffect(() => {
    const sync = () => {
      if (window.location.hash === "#main-content") return;
      const destination = sectionFromHash();
      setSection(destination);
      if (destination === "community") setVisitedCommunity(true);
      setConfirmClear(false);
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
    if (to !== section) {
      window.history.pushState(null, "", "#" + to);
      setSection(to);
    }
    if (to === "community") setVisitedCommunity(true);
    if (!keepMessage) setMessage("");
    setConfirmClear(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function chooseDate(next: string) {
    if (
      next !== date &&
      draft?.text.trim() &&
      !window.confirm("日付を変更すると入力中のメモが消えます。移動しますか？")
    )
      return;
    if (next !== date) setDraft(null);
    selectDate(next === today ? null : next);
    if (section !== "animals") move("animals");
  }

  function compose(area?: string) {
    if (area && draft?.text.trim() && draft.area !== area) {
      if (!window.confirm("入力中の内容を破棄して、別の動物のメモを開きますか？")) return;
    }
    if (!date && !draft) selectDate(null);
    if (area && area !== draft?.area) {
      selectDate(date);
      setDraft({ id: 0, date, area, text: "", time: "" });
    }
    if (section !== "animals") move("animals");
    requestAnimationFrame(() => {
      const field = document.getElementById("memo-text");
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
    });
  }
  return (
    <main className="site-shell">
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
        <button type="button" className="primary top-note" onClick={() => compose()} disabled={loading}>
          <Icon name="note" />
          メモを書く
        </button>
      </header>
      <div id="main-content" tabIndex={-1}>
        <div hidden={!shown}>
          <header className="cover">
            <div className="cover-copy">
              <h1>{isToday ? "今日の来園ノート" : date ? visitLabel(date) + "の記録" : "日付不明の記録"}</h1>
              <p>{isToday ? "キリンは、どうやって葉をつまむ？" : "以前の記録を開いています。"}</p>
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
            </div>
          </header>
          <div className="datebar">
            <label className="date-field">
              <Icon name="calendar" size={18} />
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
              入力中のメモを確定し、ページを閉じる前に「履歴」でバックアップを保存してください。テキストでも書き出せます。
            </p>
            <button className="secondary" onClick={() => exportBook(journal, animals)}>
              <Icon name="download" />
              記録を書き出す
            </button>
          </div>
        )}
        <div hidden={!shown}>
          <div className="notebook-layout">
            <Observations
              journal={journal}
              animals={animals}
              sightings={current.sightings}
              date={date}
              today={today}
              disabled={loading || !date}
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
                if (next && draft === null) selectDate(date);
                if (!next && date === today) selectDate(null);
                setDraft(next);
              }}
              save={save}
              key={date}
            />
          </div>
        </div>
        {section === "history" && (
          <div className="history-wrap">
            <div className="history-heading">
              <h1>来園の履歴</h1>
              {!confirmClear && (
                <button className="plain" onClick={() => document.getElementById("backup-title")?.focus()}>
                  記録を引き継ぐ
                </button>
              )}
            </div>
            <History
              journal={journal}
              animals={animals}
              openDay={chooseDate}
              query={historyQuery}
              setQuery={setHistoryQuery}
            />
            {!confirmClear && (
              <JournalBackup
                journal={journal}
                canImport={status === "ready"}
                hasDraft={!!draft?.text.trim()}
                restore={restore}
              />
            )}
            <section className="manage">
              <h2>記録の保存先</h2>
              <p>
                観察メモはこのブラウザを使う人が読めます。ブラウザのデータを消す前に、必要な記録をバックアップしてください。
              </p>
              {confirmClear ? (
                <div role="group" aria-label="全期間の削除">
                  <p>
                    旧版を含むすべての観察メモ、動物の印、追加した動物をこのブラウザから消します。共有した投稿と保存済みのファイルは残ります。この操作は取り消せません。
                  </p>
                  <div className="inline-actions">
                    <button className="secondary" onClick={() => setConfirmClear(false)}>
                      キャンセル
                    </button>
                    <button
                      className="delete-button"
                      onClick={() => {
                        if (clear()) {
                          setHistoryQuery("");
                          setDraft(null);
                          setConfirmClear(false);
                          move("animals", true);
                        }
                      }}
                    >
                      すべて削除する
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="delete-button"
                  disabled={status !== "ready"}
                  onClick={() => setConfirmClear(true)}
                >
                  このブラウザの記録を削除
                </button>
              )}
            </section>
          </div>
        )}
        <div hidden={section !== "community"}>
          {section === "community" && <h1 className="page-heading">ノートの共有</h1>}
          {visitedCommunity && today && <Community date={today} />}
        </div>
      </div>
      <div className="toast" role="status" aria-live="polite">
        {message}
      </div>
    </main>
  );
}
