"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { browserStorage, openNotebook, saveNotebook, type VisitLog } from "../lib/notebook";
import { preparePhoto } from "../lib/photo";

type Animal = {
  id: number;
  name: string;
  reading: string;
  area: string;
  category: string;
  emoji: string;
  color: string;
  detail: string;
  note: string;
  time: string;
  seen: boolean;
  favorite: boolean;
  nextVisit: boolean;
};

type CommunityPost = {
  id: string;
  zooName: string;
  title: string;
  body: string;
  visitedAt: string;
  createdAt: string;
  visibility: "public" | "unlisted" | "deleting";
  authorName: string;
  likeCount: number;
  likedByViewer: boolean;
  isOwner: boolean;
  mediaUrl: string | null;
  shareUrl: string;
};

type PostPage = { posts: CommunityPost[]; nextCursor: string | null };

type SessionUser = {
  displayName: string;
};

const filterOptions = [
  { id: "all", label: "すべて" },
  { id: "seen", label: "見た" },
  { id: "favorite", label: "お気に入り" },
  { id: "nextVisit", label: "次回見たい" },
] as const;

const initialAnimals: Animal[] = [
  {
    id: 1,
    name: "レッサーパンダ",
    reading: "Lesser panda",
    area: "アジアの森",
    category: "森",
    emoji: "🦊",
    color: "coral",
    detail: "木の上でひと休み",
    note: "木の上では、しっぽをどこに置いている？",
    time: "",
    seen: false,
    favorite: false,
    nextVisit: false,
  },
  {
    id: 2,
    name: "アミメキリン",
    reading: "Reticulated giraffe",
    area: "サバンナ",
    category: "アフリカ",
    emoji: "🦒",
    color: "mustard",
    detail: "首をのばして朝ごはん",
    note: "高い枝の葉をどうやってつまむ？",
    time: "",
    seen: false,
    favorite: false,
    nextVisit: false,
  },
  {
    id: 3,
    name: "フンボルトペンギン",
    reading: "Humboldt penguin",
    area: "ペンギンの海",
    category: "水辺",
    emoji: "🐧",
    color: "sky",
    detail: "水の中をすいすい",
    note: "水中で方向を変えるとき、翼はどう動く？",
    time: "",
    seen: false,
    favorite: false,
    nextVisit: false,
  },
  {
    id: 4,
    name: "ボルネオオランウータン",
    reading: "Bornean orangutan",
    area: "熱帯雨林",
    category: "森",
    emoji: "🦧",
    color: "rust",
    detail: "ロープの上で考えごと",
    note: "ロープを渡るとき、手と足はどの順番で動く？",
    time: "",
    seen: false,
    favorite: false,
    nextVisit: false,
  },
  {
    id: 5,
    name: "ホッキョクグマ",
    reading: "Polar bear",
    area: "北極の海",
    category: "水辺",
    emoji: "🐻‍❄️",
    color: "ice",
    detail: "水面にぷかり",
    note: "水に浮かんでいるとき、足はどちらを向く？",
    time: "",
    seen: false,
    favorite: false,
    nextVisit: false,
  },
  {
    id: 6,
    name: "ライオン",
    reading: "African lion",
    area: "ライオンの丘",
    category: "アフリカ",
    emoji: "🦁",
    color: "amber",
    detail: "大きなあくび",
    note: "あくびをした後、どんな姿勢に戻る？",
    time: "",
    seen: false,
    favorite: false,
    nextVisit: false,
  },
];

const currentTime = () => new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });

const categoryOptions = ["すべて", "森", "アフリカ", "水辺"];

function ActionIcon({ type }: { type: "eye" | "heart" | "bookmark" }) {
  if (type === "heart") {
    return <span aria-hidden="true">♡</span>;
  }

  if (type === "bookmark") {
    return <span aria-hidden="true">▱</span>;
  }

  return <span aria-hidden="true">◉</span>;
}

