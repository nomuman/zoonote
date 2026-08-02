"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Image from "next/image";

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

type VisitLog = {
  id: number;
  time: string;
  area: string;
  title: string;
  text: string;
  accent: string;
};

type CommunityPost = {
  id: string;
  zooName: string;
  title: string;
  body: string;
  visitedAt: string;
  createdAt: string;
  authorName: string;
  likeCount: number;
  likedByViewer: boolean;
  isOwner: boolean;
  mediaUrl: string | null;
  shareUrl: string;
};

type SessionUser = {
  displayName: string;
  email: string;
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
    note: "しっぽをゆらしながら、ゆっくりお昼寝中。",
    time: "10:14",
    seen: true,
    favorite: true,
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
    note: "いちばん高い葉っぱを、器用に舌でつまんでいた。",
    time: "10:42",
    seen: true,
    favorite: false,
    nextVisit: true,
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
    note: "水しぶきがきらきら。仲間と一緒に何度も泳いでいた。",
    time: "11:08",
    seen: true,
    favorite: true,
    nextVisit: true,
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
    note: "長い腕でゆっくり移動。目が合った気がした。",
    time: "11:36",
    seen: false,
    favorite: false,
    nextVisit: true,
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
    note: "今日はまだ会えていない。次は朝いちばんに行こう。",
    time: "—",
    seen: false,
    favorite: false,
    nextVisit: true,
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
    note: "百獣の王も、午後はのんびりモード。",
    time: "—",
    seen: false,
    favorite: false,
    nextVisit: false,
  },
];

const initialLogs: VisitLog[] = [
  {
    id: 1,
    time: "11:08",
    area: "ペンギンの海",
    title: "水しぶきの向こう",
    text: "ペンギンが水に飛び込む瞬間を見られた。今日は風が気持ちいい。",
    accent: "sky",
  },
  {
    id: 2,
    time: "10:42",
    area: "サバンナ",
    title: "葉っぱをひとくち",
    text: "キリンの舌は思っていたよりずっと器用。朝ごはんをじっくり観察。",
    accent: "mustard",
  },
];

