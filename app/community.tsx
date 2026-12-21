"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ShareForm } from "./share-form";
import { Icon } from "./icons";
export type CommunityPost = {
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

export function Community({ date }: { date: string }) {
  const [notice, setNotice] = useState("");
  const [attempt, retry] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const [mine, setMine] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>([]);
  const [communityLoading, setCommunityLoading] = useState(true);
  const [communityError, setCommunityError] = useState("");
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [signInPath, setSignInPath] = useState<string | null>(null);

  const composer = useRef<HTMLDetailsElement>(null);
  const [shareSubmitting, setShareSubmitting] = useState(false);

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
        setLoaded(true);
      } catch {
        if (!signal.aborted) setCommunityError("共有ノートを読み込めませんでした");
      } finally {
        if (!signal.aborted) setCommunityLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [attempt]);

  function reload() {
    if (loaded) return void showPosts(mine);
    setCommunityLoading(true);
    setCommunityError("");
    retry((count) => count + 1);
  }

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

  async function copyLink(path: string) {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setNotice("共有リンクをコピーしました");
    } catch {
      setNotice("コピーできませんでした。「ノートを開く」からアドレスをコピーしてください。");
    }
  }

  function posted(post: CommunityPost) {
    if (composer.current) composer.current.open = false;
    if (post.visibility === "unlisted" && !mine) {
      setMine(true);
      setCommunityPosts([post]);
      setNextCursor(null);
      void showPosts(true);
    } else {
      setCommunityPosts((current) => [post, ...current]);
    }
    setNotice(post.visibility === "public" ? "来園ノートを共有しました" : "限定公開のノートを作成しました");
    requestAnimationFrame(() => document.getElementById("post-" + post.id)?.focus());
  }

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
    <>
      {notice && (
        <p className="community-notice" role="status">
          {notice}
        </p>
      )}
      <section className="community-section" id="community" aria-labelledby="community-title">
        <div className="section-heading community-heading">
          <h1 id="community-title">{mine ? "自分の投稿" : "みんなのノート"}</h1>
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
          <article hidden={!loaded} className="share-form-card">
            {currentUser ? (
              <details ref={composer}>
                <summary>投稿を書く</summary>
                <p className="signed-in-note">
                  投稿者名は「{currentUser.displayName}」です。手元の観察メモは投稿に含まれません。
                </p>
                <ShareForm
                  date={date}
                  loading={communityLoading}
                  sending={shareSubmitting}
                  setSending={setShareSubmitting}
                  posted={posted}
                />
              </details>
            ) : (
              loaded && (
                <>
                  <p className="signed-in-note">投稿といいねにはChatGPTへのサインインが必要です。</p>
                  {signInPath && (
                    <a className="share-signin-link" href={signInPath}>
                      サインインして共有する
                    </a>
                  )}
                </>
              )
            )}
          </article>

          <div className="community-feed" aria-live="polite">
            {communityLoading && <div className="community-state">共有ノートを読み込んでいます…</div>}
            {!communityLoading && communityError ? (
              <div className="community-state is-error">
                {communityError}{" "}
                <button type="button" className="plain" onClick={reload}>
                  読み直す
                </button>
              </div>
            ) : null}
            {!communityLoading && !communityError && communityPosts.length === 0 ? (
              <div className="community-state">共有ノートはまだありません。</div>
            ) : null}
            {communityPosts.map((post) =>
              post.visibility === "deleting" ? (
                <article className="community-post-card" tabIndex={-1} id={"post-" + post.id} key={post.id}>
                  <div className="community-post-content">
                    <h3>{post.title}</h3>
                    <p>公開は停止しました。写真の削除はまだ終わっていません。</p>
                    <button type="button" onClick={() => void deletePost(post.id)}>
                      削除を再試行
                    </button>
                  </div>
                </article>
              ) : (
                <article className="community-post-card" tabIndex={-1} id={"post-" + post.id} key={post.id}>
                  {post.mediaUrl ? (
                    <Image
                      className="community-post-image"
                      src={post.mediaUrl}
                      alt=""
                      width={600}
                      height={600}
                      unoptimized
                    />
                  ) : null}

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
                      <span>{post.authorName}</span>
                      <div>
                        <button
                          className={`like-button ${post.likedByViewer ? "is-liked" : ""}`}
                          type="button"
                          onClick={() => void togglePostLike(post.id)}
                          aria-pressed={post.likedByViewer}
                          aria-label={post.title + "にいいね"}
                        >
                          <Icon name="heart" size={16} solid={post.likedByViewer} />
                          {post.likeCount}
                        </button>
                        <a href={post.shareUrl}>ノートを開く</a>
                        {post.isOwner && (
                          <button className="plain" onClick={() => void copyLink(post.shareUrl)}>
                            リンクをコピー
                          </button>
                        )}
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
    </>
  );
}