export default function Home() {
  const [animals, setAnimals] = useState(initialAnimals);
  const [logs, setLogs] = useState<VisitLog[]>([]);
  const [filter, setFilter] = useState<(typeof filterOptions)[number]["id"]>("all");
  const [category, setCategory] = useState("すべて");
  const [query, setQuery] = useState("");
  const [memo, setMemo] = useState("");
  const [memoArea, setMemoArea] = useState("今日のひとこと");
  const [notice, setNotice] = useState("今日の記録を開いています");
  const [storageStatus, setStorageStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [today, setToday] = useState("");
  const [mine, setMine] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>([]);
  const [communityLoading, setCommunityLoading] = useState(true);
  const [communityError, setCommunityError] = useState("");
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [signInPath, setSignInPath] = useState<string | null>(null);
  const [shareZoo, setShareZoo] = useState("");
  const [shareTitle, setShareTitle] = useState("");
  const [shareBody, setShareBody] = useState("");
  const [shareDate, setShareDate] = useState("");
  const [shareVisibility, setShareVisibility] = useState("unlisted");
  const [shareImage, setShareImage] = useState<File | null>(null);
  const [shareSubmitting, setShareSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const now = new Date();
      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      setShareDate((date) => date || now.toISOString().slice(0, 10));
      setToday(now.toISOString().slice(0, 10));
      const notebook = openNotebook(browserStorage(), initialAnimals);
      setAnimals(notebook.animals);
      setLogs(notebook.logs);
      setStorageStatus(notebook.writable ? "ready" : "unavailable");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (storageStatus !== "ready") return;
    if (!saveNotebook(browserStorage(), animals, logs)) {
      queueMicrotask(() => setStorageStatus("unavailable"));
    }
  }, [animals, storageStatus, logs]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const load = async () => {
      try {
        const [postsResponse, meResponse] = await Promise.all([
          fetch("/api/posts", { signal }),
          fetch("/api/me", { signal }),
        ]);
        if (!postsResponse.ok || !meResponse.ok) throw new Error("共有ノートを読み込めませんでした");
        const postsData = (await postsResponse.json()) as PostPage;
        const meData = (await meResponse.json()) as { user: SessionUser | null; signInPath: string | null };
        if (signal.aborted) return;
        setCommunityPosts(postsData.posts);
        setNextCursor(postsData.nextCursor);
        setCurrentUser(meData.user);
        setSignInPath(meData.signInPath);
      } catch {
        if (!signal.aborted) setCommunityError("共有ノートを読み込めませんでした");
      } finally {
        if (!signal.aborted) setCommunityLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, []);

  async function showPosts(own: boolean, cursor: string | null = null) {
    setCommunityLoading(true);
    setCommunityError("");
    const query = new URLSearchParams();
    if (own) query.set("mine", "1");
    if (cursor) query.set("cursor", cursor);
    try {
      const response = await fetch("/api/posts?" + query);
      if (!response.ok) throw new Error();
      const data = (await response.json()) as PostPage;
      setMine(own);
      setNextCursor(data.nextCursor);
      setCommunityPosts((current) => (cursor ? [...current, ...data.posts] : data.posts));
    } catch {
      setCommunityError("共有ノートを読み込めませんでした。もう一度お試しください。");
    } finally {
      setCommunityLoading(false);
    }
  }

  const stats = useMemo(
    () => ({
      seen: animals.filter((animal) => animal.seen).length,
      favorite: animals.filter((animal) => animal.favorite).length,
      nextVisit: animals.filter((animal) => animal.nextVisit).length,
    }),
    [animals],
  );

  const visibleAnimals = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return animals.filter((animal) => {
      const matchesFilter =
        filter === "all" ||
        (filter === "seen" && animal.seen) ||
        (filter === "favorite" && animal.favorite) ||
        (filter === "nextVisit" && animal.nextVisit);
      const matchesCategory = category === "すべて" || animal.category === category;
      const matchesQuery =
        !normalizedQuery ||
        `${animal.name} ${animal.reading} ${animal.area}`.toLowerCase().includes(normalizedQuery);

      return matchesFilter && matchesCategory && matchesQuery;
    });
  }, [animals, category, filter, query]);

  const toggleStatus = (id: number, key: "seen" | "favorite" | "nextVisit", message: string) => {
    const target = animals.find((animal) => animal.id === id);
    if (!target) return;

    const nextValue = !target[key];
    const time = key === "seen" ? (nextValue ? currentTime() : "") : target.time;
    setAnimals((current) =>
      current.map((animal) => (animal.id === id ? { ...animal, time, [key]: nextValue } : animal)),
    );
    setNotice(nextValue ? message : `${message}を取り消しました`);
  };

  const addMemo = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedMemo = memo.trim();
    if (!trimmedMemo) {
      setNotice("ひとことメモを入力してください");
      return;
    }

    setLogs((current) => [
      {
        id: Date.now(),
        time: currentTime(),
        area: memoArea,
        title: today || "観察メモ",
        text: trimmedMemo,
        accent: "coral",
      },
      ...current,
    ]);
    setMemo("");
    setNotice(storageStatus === "ready" ? "観察メモを追加しました" : "メモはこのページを閉じると消えます");
  };

  const submitShare = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!currentUser) {
      setNotice("共有するにはChatGPTでサインインしてください");
      return;
    }

    const title = shareTitle.trim();
    const body = shareBody.trim();
    const zooName = shareZoo.trim();
    if (!title || !body || !zooName || !shareDate) {
      setNotice("動物園名・タイトル・本文・来園日を入力してください");
      return;
    }

    const form = event.currentTarget;
    setShareSubmitting(true);
    try {
      const postForm = new FormData();
      postForm.append("title", title);
      postForm.append("body", body);
      postForm.append("zooName", zooName);
      postForm.append("visitedAt", shareDate);
      postForm.append("visibility", shareVisibility);
      if (shareImage) postForm.append("file", await preparePhoto(shareImage));
      const postResponse = await fetch("/api/posts", {
        method: "POST",
        body: postForm,
      });
      const postData = (await postResponse.json()) as { post?: CommunityPost; error?: string };
      if (!postResponse.ok || !postData.post) throw new Error(postData.error ?? "投稿を共有できませんでした");

      const post = postData.post;
      if (post.visibility === "unlisted" && !mine) {
        setMine(true);
        setCommunityPosts([post]);
        setNextCursor(null);
        await showPosts(true);
      } else {
        setCommunityPosts((current) => [post, ...current]);
      }
      setShareTitle("");
      setShareBody("");
      setShareImage(null);
      const imageInput = form.querySelector<HTMLInputElement>("#share-image");
      if (imageInput) imageInput.value = "";
      setShareVisibility("unlisted");
      setNotice(shareVisibility === "public" ? "来園ノートを共有しました" : "限定公開のノートを作成しました");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "投稿を共有できませんでした");
    } finally {
      setShareSubmitting(false);
    }
  };

  const togglePostLike = async (postId: string) => {
    if (!currentUser) {
      if (signInPath) window.location.assign(signInPath);
      else setNotice("いいねするにはChatGPTでサインインしてください");
      return;
    }

    try {
      const response = await fetch(`/api/posts/${encodeURIComponent(postId)}/like`, { method: "POST" });
      const data = (await response.json()) as {
        liked?: boolean;
        likeCount?: number;
        error?: string;
        signInPath?: string;
      };
      if (response.status === 401 && data.signInPath) {
        window.location.assign(data.signInPath);
        return;
      }
      if (!response.ok || typeof data.likeCount !== "number")
        throw new Error(data.error ?? "いいねを更新できませんでした");
      setCommunityPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? { ...post, likedByViewer: Boolean(data.liked), likeCount: data.likeCount as number }
            : post,
        ),
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "いいねを更新できませんでした");
    }
  };

  const deletePost = async (postId: string) => {
    if (!window.confirm("この共有ノートを削除しますか？")) return;
    try {
      const response = await fetch(`/api/posts/${encodeURIComponent(postId)}`, { method: "DELETE" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "投稿を削除できませんでした");
      setCommunityPosts((current) => current.filter((post) => post.id !== postId));
      setNotice("共有ノートを削除しました");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "投稿を削除できませんでした");
    }
  };

  const reportPost = async (postId: string) => {
    if (!window.confirm("この投稿を不適切な内容として通報しますか？")) return;
    if (!currentUser) {
      if (signInPath) window.location.assign(signInPath);
      else setNotice("通報にはChatGPTでのサインインが必要です");
      return;
    }
    try {
      const response = await fetch(`/api/posts/${encodeURIComponent(postId)}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "inappropriate" }),
      });
      const data = (await response.json()) as { error?: string; signInPath?: string; reported?: boolean };
      if (response.status === 401 && data.signInPath) {
        window.location.assign(data.signInPath);
        return;
      }
      if (!response.ok) throw new Error(data.error ?? "通報を受け付けられませんでした");
      setNotice(data.reported ? "通報を受け付けました" : "この投稿はすでに通報済みです");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "通報を受け付けられませんでした");
    }
  };

  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="どうぶつ園ノートのトップへ">
          <span className="brand-mark" aria-hidden="true">
            ✳
          </span>
          <span>
            <strong>ZOONOTE</strong>
            <small>どうぶつ園ノート</small>
          </span>
        </a>
        <div className="topbar-actions">
          <span className="online-indicator">
            <i aria-hidden="true" />
            {storageStatus === "ready"
              ? "このブラウザに保存"
              : storageStatus === "loading"
                ? "読み込み中"
                : "保存できません"}
          </span>
          <a href="#memo-text">メモを書く</a>
        </div>
      </header>

      <div className="page-content" id="top">
        {storageStatus === "unavailable" && (
          <p role="alert">
            保存データを読み書きできないため、自動保存を停止しました。ページを閉じる前にメモをコピーしてください。
          </p>
        )}
        <section className="welcome-row" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">{today}</p>
            <h1 id="page-title">今日の来園ノート</h1>
            <p className="intro">見かけた動物に印をつけ、気づいたことをメモできます。</p>
          </div>
          <div className="visit-streak" aria-label="観察メモの件数">
            <span className="streak-icon" aria-hidden="true">
              ☼
            </span>
            <span>
              <strong>{logs.length}</strong>
              <small>観察メモ</small>
            </span>
          </div>
        </section>

        <section className="hero-card" aria-label="今日の来園サマリー">
          <div className="hero-copy">
            <div className="hero-kicker">
              <span>●</span> VISIT IN PROGRESS
            </div>
            <h2>
              キリンは葉を
              <br />
              <em>どうつまむ？</em>
            </h2>
            <p>
              「見た」と記録した動物は {stats.seen} 種類。
              <br />
              動物ごとの問いを観察のヒントにしてください。
            </p>
            <a className="text-link" href="#animals">
              動物の記録を見る <span aria-hidden="true">↗</span>
            </a>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-sun" />
            <div className="hero-branch" />
            <div className="hero-animal">🦒</div>
            <span className="hero-leaf leaf-one">✦</span>
            <span className="hero-leaf leaf-two">✦</span>
            <span className="hero-label label-top">
              キリン
              <br />
              <small>サバンナ</small>
            </span>
            <span className="hero-label label-bottom">
              観察のヒント
              <br />
              <small>舌の動き</small>
            </span>
          </div>
        </section>

        <section className="stats-grid" aria-label="今日の記録">
          <article className="stat-card stat-card-primary">
            <div className="stat-icon" aria-hidden="true">
              ◎
            </div>
            <div>
              <strong>
                {stats.seen}
                <small> / {animals.length}</small>
              </strong>
              <span>出会った動物</span>
            </div>
            <div className="progress-track" aria-label={`${animals.length}種類中${stats.seen}種類を記録`}>
              <span style={{ width: `${(stats.seen / animals.length) * 100}%` }} />
            </div>
          </article>
          <article className="stat-card">
            <div className="stat-icon coral-icon" aria-hidden="true">
              ♡
            </div>
            <div>
              <strong>{stats.favorite}</strong>
              <span>お気に入り</span>
            </div>
            <span className="stat-arrow" aria-hidden="true">
              ↗
            </span>
          </article>
          <article className="stat-card">
            <div className="stat-icon mustard-icon" aria-hidden="true">
              ▱
            </div>
            <div>
              <strong>{stats.nextVisit}</strong>
              <span>次回見たい</span>
            </div>
            <span className="stat-arrow" aria-hidden="true">
              ↗
            </span>
          </article>
        </section>

        <section className="community-section" id="community" aria-labelledby="community-title">
          <div className="section-heading community-heading">
            <div>
              <p className="eyebrow">SHARED FIELD NOTES</p>
              <h2 id="community-title">{mine ? "自分の投稿" : "みんなの来園ノート"}</h2>
            </div>
            {currentUser && (
              <button
                type="button"
                className="like-button"
                onClick={() => void showPosts(!mine)}
                disabled={communityLoading || shareSubmitting}
              >
                {mine ? "みんなの投稿に戻る" : "自分の投稿を見る"}
              </button>
            )}
          </div>
          <div className="community-layout">
            <article className="share-form-card">
              <div className="community-card-kicker">
                <span aria-hidden="true">✦</span> SHARE YOUR VISIT
              </div>
              <h3>今日の発見を共有</h3>
              <p className="share-form-description">共有する内容だけを、下の欄に入力してください。</p>
              {currentUser ? (
                <p className="signed-in-note">ほかの人には「{currentUser.displayName}」と表示されます。</p>
              ) : (
                <p className="signed-in-note">共有といいねにはChatGPTでのサインインが必要です。</p>
              )}
              <form onSubmit={submitShare}>
                <label htmlFor="share-zoo">動物園名</label>
                <input
                  id="share-zoo"
                  value={shareZoo}
                  onChange={(event) => setShareZoo(event.target.value)}
                  maxLength={80}
                  placeholder="例：上野動物園"
                />
                <label htmlFor="share-title">タイトル</label>
                <input
                  id="share-title"
                  value={shareTitle}
                  onChange={(event) => setShareTitle(event.target.value)}
                  maxLength={80}
                  placeholder="例：午後のペンギン"
                />
                <label htmlFor="share-body">観察メモ</label>
                <textarea
                  id="share-body"
                  value={shareBody}
                  onChange={(event) => setShareBody(event.target.value)}
                  maxLength={1200}
                  rows={4}
                  placeholder="心に残ったことを書いてみよう"
                />
                <div className="share-form-row">
                  <div>
                    <label htmlFor="share-date">来園日</label>
                    <input
                      id="share-date"
                      type="date"
                      value={shareDate}
                      onChange={(event) => setShareDate(event.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="share-visibility">公開範囲</label>
                    <select
                      id="share-visibility"
                      value={shareVisibility}
                      onChange={(event) => setShareVisibility(event.target.value)}
                    >
                      <option value="unlisted">リンクを知っている人</option>
                      <option value="public">全世界に公開</option>
                    </select>
                  </div>
                </div>
                <p className="share-privacy-warning">
                  {shareVisibility === "public"
                    ? "誰でも一覧から読めます。"
                    : "リンクを知る人は、転送を受けた人も含めて読めます。"}
                  動物園名・来園日・タイトル・本文・写真が共有されます。写り込みや個人情報を確認してください。
                </p>
                <label htmlFor="share-image">写真（3MBまで。撮影情報を除いて送信）</label>
                <input
                  id="share-image"
                  type="file"
                  disabled={shareSubmitting}
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => setShareImage(event.target.files?.[0] ?? null)}
                />
                <button
                  className="share-submit-button"
                  type="submit"
                  disabled={!currentUser || shareSubmitting || communityLoading}
                >
                  {shareSubmitting ? "共有中…" : "来園ノートを共有する"}
                  <span aria-hidden="true">↗</span>
                </button>
                {!currentUser && signInPath ? (
                  <a className="share-signin-link" href={signInPath}>
                    サインインして共有する
                  </a>
                ) : null}
              </form>
            </article>

            <div className="community-feed" aria-live="polite">
              {communityLoading && <div className="community-state">共有ノートを読み込んでいます…</div>}
              {!communityLoading && communityError ? (
                <div className="community-state is-error">{communityError}</div>
              ) : null}
              {!communityLoading && !communityError && communityPosts.length === 0 ? (
                <div className="community-state">共有ノートはまだありません。</div>
              ) : null}
              {communityPosts.map((post) =>
                post.visibility === "deleting" ? (
                  <article className="community-post-card" key={post.id}>
                    <div className="community-post-content">
                      <h3>{post.title}</h3>
                      <p>公開は停止しました。写真の削除をやり直してください。</p>
                      <button type="button" onClick={() => void deletePost(post.id)}>
                        削除を再試行
                      </button>
                    </div>
                  </article>
                ) : (
                  <article className="community-post-card" key={post.id}>
                    {post.mediaUrl ? (
                      <Image
                        className="community-post-image"
                        src={post.mediaUrl}
                        alt=""
                        width={600}
                        height={600}
                        unoptimized
                      />
                    ) : (
                      <div className="community-post-placeholder" aria-hidden="true">
                        ✦
                      </div>
                    )}
                    <div className="community-post-content">
                      <div className="community-post-meta">
                        <span>{post.zooName}</span>
                        <span>{post.visitedAt}</span>
                        {post.isOwner && (
                          <span>{post.visibility === "unlisted" ? "リンク限定" : "全体公開"}</span>
                        )}
                      </div>
                      <h3>{post.title}</h3>
                      <p>{post.body}</p>
                      <div className="community-post-footer">
                        <span>by {post.authorName}</span>
                        <div>
                          <button
                            className={`like-button ${post.likedByViewer ? "is-liked" : ""}`}
                            type="button"
                            onClick={() => void togglePostLike(post.id)}
                            aria-pressed={post.likedByViewer}
                          >
                            ♡ {post.likeCount}
                          </button>
                          <a href={post.shareUrl}>ノートを開く ↗</a>
                          {post.isOwner ? (
                            <button
                              className="delete-button"
                              type="button"
                              onClick={() => void deletePost(post.id)}
                            >
                              削除
                            </button>
                          ) : null}
                          <button
                            className="report-button"
                            type="button"
                            onClick={() => void reportPost(post.id)}
                          >
                            通報
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ),
              )}
              {nextCursor && (
                <button
                  type="button"
                  className="like-button"
                  disabled={communityLoading || shareSubmitting}
                  onClick={() => void showPosts(mine, nextCursor)}
                >
                  続きを読む
                </button>
              )}
            </div>
          </div>
        </section>

        <div className="content-grid">
          <section className="animals-panel" id="animals" aria-labelledby="animals-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">MY FIELD NOTES</p>
                <h2 id="animals-title">動物の記録</h2>
              </div>
              <span className="result-count">{visibleAnimals.length} ANIMALS</span>
            </div>

            <div className="toolbar">
              <label className="search-box">
                <span aria-hidden="true">⌕</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="動物やエリアを検索"
                  aria-label="動物やエリアを検索"
                />
              </label>
              <div className="category-tabs" aria-label="エリアで絞り込む">
                {categoryOptions.map((option) => (
                  <button
                    type="button"
                    key={option}
                    className={category === option ? "is-active" : ""}
                    onClick={() => setCategory(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div className="filter-tabs" role="tablist" aria-label="記録の種類">
              {filterOptions.map((option) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={filter === option.id}
                  key={option.id}
                  className={filter === option.id ? "is-active" : ""}
                  onClick={() => setFilter(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="animal-list">
              {visibleAnimals.length > 0 ? (
                visibleAnimals.map((animal) => (
                  <article className={`animal-card animal-${animal.color}`} key={animal.id}>
                    <div className="animal-visual">
                      <span className="animal-emoji" aria-hidden="true">
                        {animal.emoji}
                      </span>
                      {animal.seen && animal.time && <span className="animal-time">{animal.time}</span>}
                    </div>
                    <div className="animal-info">
                      <div className="animal-title">
                        <div>
                          <h3>{animal.name}</h3>
                          <span>{animal.reading}</span>
                        </div>
                        <button
                          type="button"
                          className={`favorite-button ${animal.favorite ? "is-favorite" : ""}`}
                          onClick={() => toggleStatus(animal.id, "favorite", "お気に入りに追加しました")}
                          aria-label={`${animal.name}をお気に入りに${animal.favorite ? "登録済み" : "登録"}`}
                          aria-pressed={animal.favorite}
                        >
                          <ActionIcon type="heart" />
                        </button>
                      </div>
                      <p className="animal-detail">
                        <span aria-hidden="true">⌁</span>
                        {animal.detail}
                      </p>
                      <p className="animal-note">{animal.note}</p>
                      <div className="animal-footer">
                        <span className="area-label">{animal.area}</span>
                        <div className="animal-actions">
                          <button
                            type="button"
                            className={animal.seen ? "is-active" : ""}
                            onClick={() => toggleStatus(animal.id, "seen", "見た動物に追加しました")}
                            aria-label={`${animal.name}を見た記録に${animal.seen ? "登録済み" : "登録"}`}
                            aria-pressed={animal.seen}
                          >
                            <ActionIcon type="eye" /> {animal.seen ? "見た" : "未確認"}
                          </button>
                          <button
                            type="button"
                            className={animal.nextVisit ? "is-active" : ""}
                            onClick={() =>
                              toggleStatus(animal.id, "nextVisit", "次回見たい動物に追加しました")
                            }
                            aria-label={`${animal.name}を次回見たい動物に${animal.nextVisit ? "登録済み" : "登録"}`}
                            aria-pressed={animal.nextVisit}
                          >
                            <ActionIcon type="bookmark" /> 次回
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))
              ) : (
                <div className="empty-state">
                  <span aria-hidden="true">◌</span>
                  <h3>まだ見つかりません</h3>
                  <p>検索語や絞り込みを変えてみてください。</p>
                </div>
              )}
            </div>
          </section>

          <aside className="notes-column">
            <section className="memo-card" aria-labelledby="memo-title">
              <div className="memo-card-top">
                <span className="memo-pin" aria-hidden="true">
                  ✦
                </span>
                <span className="eyebrow">QUICK NOTE</span>
              </div>
              <h2 id="memo-title">今日のひとこと</h2>
              <p>ふとした発見を、忘れないうちに。</p>
              <form onSubmit={addMemo}>
                <label htmlFor="memo-area">エリア</label>
                <select id="memo-area" value={memoArea} onChange={(event) => setMemoArea(event.target.value)}>
                  <option>今日のひとこと</option>
                  <option>アジアの森</option>
                  <option>サバンナ</option>
                  <option>ペンギンの海</option>
                  <option>熱帯雨林</option>
                </select>
                <label htmlFor="memo-text">観察メモ</label>
                <textarea
                  id="memo-text"
                  value={memo}
                  onChange={(event) => setMemo(event.target.value)}
                  placeholder="例：葉っぱの音に耳をすませていた"
                  rows={4}
                />
                <button className="submit-button" type="submit">
                  メモを残す <span aria-hidden="true">＋</span>
                </button>
              </form>
              <p className="save-note">
                <span aria-hidden="true">⌁</span>{" "}
                {storageStatus === "ready" ? "このブラウザだけに保存されます" : "まだ保存されていません"}
              </p>
            </section>

            <section className="timeline-card" aria-labelledby="timeline-title">
              <div className="section-heading compact-heading">
                <div>
                  <p className="eyebrow">FIELD NOTES</p>
                  <h2 id="timeline-title">観察メモ</h2>
                </div>
                <span className="timeline-date">{logs.length}件</span>
              </div>
              <div className="timeline-list">
                {logs.map((log) => (
                  <article className="timeline-item" key={log.id}>
                    <div className={`timeline-dot dot-${log.accent}`} />
                    <div>
                      <div className="timeline-meta">
                        <span>{log.time}</span>
                        <span>{log.area}</span>
                      </div>
                      <h3>{log.title}</h3>
                      <p>{log.text}</p>
                    </div>
                  </article>
                ))}
              </div>
              {logs.length === 0 && <p>上の欄に書いたメモがここに並びます。</p>}
            </section>
          </aside>
        </div>

        <div className="notice" role="status" aria-live="polite">
          <span aria-hidden="true">✦</span>
          {notice}
        </div>
      </div>
    </main>
  );
}
