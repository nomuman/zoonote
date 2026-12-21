import Image from "next/image";
import { type FormEvent, type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { imageTypes, maxImageBytes, preparePhoto } from "../lib/photo";
import type { CommunityPost } from "./community";

type Photo =
  | { status: "processing" }
  | { status: "failed"; message: string }
  | { status: "ready"; file: File; url: string };

type Props = {
  date: string;
  loading: boolean;
  sending: boolean;
  setSending: (busy: boolean) => void;
  posted: (post: CommunityPost) => void;
};

function PhotoReview({ url }: { url: string }) {
  const [zoomed, setZoomed] = useState(false);
  const frame = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const area = frame.current;
    if (!zoomed || !area) return;
    area.scrollLeft = (area.scrollWidth - area.clientWidth) / 2;
    area.scrollTop = (area.scrollHeight - area.clientHeight) / 2;
    area.focus();
  }, [zoomed]);

  function pan(event: KeyboardEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const offset = {
      ArrowLeft: [-72, 0],
      ArrowRight: [72, 0],
      ArrowUp: [0, -72],
      ArrowDown: [0, 72],
    }[event.key];
    if (!offset) return;
    event.preventDefault();
    event.currentTarget.scrollBy(offset[0], offset[1]);
  }

  return (
    <>
      <button className="plain" type="button" onClick={() => setZoomed(!zoomed)}>
        {zoomed ? "写真全体を表示" : "写真を拡大"}
      </button>
      {zoomed && (
        <p className="muted" id="pan-help">
          スワイプか矢印キーで動かせます。
        </p>
      )}
      <div
        ref={frame}
        className={zoomed ? "photo-zoom" : undefined}
        aria-describedby={zoomed ? "pan-help" : undefined}
        onKeyDown={zoomed ? pan : undefined}
        role={zoomed ? "region" : undefined}
        aria-label={zoomed ? "写真の拡大表示" : undefined}
        tabIndex={zoomed ? 0 : undefined}
      >
        <Image width={420} height={300} src={url} className="preview" alt="共有する写真" unoptimized />
      </div>
    </>
  );
}

