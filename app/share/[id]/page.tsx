import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Icon } from "../../icons";
import { notFound } from "next/navigation";
import { getChatGPTUser } from "../../chatgpt-auth";
import { getPost } from "../../../lib/social";

export const dynamic = "force-dynamic";

type SharePageProps = {
  params: Promise<{ id: string }>;
};

async function loadPost(id: string) {
  try {
    const user = await getChatGPTUser();
    return await getPost(id, user?.userId ?? null);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: SharePageProps): Promise<Metadata> {
  const { id } = await params;
  const post = await loadPost(id);
  if (!post || post.visibility !== "public") {
    return { title: "共有ノート | ZOONOTE", robots: { index: false, follow: false } };
  }

  return {
    title: `${post.title} | ZOONOTE`,
    description: post.body,
    openGraph: {
      title: post.title,
      description: post.body,
      type: "article",
    },
  };
}

export default async function SharePage({ params }: SharePageProps) {
  const { id } = await params;
  const post = await loadPost(id);
  if (!post) notFound();

  return (
    <main className="share-page">
      <div className="share-page-inner">
        <Link className="share-page-brand" href="/">
          <span className="brand-mark" aria-hidden="true">
            <Icon name="paw" size={25} solid />
          </span>
          <span>
            <strong>ZOONOTE</strong>
            <small>どうぶつ園ノート</small>
          </span>
        </Link>
        <article className="shared-note-card">
          <p className="shared-note-kicker">
            {post.visibility === "unlisted" ? "リンク限定の来園ノート" : "来園ノート"}
          </p>
          <div className="shared-note-meta">
            <span>{post.zooName}</span>
            <span>{post.visitedAt}</span>
          </div>
          <h1>{post.title}</h1>
          <p className="shared-note-author">{post.authorName}</p>
          {post.mediaUrl ? (
            <Image
              className="shared-note-image"
              src={post.mediaUrl}
              alt=""
              width={1200}
              height={900}
              unoptimized
            />
          ) : null}
          <p className="shared-note-body">{post.body}</p>
          <div className="shared-note-footer">
            <span>
              <Icon name="heart" size={16} /> {post.likeCount}
            </span>
            <Link href="/">自分の来園ノートをつくる</Link>
          </div>
        </article>
      </div>
    </main>
  );
}
