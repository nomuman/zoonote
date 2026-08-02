# ZooNote

動物園で見つけた瞬間を記録し、リンクで共有できる来園ノートです。

## Development

前提条件は Node.js 22.13 以上です。

```bash
npm install
npm run dev
```

検証コマンド:

```bash
npm run lint
npx tsc --noEmit
npm test
npm audit --audit-level=high
```

## Features

- ブラウザ内に保存する個人用の来園ノート
- ChatGPTサインインと紐付いた共有投稿
- 全体公開またはURLを知っている人だけが見られる限定公開
- JPEG、PNG、WebP画像の投稿
- いいね、通報、管理者による通報レビュー
- 通報された投稿の非公開化
- Cloudflare D1によるデータ保存とR2による画像保存

## Runtime configuration

管理画面を有効にするには、Sitesの実行時環境変数に
`MODERATOR_USER_IDS` を設定します。値は許可するChatGPTユーザーIDをカンマ区切りで指定します。
この値やCloudflareの資格情報をソースコードや`.openai/hosting.json`に保存しないでください。

## Security model

書き込み操作と管理操作は、Sitesが付与するサーバー側のChatGPT認証ヘッダーを利用します。
クライアントから送信されたユーザーIDや管理者IDは信頼しません。
画像は投稿が公開または限定公開の間だけ配信し、非公開化・削除後は配信対象から外れます。

脆弱性を公開Issueに資格情報付きで投稿しないでください。GitHubの非公開の脆弱性報告機能が利用できる場合は、そちらを使用してください。

## Project layout

- `app/`: UIとAPI
- `db/`: D1 schema
- `drizzle/`: D1 migrations
- `worker/`: Cloudflare Worker entry point
- `.openai/hosting.json`: Sites project and logical bindings

## License

ライセンスは未設定です。利用条件を明示するまでは、コードの再利用を前提にしないでください。
