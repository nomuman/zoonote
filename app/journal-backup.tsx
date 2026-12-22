import { useRef, useState } from "react";
import { previewBackup, type BackupPlan, type applyBackup } from "../lib/backup";
import type { Journal } from "../lib/notebook";
import { maxFileBytes, readBackupFile } from "../lib/protected-backup";
import { BackupPassword } from "./backup-password";
import { focusAfterRender } from "./focus";
import { Icon } from "./icons";

type Props = {
  journal: Journal;
  hasEntries: boolean;
  canImport: boolean;
  hasDraft: boolean;
  restore: (plan: BackupPlan) => ReturnType<typeof applyBackup>["outcome"];
};

const results = {
  saved: "記録を追加しました。",
  empty: "すべて登録済みです。追加する記録はありません。",
  changed: "記録が変わりました。もう一度ファイルを選んでください。",
  conflict: "別のタブで記録が変わりました。ページを開き直してからお試しください。",
  unavailable: "追加できませんでした。今の記録はそのままです。ブラウザの空き容量と保存設定をご確認ください。",
};

export function JournalBackup({ journal, hasEntries, canImport, hasDraft, restore }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const [transfer, setTransfer] = useState<"save" | ArrayBuffer | null>(null);
  const [reading, setReading] = useState(false);
  const [plan, setPlan] = useState<BackupPlan | null>(null);
  const [message, setMessage] = useState("");
  const pending = plan && canImport && !hasDraft && plan.original === journal ? plan : null;

  function review(raw: string) {
    const next = previewBackup(journal, raw);
    setTransfer(null);
    if (next.count) {
      setPlan(next);
      focusStatus();
    } else finish(results.empty);
  }

  async function selectFile(file: File) {
    setPlan(null);
    setMessage("");
    if (file.size > maxFileBytes) {
      finish("ファイルが大きすぎます。20 MB以下のバックアップを選んでください。");
      return;
    }
    setReading(true);
    try {
      const bytes = await file.arrayBuffer();
      const raw = await readBackupFile(bytes);
      if (raw === null) setTransfer(bytes);
      else review(raw);
    } catch (error) {
      finish(
        error instanceof Error && error.name === "Error"
          ? error.message
          : "読み込めませんでした。ZooNoteで保存したバックアップを選んでください。",
      );
    } finally {
      setReading(false);
    }
  }

  function finish(notice: string) {
    setPlan(null);
    setTransfer(null);
    setMessage(notice);
    focusStatus();
  }

  function focusStatus() {
    if (
      document.activeElement === document.body ||
      status.current?.closest("section")?.contains(document.activeElement)
    ) {
      focusAfterRender(() => status.current, "center");
    }
  }

  return (
    <section className="manage backup" aria-labelledby="backup-title">
      <h2 id="backup-title">記録を引き継ぐ</h2>
      <p>
        {hasEntries
          ? "保存したファイルを新しい端末に移して読み込みます。"
          : "追加する記録は読み込み後に確認できます。"}
      </p>
      {transfer ? (
        <BackupPassword file={transfer} journal={journal} finish={finish} review={review} />
      ) : (
        <div className="inline-actions">
          {hasEntries && (
            <button
              className="secondary"
              disabled={reading}
              onClick={() => {
                setPlan(null);
                setMessage("");
                setTransfer("save");
              }}
            >
              <Icon name="download" />
              バックアップを保存
            </button>
          )}
          <input
            ref={input}
            id="backup-file"
            type="file"
            hidden
            aria-label="バックアップファイル"
            accept=".zoonote,.json,application/json"
            disabled={!canImport || hasDraft || reading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void selectFile(file);
            }}
          />
          <button
            className="secondary"
            onClick={() => input.current?.click()}
            disabled={!canImport || hasDraft || reading}
          >
            <Icon name="upload" />
            バックアップを読み込む
          </button>
        </div>
      )}
      <p className="muted">書きかけのメモ、写真、共有した投稿、ログイン情報は含みません。</p>
      {hasDraft && <p className="warning">先に「書きかけに戻る」からメモを保存してください。</p>}
      <div role="status" tabIndex={-1} ref={status}>
        {reading ? "ファイルを確認しています…" : message && <p>{message}</p>}
        {pending && (
          <div className="backup-preview">
            <h3>追加する記録</h3>
            <dl>
              <div>
                <dt>観察メモ</dt>
                <dd>{pending.added.notes}件</dd>
              </div>
              <div>
                <dt>見た動物</dt>
                <dd>{pending.added.sightings}件</dd>
              </div>
              <div>
                <dt>お気に入り</dt>
                <dd>{pending.added.favorite}件</dd>
              </div>
              <div>
                <dt>次回見たい</dt>
                <dd>{pending.added.nextVisit}件</dd>
              </div>
              <div>
                <dt>自分で登録した動物</dt>
                <dd>{pending.added.species}種</dd>
              </div>
            </dl>
            <p>
              今の記録は残ります。同じ名前の動物はこの端末のエリアを優先し、内容の違うメモは両方残します。
            </p>
          </div>
        )}
      </div>
      {pending && (
        <div className="inline-actions">
          <button className="primary" onClick={() => finish(results[restore(pending)])}>
            記録を追加する
          </button>
          <button className="plain" onClick={() => finish("読み込みをやめました。")}>
            読み込みをやめる
          </button>
        </div>
      )}
    </section>
  );
}
