# chat-demo

English | [简体中文](README.zh-CN.md)

A static chat demo powered by the DeepSeek API. No application backend is required: the browser connects directly to the configured API service.

Once GitHub Pages is enabled, you can [try the app online](https://fantasyzeroxyz.github.io/chat-demo/) or download the archive from [Releases](https://github.com/FantasyzeroXYZ/chat-demo/releases), extract it, and double-click `index.html` to use it locally without installation or a build. Enter your API key in Settings before your first chat.

## Getting started

Install Node.js 22.12+ and pnpm, then run:

```sh
git clone https://github.com/FantasyzeroXYZ/chat-demo.git
cd chat-demo
pnpm install
pnpm dev
```

Open http://localhost:8090.

To build the static site:

```sh
pnpm build
```

The output is written to `dist/`. Deploy it to a static web server or open `dist/index.html` directly. Opening the file directly requires browser support for storage on `file://` pages and an API service that permits their cross-origin requests.

## Features

- Multiple conversations with automatic titles, renaming, and deletion; edit prompts, regenerate replies, and switch between message branches.
- Streaming replies, deep thinking, smart search, link reading, and source citations; stop generation or continue eligible replies.
- Upload, paste, or drag and drop attachments; use voice input and read replies aloud. A live audio spectrum appears in the first row of the input area while recording on mobile.
- Markdown, syntax highlighting, KaTeX math, Mermaid diagrams, and renderable code blocks for p5, D3, ECharts, three.js, JSCAD, math.js, paper.js, ABC notation, JSXGraph, and SVG (generated SVGs preview inline and can be downloaded).
- One-click Anki card creation (AnkiConnect) with field extraction rules, AI card conversion and organization, an editable card preview, and audio/image/video fields.
- Optional LAN MultiTTS read-aloud with streaming sentences and auto-read, context usage display with manual compaction, per-session reply styles, prompt management, a virtual keyboard, and gamepad navigation.
- Simplified Chinese and English, light and dark themes, mobile layouts, location settings, and chat history import and export.

Anki card creation and MultiTTS read-aloud connect **directly to local services** from the static page (`http://127.0.0.1:8765` / `:8774`, configurable in Settings); no dev-server proxy is needed, so they also work after static deployment.

AnkiConnect usually needs no manual configuration: on the first connection Anki shows a **"A website wants to access to Anki"** dialog—clicking **Yes** automatically adds this site to its allowed origins, and it won't ask again. If you clicked No (especially while choosing to ignore further requests), add this site to AnkiConnect's `webCorsOriginList` in the add-on config; on Android, set it as the CORS Host in [AnkiConnectAndroid](https://github.com/KamWithK/AnkiConnectAndroid).

MultiTTS read-aloud uses a media element to connect directly to `/forward`, so it needs **no server-side CORS setup**. Its `/voices` endpoint still requires `fetch` to read JSON; if the server sends no CORS headers, the voice list will be empty—just **type a voice ID manually** in Settings (e.g. `microsoft_zh-CN-XiaoxiaoNeural`). Likewise, "audio into card" needs the raw audio bytes and will fail (and be skipped) on a static page—card creation itself still works; configure CORS headers on MultiTTS if you need audio in cards. On a phone, `127.0.0.1` means the phone itself—use the computer's LAN IP if the service runs on the computer.

## Data and storage

Your API key and settings are stored in the browser's localStorage. Conversations and original attachments are stored in IndexedDB. Local data is isolated by browser profile and site origin. Sending messages, uploading attachments, and using speech features sends the relevant content to the configured API service.

History import and export in Settings use ZIP archives. After confirmation and successful validation, importing replaces all local conversations and attachments. Exports include conversations and locally available original images, but exclude API keys, settings, and original non-image attachments. See the [history import/export documentation (Chinese)](src/services/chat/history/README.md) for the archive format and preservation details.

Settings → Data → Delete all chats clears all local conversations, original attachments, and unsent drafts after confirmation. It stops ongoing replies and returns to a new chat. Your API key and settings are preserved; files already uploaded to the API service are not deleted.

## Development

| Command       | Description                  |
| ------------- | ---------------------------- |
| `pnpm dev`    | Start the development server |
| `pnpm build`  | Build into `dist/`           |
| `pnpm type`   | Run TypeScript type checks   |
| `pnpm lint`   | Lint with oxlint             |
| `pnpm format` | Format with oxfmt            |

[rspack.config.ts](rspack.config.ts) uses `https://api.deepseek.com` by default. Use `createConfig({ apiOrigin, devServer })` to customize the API origin and development server proxy.

Chat uses `deepseek-flash` by default through Anthropic-compatible Messages / Files APIs. Speech features use ASR / TTS endpoints. Requests include extensions for search, link reading, titles, and `latest_reminder`, so the configured service must support the corresponding capabilities. Supported attachment formats are determined by server-side validation.

```text
src/
  app/                 Application layout, themes, and global styles
  components/          Chat, settings, Markdown, and other UI components
  i18n/                English and Chinese translations
  services/
    api/               API requests, SSE, and protocol types
    chat/              Conversations, message branches, storage, and history import/export
    markdown/          Markdown parsing, syntax highlighting, and diagrams
    speech/            Audio recording and read-aloud playback
  utils/               Shared utilities
```

## Branches and deployment

| Branch   | Purpose                                                             |
| -------- | ------------------------------------------------------------------- |
| `main`   | Stable baseline; no direct day-to-day commits                       |
| `dev`    | Primary development branch for daily work                           |
| `deploy` | Deployment branch; pushes trigger GitHub Actions to publish to Pages |

[pages.yml](.github/workflows/pages.yml) listens for pushes to `deploy` and manual runs. Before publishing, merge `dev` into `deploy`; merge into `main` only for an explicit release.

Before enabling deployment for the first time, complete two settings on GitHub:

1. **Settings → Pages → Build and deployment**: set Source to **GitHub Actions**. If you deploy from a branch whose root has no `index.html`, GitHub renders `README.md` instead.
2. **Settings → Environments → `github-pages` → Deployment branches and tags**: allow the `deploy` branch (or choose All branches). Otherwise the deploy job is rejected by environment protection rules.

## License

[MIT](LICENSE). The build copies the license to `dist/LICENSE`; include it when distributing the app. Third-party dependencies are subject to their own licenses.
