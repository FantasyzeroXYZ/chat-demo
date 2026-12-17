# chat-demo

[English](README.md) | 简体中文

基于 DeepSeek API 的静态聊天示例。无需应用后端，浏览器直接请求配置的 API 服务。

仓库开启 GitHub Pages 后可点击 [在线体验](https://fantasyzeroxyz.github.io/chat-demo/) 使用，也可以前往 [Releases](https://github.com/FantasyzeroXYZ/chat-demo/releases) 下载压缩包，解压后双击 `index.html` 在本地使用，无需安装或构建。首次使用时，请在设置中填写 API Key。

## 运行

准备 Node.js 22.12+ 和 pnpm：

```sh
git clone https://github.com/FantasyzeroXYZ/chat-demo.git
cd chat-demo
pnpm install
pnpm dev
```

打开 http://localhost:8090 。

生成静态产物：

```sh
pnpm build
```

产物位于 `dist/`，可部署到静态服务器，也可直接打开 `dist/index.html`。直接打开时，浏览器和 API 服务需允许 `file://` 页面的存储与跨域请求。

## 功能

- 多会话、自动标题、重命名与删除；编辑提问、重新生成和切换消息分支。
- 流式回答、深度思考、智能搜索、链接阅读与来源引用；支持停止和符合条件的继续生成。
- 附件上传、粘贴与拖拽，语音输入和回复朗读；移动端录音时输入框首行显示实时频谱。
- Markdown、代码高亮、KaTeX 公式、Mermaid 图表，以及 p5 / D3 / ECharts / three.js / JSCAD / math.js / paper.js / ABC 乐谱 / JSXGraph / SVG 等可渲染代码块；SVG 生成后可在页面内直接预览并下载。
- 助手回答一键加入 Anki（AnkiConnect），支持字段提取规则、AI 制卡转换与整理、卡片编辑预览、音频/图片/视频入卡。
- 朗读可切换为局域网 MultiTTS（分句流式播放、自动朗读），上下文占用显示与手动压缩，会话级回答风格预设，提示词管理、虚拟输入键盘与手柄导航。
- 简体中文与英文、浅色与深色主题、移动端布局、位置设置、历史导入导出。

Anki 制卡与 MultiTTS 朗读由静态页面**直连本机服务**（`http://127.0.0.1:8765` / `:8774`，地址可在设置中修改），无需开发服务器代理，静态部署后同样可用。

AnkiConnect 通常无需改配置：首次连接时 Anki 会弹出 **"A website wants to access to Anki"** 对话框，点 **Yes** 即自动把本站地址写入白名单，之后不再询问。若当时点了 No（尤其勾选了忽略后续请求），再去 AnkiConnect 插件配置的 `webCorsOriginList` 中手动加入本站地址即可；安卓端在 [AnkiConnectAndroid](https://github.com/KamWithK/AnkiConnectAndroid) 的 CORS Host 中填写本站地址。

MultiTTS 朗读用媒体标签直连 `/forward`，**不需要服务端配置 CORS**。但它的 `/voices` 接口需要 `fetch` 读取 JSON，若服务端没有 CORS 头，发音人列表会加载失败——此时直接在设置里**手动填写发音人 ID**（如 `microsoft_zh-CN-XiaoxiaoNeural`）即可朗读。同理，制卡时"音频入卡"需要读取音频字节，静态页下会失败并自动跳过，不影响制卡本身；如需音频入卡请配置 MultiTTS 服务端返回 CORS 头。手机浏览器中的 `127.0.0.1` 指向手机本机，若服务运行在电脑上请填电脑的局域网 IP。

## 数据

API Key 和设置保存在浏览器 localStorage，会话及附件原件保存在 IndexedDB，本地数据按浏览器用户配置和站点源（origin）隔离。发送对话、上传附件和使用语音功能时，相应内容会提交给配置的 API 服务。

设置中的历史导入导出使用 ZIP 格式。导入会在确认并校验成功后替换全部本地会话和附件；导出包含会话与本地可用的图片原件，不包含 API Key、设置或非图片附件原件。格式与保留范围见[历史导入导出](src/services/chat/history/README.md)。

设置 → 数据管理 → 删除所有对话，会在确认后清空全部本地会话、附件原件和未发送的草稿，停止正在生成的回复并回到新对话。API Key 和其他设置保留，已上传到 API 服务的文件不受影响。

## 开发

| 命令          | 用途                |
| ------------- | ------------------- |
| `pnpm dev`    | 启动开发服务器      |
| `pnpm build`  | 构建到 `dist/`      |
| `pnpm type`   | TypeScript 类型检查 |
| `pnpm lint`   | oxlint 检查         |
| `pnpm format` | oxfmt 格式化        |

[rspack.config.ts](rspack.config.ts) 默认连接 `https://api.deepseek.com`。`createConfig({ apiOrigin, devServer })` 支持自定义 API 地址和开发服务器代理。

聊天默认使用 `deepseek-flash`，通过 Anthropic 兼容的 Messages / Files API 通信；语音使用 ASR / TTS 接口。请求使用搜索、链接阅读、标题和 `latest_reminder` 等扩展，接入服务需支持相应能力。附件实际支持的格式以服务端校验为准。

```text
src/
  app/                 应用布局、主题与全局样式
  components/          聊天、设置、Markdown 等界面组件
  i18n/                中英文文案
  services/
    api/               API 请求、SSE 与协议类型
    chat/              会话、消息分支、本地存储与历史导入导出
    markdown/          Markdown 解析、代码高亮与图表
    speech/            录音与朗读
  utils/               通用工具
```

## 分支与部署

| 分支     | 用途                                                         |
| -------- | ------------------------------------------------------------ |
| `main`   | 稳定版本基线，不直接提交日常改动                             |
| `dev`    | 主要开发分支，日常改动在此提交                               |
| `deploy` | 部署分支；推送该分支会触发 GitHub Actions 构建并发布到 Pages |

[pages.yml](.github/workflows/pages.yml) 监听 `deploy` 分支的推送和手动触发。准备发布时先把 `dev` 的改动合并到 `deploy`；`main` 仅在明确发布版本时合并。

首次启用部署前，需要在 GitHub 网页完成两项设置：

1. **Settings → Pages → Build and deployment**：Source 选择 **GitHub Actions**。若选择从分支部署且根目录没有 `index.html`，GitHub 会把 `README.md` 渲染成页面。
2. **Settings → Environments → `github-pages` → Deployment branches and tags**：允许 `deploy` 分支（或选择 All branches）。否则部署作业会被环境保护规则拒绝。

## 许可证

[MIT](LICENSE)。构建会将许可证复制到 `dist/LICENSE`，分发时请一并保留；第三方依赖遵循各自的许可证。
