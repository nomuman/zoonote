"use client";

import { useEffect, useState } from "react";

type Report = {
  id: string;
  post_id: string;
  reason: string;
  status: string;
  created_at: string;
  title: string;
  body: string;
  zoo_name: string;
  reporter_name: string;
};

export default function AdminPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [message, setMessage] = useState("読み込んでいます…");

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/reports", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json()) as { reports?: Report[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "通報一覧を読み込めませんでした");
        return data;
      })
      .then((data) => {
        if (!active) return;
        setReports(data.reports ?? []);
        setMessage(data.reports?.length ? "" : "未処理の通報はありません");
      })
      .catch((error) => {
        if (active) setMessage(error instanceof Error ? error.message : "通報一覧を読み込めませんでした");
      });
    return () => {
      active = false;
    };
  }, []);

  const updateReport = async (id: string, status: "resolved" | "dismissed" | "removed") => {
    const response = await fetch(`/api/admin/reports/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(data.error ?? "通報を処理できませんでした");
    setReports((current) => current.filter((report) => report.id !== id));
  };

  return (
    <main className="admin-page">
      <div className="admin-page-inner">
        <p className="eyebrow">MODERATION</p>
        <h1>通報レビュー</h1>
        <p className="admin-description">公開投稿の通報を確認し、対応済みまたは問題なしとして処理します。</p>
        {message ? <p className="admin-state">{message}</p> : null}
        <div className="admin-report-list">
          {reports.map((report) => (
            <article className="admin-report-card" key={report.id}>
              <div className="admin-report-meta"><span>{report.reason}</span><span>{report.zoo_name}</span><span>{report.created_at}</span></div>
              <h2>{report.title}</h2>
              <p>{report.body}</p>
              <small>通報者: {report.reporter_name}</small>
              <div className="admin-report-actions"><button type="button" onClick={() => void updateReport(report.id, "resolved").catch((error) => setMessage(error instanceof Error ? error.message : "処理できませんでした"))}>対応済みにする</button><button type="button" onClick={() => void updateReport(report.id, "dismissed").catch((error) => setMessage(error instanceof Error ? error.message : "処理できませんでした"))}>問題なし</button><button type="button" onClick={() => void updateReport(report.id, "removed").catch((error) => setMessage(error instanceof Error ? error.message : "処理できませんでした"))}>投稿を非公開にする</button></div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
