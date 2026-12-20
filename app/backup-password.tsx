import { useEffect, useRef, useState, type FormEvent } from "react";
import { backupText, maxBackupBytes } from "../lib/backup";
import type { Journal } from "../lib/notebook";
import { canProtect, protectBackup, readBackupFile, unsupported } from "../lib/protected-backup";
import { downloadFile } from "./visit-history";

type Props = {
  journal: Journal;
  file: "save" | ArrayBuffer;
  finish: (message: string) => void;
  review: (raw: string) => void;
};

export function BackupPassword({ journal, file, finish, review }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = file === "save";
  const supported = canProtect();

  useEffect(() => {
    input.current?.focus();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.current || busy) return;
    const form = event.currentTarget;
    const password = input.current.value;
    if (saving && password.normalize("NFC") !== confirmation.current?.value.normalize("NFC")) {
      setProblem("パスワードが一致しません。");
      confirmation.current?.select();
      return;
    }
    setProblem("");
    setBusy(true);
    try {
      if (saving) {
        const encrypted = await protectBackup(backupText(journal), password);
        if (!form.isConnected) return;
        downloadFile("zoonote-backup.zoonote", encrypted, "application/octet-stream");
        finish("保護したファイルを作成しました。新しい端末で開くときにパスワードが必要です。");
      } else {
        const raw = await readBackupFile(file, password);
        if (form.isConnected && raw !== null) review(raw);
      }
    } catch (error) {
      setProblem(
        error instanceof Error && error.name === "Error"
          ? error.message
          : "処理できませんでした。もう一度お試しください。",
      );
      requestAnimationFrame(() => input.current?.select());
    } finally {
      setBusy(false);
    }
  }

  function saveJson() {
    const data = backupText(journal);
    if (new Blob([data]).size > maxBackupBytes) {
      setProblem("記録が20 MBを超えるため、読み込めるサイズで保存できません。");
      return;
    }
    downloadFile("zoonote-backup.json", data, "application/json");
    finish("パスワードなしのJSONを作成しました。自分だけが開ける場所に保管してください。");
  }

  return (
    <form className="backup-password" onSubmit={submit} aria-labelledby="transfer-heading">
      <h3 id="transfer-heading">{saving ? "記録をパスワードで保護" : "バックアップを開く"}</h3>
      {supported ? (
        <>
          <p id="transfer-tip">
            {saving
              ? "12文字以上。忘れるとファイルを開けません。"
              : "保存したときのパスワードで開きます。今の記録はまだ変わりません。"}
          </p>
          <label>
            {saving ? "保存用パスワード" : "保存時のパスワード"}
            <input
              type="password"
              ref={input}
              required
              autoComplete={saving ? "new-password" : "current-password"}
              aria-describedby="transfer-tip"
              readOnly={busy}
            />
          </label>
          {saving && (
            <label>
              確認のため再入力
              <input
                type="password"
                ref={confirmation}
                required
                autoComplete="new-password"
                readOnly={busy}
              />
            </label>
          )}
        </>
      ) : (
        <p className="warning" role="alert">
          {unsupported}
        </p>
      )}
      {problem && (
        <p className="warning" role="alert">
          {problem}
        </p>
      )}
      <div className="inline-actions">
        {supported && (
          <button className="primary" type="submit" disabled={busy}>
            {busy ? "処理中…" : saving ? "保護して保存" : "開いて確認"}
          </button>
        )}
        <button className="plain" type="button" onClick={() => finish("キャンセルしました。")}>
          キャンセル
        </button>
      </div>
      {saving && (
        <details>
          <summary>旧版のJSON形式を使う</summary>
          <p>この形式はファイルを持つ人なら誰でもメモを読めます。</p>
          <button className="secondary" type="button" disabled={busy} onClick={saveJson}>
            パスワードなしで保存
          </button>
        </details>
      )}
    </form>
  );
}