const categoryOptions = ["すべて", "森", "アフリカ", "水辺"];
const animalsStorageKey = "zoonote-animals-v1";
const logsStorageKey = "zoonote-logs-v1";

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
  const [logs, setLogs] = useState(initialLogs);
  const [filter, setFilter] = useState<(typeof filterOptions)[number]["id"]>("all");
  const [category, setCategory] = useState("すべて");
  const [query, setQuery] = useState("");
  const [memo, setMemo] = useState("");
  const [memoArea, setMemoArea] = useState("今日のひとこと");
  const [notice, setNotice] = useState("今日の記録を開いています");
  const [isHydrated, setIsHydrated] = useState(false);
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>([]);
  const [communityLoading, setCommunityLoading] = useState(true);
  const [communityError, setCommunityError] = useState("");
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [signInPath, setSignInPath] = useState<string | null>(null);
  const [shareZoo, setShareZoo] = useState("井の頭自然文化園");
  const [shareTitle, setShareTitle] = useState("");
  const [shareBody, setShareBody] = useState("");
  const [shareDate, setShareDate] = useState("2026-08-02");
  const [shareVisibility, setShareVisibility] = useState("unlisted");
  const [shareImage, setShareImage] = useState<File | null>(null);
  const [shareSubmitting, setShareSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const storedAnimals = window.localStorage.getItem(animalsStorageKey);
        const storedLogs = window.localStorage.getItem(logsStorageKey);
        if (storedAnimals) {
          const parsedAnimals = JSON.parse(storedAnimals);
          if (Array.isArray(parsedAnimals)) setAnimals(parsedAnimals);
        }
        if (storedLogs) {
          const parsedLogs = JSON.parse(storedLogs);
          if (Array.isArray(parsedLogs)) setLogs(parsedLogs);
        }
      } catch {
        setNotice("保存データを読み込めませんでした");
      } finally {
        setIsHydrated(true);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    window.localStorage.setItem(animalsStorageKey, JSON.stringify(animals));
    window.localStorage.setItem(logsStorageKey, JSON.stringify(logs));
  }, [animals, isHydrated, logs]);

  useEffect(() => {
    const loadCommunity = async () => {
      try {
        const [postsResponse, meResponse] = await Promise.all([
          fetch("/api/posts"),
          fetch("/api/me"),
        ]);
        if (!postsResponse.ok) throw new Error("共有フィードを読み込めませんでした");
        const postsData = (await postsResponse.json()) as { posts?: CommunityPost[] };
        const meData = (await meResponse.json()) as {
          user?: SessionUser | null;
          signInPath?: string;
        };
        setCommunityPosts(postsData.posts ?? []);
        setCurrentUser(meData.user ?? null);
        setSignInPath(meData.signInPath ?? null);
      } catch (error) {
        setCommunityError(error instanceof Error ? error.message : "共有フィードを読み込めませんでした");
      } finally {
        setCommunityLoading(false);
      }
    };

    void loadCommunity();
  }, []);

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

  const toggleStatus = (
    id: number,
    key: "seen" | "favorite" | "nextVisit",
    message: string,
  ) => {
    const target = animals.find((animal) => animal.id === id);
    if (!target) return;

    const nextValue = !target[key];
    setAnimals((current) =>
      current.map((animal) => (animal.id === id ? { ...animal, [key]: nextValue } : animal)),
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
        time: "いま",
        area: memoArea,
        title: "新しい観察メモ",
        text: trimmedMemo,
        accent: "coral",
      },
      ...current,
    ]);
    setMemo("");
    setNotice("観察メモを追加しました");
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

    setShareSubmitting(true);
    try {
      const postForm = new FormData();
      postForm.append("title", title);
      postForm.append("body", body);
      postForm.append("zooName", zooName);
      postForm.append("visitedAt", shareDate);
      postForm.append("visibility", shareVisibility);
      if (shareImage) postForm.append("file", shareImage);
      const postResponse = await fetch("/api/posts", {
        method: "POST",
        body: postForm,
      });
      const postData = (await postResponse.json()) as { post?: CommunityPost; error?: string };
      if (!postResponse.ok || !postData.post) throw new Error(postData.error ?? "投稿を共有できませんでした");

      setCommunityPosts((current) => [postData.post as CommunityPost, ...current]);
      setShareTitle("");
      setShareBody("");
      setShareImage(null);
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
      const data = (await response.json()) as { liked?: boolean; likeCount?: number; error?: string; signInPath?: string };
      if (response.status === 401 && data.signInPath) {
        window.location.assign(data.signInPath);
        return;
      }
      if (!response.ok || typeof data.likeCount !== "number") throw new Error(data.error ?? "いいねを更新できませんでした");
      setCommunityPosts((current) => current.map((post) => post.id === postId ? { ...post, likedByViewer: Boolean(data.liked), likeCount: data.likeCount as number } : post));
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
          <span className="brand-mark" aria-hidden="true">✳</span>
          <span>
            <strong>ZOONOTE</strong>
            <small>どうぶつ園ノート</small>
          </span>
        </a>
        <div className="topbar-actions">
          <span className="online-indicator"><i aria-hidden="true" />端末に保存中</span>
          <button className="avatar-button" type="button" aria-label="プロフィールを開く">ゆ</button>
        </div>
      </header>

      <div className="page-content" id="top">
        <section className="welcome-row" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">SUNDAY, AUGUST 2, 2026</p>
            <h1 id="page-title">今日の来園ノート</h1>
            <p className="intro">見つけた動物を、そっと記録しておこう。</p>
          </div>
          <div className="visit-streak" aria-label="今月の来園回数">
            <span className="streak-icon" aria-hidden="true">☼</span>
            <span><strong>3</strong><small>今月の来園</small></span>
          </div>
        </section>

        <section className="hero-card" aria-label="今日の来園サマリー">
          <div className="hero-copy">
            <div className="hero-kicker"><span>●</span> VISIT IN PROGRESS</div>
            <h2>園内の空気を、<br /><em>ポケットに。</em></h2>
            <p>今日は {stats.seen} 種類の動物に会いました。<br />気になったことは、あとからでも書き足せます。</p>
            <a className="text-link" href="#animals">動物の記録を見る <span aria-hidden="true">↗</span></a>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-sun" />
            <div className="hero-branch" />
            <div className="hero-animal">🦒</div>
            <span className="hero-leaf leaf-one">✦</span>
            <span className="hero-leaf leaf-two">✦</span>
            <span className="hero-label label-top">10:42<br /><small>サバンナ</small></span>
            <span className="hero-label label-bottom">37°<br /><small>晴れ</small></span>
          </div>
        </section>

        <section className="stats-grid" aria-label="今日の記録">
          <article className="stat-card stat-card-primary">
            <div className="stat-icon" aria-hidden="true">◎</div>
            <div><strong>{stats.seen}<small> / {animals.length}</small></strong><span>出会った動物</span></div>
            <div className="progress-track" aria-label={`${stats.seen}種類中${animals.length}種類を記録`}><span style={{ width: `${(stats.seen / animals.length) * 100}%` }} /></div>
          </article>
          <article className="stat-card">
            <div className="stat-icon coral-icon" aria-hidden="true">♡</div>
            <div><strong>{stats.favorite}</strong><span>お気に入り</span></div>
            <span className="stat-arrow" aria-hidden="true">↗</span>
          </article>
          <article className="stat-card">
            <div className="stat-icon mustard-icon" aria-hidden="true">▱</div>
            <div><strong>{stats.nextVisit}</strong><span>次回見たい</span></div>
            <span className="stat-arrow" aria-hidden="true">↗</span>
          </article>
        </section>

        <section className="community-section" id="community" aria-labelledby="community-title">
          <div className="section-heading community-heading">
            <div><p className="eyebrow">SHARED FIELD NOTES</p><h2 id="community-title">みんなの来園ノート</h2></div>
            <span className="result-count">COMMUNITY</span>
          </div>
          <div className="community-layout">
            <article className="share-form-card">
              <div className="community-card-kicker"><span aria-hidden="true">✦</span> SHARE YOUR VISIT</div>
              <h3>今日の発見を共有</h3>
              <p className="share-form-description">動物園で見つけた小さな瞬間を、ほかの来園者にも届けよう。</p>
              {currentUser ? <p className="signed-in-note">{currentUser.displayName} として共有できます</p> : <p className="signed-in-note">共有といいねにはChatGPTでのサインインが必要です。</p>}
              <form onSubmit={submitShare}>
                <label htmlFor="share-zoo">動物園名</label>
                <input id="share-zoo" value={shareZoo} onChange={(event) => setShareZoo(event.target.value)} maxLength={80} placeholder="例：上野動物園" />
                <label htmlFor="share-title">タイトル</label>
                <input id="share-title" value={shareTitle} onChange={(event) => setShareTitle(event.target.value)} maxLength={80} placeholder="例：午後のペンギン" />
                <label htmlFor="share-body">観察メモ</label>
                <textarea id="share-body" value={shareBody} onChange={(event) => setShareBody(event.target.value)} maxLength={1200} rows={4} placeholder="心に残ったことを書いてみよう" />
                <div className="share-form-row">
                  <div><label htmlFor="share-date">来園日</label><input id="share-date" type="date" value={shareDate} onChange={(event) => setShareDate(event.target.value)} /></div>
                  <div><label htmlFor="share-visibility">公開範囲</label><select id="share-visibility" value={shareVisibility} onChange={(event) => setShareVisibility(event.target.value)}><option value="unlisted">リンクを知っている人</option><option value="public">全世界に公開</option></select></div>
                </div>
                <p className="share-privacy-warning">「全世界に公開」を選ぶと、名前・動物園名・来園日・本文・写真が公開されます。</p>
                <label htmlFor="share-image">写真（3MBまで）</label>
                <input id="share-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setShareImage(event.target.files?.[0] ?? null)} />
                <button className="share-submit-button" type="submit" disabled={!currentUser || shareSubmitting}>{shareSubmitting ? "共有中…" : "来園ノートを共有する"}<span aria-hidden="true">↗</span></button>
                {!currentUser && signInPath ? <a className="share-signin-link" href={signInPath}>サインインして共有する</a> : null}
              </form>
            </article>

            <div className="community-feed" aria-live="polite">
              {communityLoading ? <div className="community-state">共有ノートを読み込んでいます…</div> : null}
              {!communityLoading && communityError ? <div className="community-state is-error">{communityError}<span>D1/R2を接続すると共有機能が有効になります。</span></div> : null}
              {!communityLoading && !communityError && communityPosts.length === 0 ? <div className="community-state">まだ共有ノートはありません。最初の一件を残してみよう。</div> : null}
              {communityPosts.map((post) => (
                <article className="community-post-card" key={post.id}>
                  {post.mediaUrl ? <Image className="community-post-image" src={post.mediaUrl} alt="" width={600} height={600} unoptimized /> : <div className="community-post-placeholder" aria-hidden="true">✦</div>}
                  <div className="community-post-content">
                    <div className="community-post-meta"><span>{post.zooName}</span><span>{post.visitedAt}</span></div>
                    <h3>{post.title}</h3>
                    <p>{post.body}</p>
                    <div className="community-post-footer"><span>by {post.authorName}</span><div><button className={`like-button ${post.likedByViewer ? "is-liked" : ""}`} type="button" onClick={() => void togglePostLike(post.id)} aria-pressed={post.likedByViewer}>♡ {post.likeCount}</button><a href={post.shareUrl}>ノートを開く ↗</a>{post.isOwner ? <button className="delete-button" type="button" onClick={() => void deletePost(post.id)}>削除</button> : null}<button className="report-button" type="button" onClick={() => void reportPost(post.id)}>通報</button></div></div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <div className="content-grid">
          <section className="animals-panel" id="animals" aria-labelledby="animals-title">
            <div className="section-heading">
              <div><p className="eyebrow">MY FIELD NOTES</p><h2 id="animals-title">動物の記録</h2></div>
              <span className="result-count">{visibleAnimals.length} ANIMALS</span>
            </div>

            <div className="toolbar">
              <label className="search-box">
                <span aria-hidden="true">⌕</span>
                <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="動物やエリアを検索" aria-label="動物やエリアを検索" />
              </label>
              <div className="category-tabs" aria-label="エリアで絞り込む">
                {categoryOptions.map((option) => <button type="button" key={option} className={category === option ? "is-active" : ""} onClick={() => setCategory(option)}>{option}</button>)}
              </div>
            </div>

            <div className="filter-tabs" role="tablist" aria-label="記録の種類">
              {filterOptions.map((option) => <button type="button" role="tab" aria-selected={filter === option.id} key={option.id} className={filter === option.id ? "is-active" : ""} onClick={() => setFilter(option.id)}>{option.label}</button>)}
            </div>

            <div className="animal-list">
              {visibleAnimals.length > 0 ? visibleAnimals.map((animal) => (
                <article className={`animal-card animal-${animal.color}`} key={animal.id}>
                  <div className="animal-visual"><span className="animal-emoji" aria-hidden="true">{animal.emoji}</span><span className="animal-time">{animal.time}</span></div>
                  <div className="animal-info">
                    <div className="animal-title"><div><h3>{animal.name}</h3><span>{animal.reading}</span></div><button type="button" className={`favorite-button ${animal.favorite ? "is-favorite" : ""}`} onClick={() => toggleStatus(animal.id, "favorite", "お気に入りに追加しました")} aria-label={`${animal.name}をお気に入りに${animal.favorite ? "登録済み" : "登録"}`} aria-pressed={animal.favorite}><ActionIcon type="heart" /></button></div>
                    <p className="animal-detail"><span aria-hidden="true">⌁</span>{animal.detail}</p>
                    <p className="animal-note">{animal.note}</p>
                    <div className="animal-footer"><span className="area-label">{animal.area}</span><div className="animal-actions"><button type="button" className={animal.seen ? "is-active" : ""} onClick={() => toggleStatus(animal.id, "seen", "見た動物に追加しました")} aria-label={`${animal.name}を見た記録に${animal.seen ? "登録済み" : "登録"}`} aria-pressed={animal.seen}><ActionIcon type="eye" /> {animal.seen ? "見た" : "未確認"}</button><button type="button" className={animal.nextVisit ? "is-active" : ""} onClick={() => toggleStatus(animal.id, "nextVisit", "次回見たい動物に追加しました")} aria-label={`${animal.name}を次回見たい動物に${animal.nextVisit ? "登録済み" : "登録"}`} aria-pressed={animal.nextVisit}><ActionIcon type="bookmark" /> 次回</button></div></div>
                  </div>
                </article>
              )) : <div className="empty-state"><span aria-hidden="true">◌</span><h3>まだ見つかりません</h3><p>検索語や絞り込みを変えてみてください。</p></div>}
            </div>
          </section>

          <aside className="notes-column">
            <section className="memo-card" aria-labelledby="memo-title">
              <div className="memo-card-top"><span className="memo-pin" aria-hidden="true">✦</span><span className="eyebrow">QUICK NOTE</span></div>
              <h2 id="memo-title">今日のひとこと</h2>
              <p>ふとした発見を、忘れないうちに。</p>
              <form onSubmit={addMemo}>
                <label htmlFor="memo-area">エリア</label>
                <select id="memo-area" value={memoArea} onChange={(event) => setMemoArea(event.target.value)}><option>今日のひとこと</option><option>アジアの森</option><option>サバンナ</option><option>ペンギンの海</option><option>熱帯雨林</option></select>
                <label htmlFor="memo-text">観察メモ</label>
                <textarea id="memo-text" value={memo} onChange={(event) => setMemo(event.target.value)} placeholder="例：葉っぱの音に耳をすませていた" rows={4} />
                <button className="submit-button" type="submit">メモを残す <span aria-hidden="true">＋</span></button>
              </form>
              <p className="save-note"><span aria-hidden="true">⌁</span> この端末だけに保存されます</p>
            </section>

            <section className="timeline-card" aria-labelledby="timeline-title">
              <div className="section-heading compact-heading"><div><p className="eyebrow">TODAY&apos;S MOMENTS</p><h2 id="timeline-title">今日のメモ</h2></div><span className="timeline-date">8.02</span></div>
              <div className="timeline-list">
                {logs.map((log) => <article className="timeline-item" key={log.id}><div className={`timeline-dot dot-${log.accent}`} /><div><div className="timeline-meta"><span>{log.time}</span><span>{log.area}</span></div><h3>{log.title}</h3><p>{log.text}</p></div></article>)}
              </div>
              <button className="view-all-button" type="button" onClick={() => setNotice("今日のメモを表示しています")}>すべてのメモを見る <span aria-hidden="true">→</span></button>
            </section>
          </aside>
        </div>

        <div className="notice" role="status" aria-live="polite"><span aria-hidden="true">✦</span>{notice}</div>
      </div>
    </main>
  );
}