export function ShareForm({ date, loading, sending, setSending, posted }: Props) {
  const [shareZoo, setShareZoo] = useState("");
  const [shareTitle, setShareTitle] = useState("");
  const [shareBody, setShareBody] = useState("");
  const [shareDate, setShareDate] = useState(date);
  const [shareVisibility, setShareVisibility] = useState("unlisted");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [problem, setProblem] = useState("");
  const [confirming, setConfirming] = useState(false);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const canReview = !sending && !loading && (!photo || photo.status === "ready");
  const preview = photo?.status === "ready" ? photo.url : null;

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const dirty = Boolean(shareTitle.trim() || shareBody.trim() || photo);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function clearPhoto() {
    if (photoInput.current) photoInput.current.value = "";
    setPhoto(null);
  }

  async function selectPhoto(input: HTMLInputElement) {
    setProblem("");
    const file = input.files?.[0];
    if (!file) {
      clearPhoto();
      return;
    }
    if (!imageTypes.has(file.type) || !file.size || file.size > maxImageBytes) {
      input.value = "";
      setPhoto({ status: "failed", message: "3MB以下のJPEG、PNG、WebPを選んでください。" });
      return;
    }
    setPhoto({ status: "processing" });
    try {
      const prepared = await preparePhoto(file);
      if (photoInput.current?.files?.[0] === file) {
        const url = URL.createObjectURL(prepared);
        input.value = "";
        setPhoto({ status: "ready", file: prepared, url });
      }
    } catch (error) {
      if (photoInput.current?.files?.[0] !== file) return;
      input.value = "";
      setPhoto({
        status: "failed",
        message:
          error instanceof Error ? error.message : "画像を準備できませんでした。写真を選び直してください。",
      });
    }
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canReview || confirming) return;
    if (!shareTitle.trim() || !shareBody.trim() || !shareZoo.trim() || !shareDate) {
      setProblem("動物園名・タイトル・本文・来園日を入力してください。");
      return;
    }
    setProblem("");
    setConfirming(true);
  }

  async function send() {
    if (!canReview || !confirming) return;
    setSending(true);
    setProblem("");
    const data = new FormData();
    data.append("title", shareTitle.trim());
    data.append("body", shareBody.trim());
    data.append("zooName", shareZoo.trim());
    data.append("visitedAt", shareDate);
    data.append("visibility", shareVisibility);
    if (photo?.status === "ready") data.append("file", photo.file);
    try {
      const response = await fetch("/api/posts", { method: "POST", body: data });
      const result = (await response.json()) as { post?: CommunityPost; error?: string };
      if (!response.ok || !result.post) {
        setProblem(
          result.error || "投稿を確認できませんでした。自分の投稿を確認してからやり直してください。",
        );
        return;
      }
      setShareTitle("");
      setShareBody("");
      clearPhoto();
      setConfirming(false);
      setShareVisibility("unlisted");
      posted(result.post);
    } catch {
      setProblem("通信できませんでした。重複を防ぐため、再送する前に自分の投稿を確認してください。");
    } finally {
      setSending(false);
    }
  }

  function cancel() {
    if (!sending) {
      setConfirming(false);
      setProblem("");
      requestAnimationFrame(() => reviewButton.current?.focus());
    }
  }
  return (
    <form onSubmit={review}>
      <fieldset disabled={sending}>
        <label htmlFor="share-zoo">動物園名</label>
        <input
          id="share-zoo"
          required
          value={shareZoo}
          onChange={(event) => setShareZoo(event.target.value)}
          maxLength={80}
          placeholder="例：上野動物園"
        />
        <label htmlFor="share-title">タイトル</label>
        <input
          id="share-title"
          required
          value={shareTitle}
          onChange={(event) => setShareTitle(event.target.value)}
          maxLength={80}
          placeholder="例：午後のペンギン"
        />
        <label htmlFor="share-body">観察メモ</label>
        <textarea
          id="share-body"
          required
          value={shareBody}
          onChange={(event) => setShareBody(event.target.value)}
          maxLength={1200}
          rows={4}
          placeholder="例　ペンギンが翼で水をかいて向きを変えた。"
        />
        <div className="share-form-row">
          <div>
            <label htmlFor="share-date">来園日</label>
            <input
              id="share-date"
              required
              type="date"
              max={date}
              value={shareDate}
              onChange={(event) => setShareDate(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="share-visibility">公開範囲</label>
            <select
              id="share-visibility"
              aria-describedby="visibility-help"
              value={shareVisibility}
              onChange={(event) => setShareVisibility(event.target.value)}
            >
              <option value="unlisted">リンクを知っている人</option>
              <option value="public">全体に公開</option>
            </select>
          </div>
        </div>
        <p className="share-privacy-warning" id="visibility-help" aria-live="polite">
          {shareVisibility === "public"
            ? "誰でも一覧から読めます。"
            : "リンクを知る人は、転送を受けた人も含めて読めます。"}
          動物園名と来園日も共有されます。
        </p>
        <p className="muted photo-hint" id="photo-hint">
          写真は任意です。3 MB以下のJPEG・PNG・WebPを選べます。
        </p>
        <div className="inline-actions">
          <button
            type="button"
            className="secondary"
            aria-describedby="photo-hint"
            onClick={() => photoInput.current?.click()}
          >
            {photo ? "写真を変更" : "写真を選ぶ"}
          </button>
          {photo && (
            <button className="plain" type="button" onClick={clearPhoto}>
              写真を外す
            </button>
          )}
        </div>
        <input
          hidden
          id="share-image"
          type="file"
          ref={photoInput}
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void selectPhoto(e.currentTarget)}
        />
        {photo && (
          <div className="photo-review">
            {photo.status === "processing" && <p role="status">写真から撮影情報を取り除いています…</p>}
            {photo.status === "failed" && (
              <p className="warning" role="alert">
                {photo.message}
              </p>
            )}
            {preview && (
              <>
                <Image
                  width={420}
                  height={300}
                  className="preview"
                  src={preview}
                  alt="添付する写真のプレビュー"
                  unoptimized
                />
                <p role="status" className="muted">
                  撮影情報と元のファイル名を除いた写真です。
                </p>
              </>
            )}
          </div>
        )}
      </fieldset>
      {problem && !confirming && (
        <p className="warning" role="alert">
          {problem}
        </p>
      )}
      <button ref={reviewButton} className="share-submit-button" type="submit" disabled={!canReview}>
        共有内容を確認
      </button>
      {confirming && (
        <dialog
          aria-label="共有する内容"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={(event) => {
            event.preventDefault();
            cancel();
          }}
        >
          <h3>{shareVisibility === "public" ? "全体に公開しますか？" : "リンク限定で共有しますか？"}</h3>
          <p>
            {shareVisibility === "public"
              ? "一覧から誰でも読める投稿になります。"
              : "リンクを転送された人も読めます。一覧には表示されません。"}
          </p>
          <p>
            {shareZoo.trim()}　{shareDate}
          </p>
          <h4>{shareTitle.trim()}</h4>
          <p className="review-text">{shareBody.trim()}</p>
          {preview && <PhotoReview url={preview} />}
          <p>
            {preview
              ? "本文の氏名や連絡先、写真に写った顔や名札を確認してください。"
              : "氏名や連絡先を書いていないか確認してください。"}
          </p>
          {problem && (
            <p className="warning" role="alert">
              {problem}
            </p>
          )}
          <div className="inline-actions">
            <button className="secondary" type="button" onClick={cancel} disabled={sending}>
              入力に戻る
            </button>
            <button className="primary" type="button" onClick={() => void send()} disabled={!canReview}>
              {sending ? "送信中…" : shareVisibility === "public" ? "全体に公開する" : "リンク限定で共有する"}
            </button>
          </div>
        </dialog>
      )}
    </form>
  );
}
