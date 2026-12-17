import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from '@rspack/cli'
import { rspack, type Configuration } from '@rspack/core'

const dev = process.env.NODE_ENV !== 'production'
const targets = ['chrome >= 105', 'edge >= 105', 'safari >= 16', 'firefox >= 110']
const root = path.dirname(fileURLToPath(import.meta.url))
const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
) as { version: string }

const cssLoader = {
  loader: 'builtin:lightningcss-loader',
  options: { targets },
}

type ConfigOptions = {
  /** 公开 API 的地址，注入为 __API_ORIGIN__ */
  apiOrigin?: string
  /** 开发服务器配置，支持本地接口代理 */
  devServer?: Configuration['devServer']
}

/** 创建构建配置，支持自定义 API 地址和开发服务器选项 */
export const createConfig = ({
  apiOrigin = 'https://api.deepseek.com',
  devServer,
}: ConfigOptions = {}): Configuration => ({
  mode: dev ? 'development' : 'production',
  // anim 为动画运行时 iframe 的独立入口（sandbox 隔离，见 src/anim/runtime.ts）
  entry: { main: './src/main.tsx', anim: './src/anim/runtime.ts' },
  output: {
    path: path.resolve(root, 'dist'),
    // 运行时按当前脚本地址推导资源路径，file:// 下异步 chunk、字体都按相对位置加载
    publicPath: 'auto',
    filename: 'static/js/[name].[contenthash:8].js',
    chunkFilename: 'static/js/async/[name].[contenthash:8].js',
    cssFilename: 'static/css/[name].[contenthash:8].css',
    cssChunkFilename: 'static/css/async/[name].[contenthash:8].css',
    assetModuleFilename: 'static/media/[name].[contenthash:8][ext]',
    clean: true,
  },
  devtool: dev ? 'cheap-module-source-map' : false,
  // 开发模式预编译异步模块，保持首次加载代码高亮和公式时的页面状态
  lazyCompilation: false,
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
    // 将 .js 导入路径解析到同名 .ts、.tsx 或 .js 文件
    extensionAlias: { '.js': ['.ts', '.tsx', '.js'] },
  },
  module: {
    // CSS Modules 使用默认导出：`import styles from './x.module.css'`
    parser: { 'css/module': { namedExports: false } },
    generator: { 'css/module': { localIdentName: '[local]-[hash:6]' } },
    rules: [
      { test: /\.module\.css$/, type: 'css/module', use: [cssLoader] },
      { test: /\.css$/, exclude: /\.module\.css$/, type: 'css', use: [cssLoader] },
      {
        test: /\.(j|t)sx?$/,
        exclude: /[\\/]node_modules[\\/]/,
        loader: 'builtin:swc-loader',
        options: {
          jsc: {
            parser: { syntax: 'typescript', tsx: true },
            transform: { react: { runtime: 'automatic', development: dev } },
            externalHelpers: true,
          },
          env: { targets },
        },
        type: 'javascript/auto',
      },
      { test: /\.(woff2?|ttf)$/, type: 'asset/resource' },
    ],
  },
  plugins: [
    // 经典 defer 脚本支持 file:// 页面的资源加载
    new rspack.HtmlRspackPlugin({
      template: './src/index.html',
      scriptLoading: 'defer',
      chunks: ['main'],
      meta: { 'application-version': version },
    }),
    // 动画运行时页：仅包含 anim 入口，供 sandboxed iframe 加载
    new rspack.HtmlRspackPlugin({
      template: './src/anim/anim.html',
      filename: 'anim.html',
      scriptLoading: 'defer',
      chunks: ['anim'],
    }),
    new rspack.DefinePlugin({
      __API_ORIGIN__: JSON.stringify(apiOrigin),
      __APP_VERSION__: JSON.stringify(version),
    }),
    new rspack.CopyRspackPlugin({
      patterns: [
        { from: path.resolve(root, 'LICENSE'), to: 'LICENSE', toType: 'file' },
        // abcjs 乐谱播放的钢琴音源（逐音符 mp3），soundFontUrl 指向运行时页相对路径
        { from: path.resolve(root, 'src/anim/soundfonts'), to: 'soundfonts' },
        // alphaTab 乐谱字体（Bravura）与合成音源（sonivox.sf3）。
        // 字体 URL 由异步 chunk（publicPath: auto）相对推导，需与 async chunk 同目录各放一份；根目录一份兜底。
        {
          from: path.resolve(root, 'node_modules/@coderline/alphatab/dist/font/Bravura.woff'),
          to: 'font/Bravura.woff',
        },
        {
          from: path.resolve(root, 'node_modules/@coderline/alphatab/dist/font/Bravura.woff2'),
          to: 'font/Bravura.woff2',
        },
        {
          from: path.resolve(root, 'node_modules/@coderline/alphatab/dist/font/Bravura.otf'),
          to: 'font/Bravura.otf',
        },
        {
          from: path.resolve(root, 'node_modules/@coderline/alphatab/dist/font/Bravura.woff'),
          to: 'static/js/async/font/Bravura.woff',
        },
        {
          from: path.resolve(root, 'node_modules/@coderline/alphatab/dist/font/Bravura.woff2'),
          to: 'static/js/async/font/Bravura.woff2',
        },
        {
          from: path.resolve(root, 'node_modules/@coderline/alphatab/dist/font/Bravura.otf'),
          to: 'static/js/async/font/Bravura.otf',
        },
        {
          from: path.resolve(root, 'node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf3'),
          to: 'soundfont/sonivox.sf3',
        },
        // paper.js 官方 UMD 构建：运行时页以 script 注入方式加载（ESM 命名空间只读，无法 setup）
        {
          from: path.resolve(root, 'node_modules/paper/dist/paper-core.min.js'),
          to: 'paper/paper-core.min.js',
        },
      ],
    }),
  ],
  performance: { hints: false },
  devServer: {
    port: 8090,
    // 监听所有网卡，局域网设备可通过 http://<本机IP>:8090 访问
    host: '0.0.0.0',
    allowedHosts: 'all',
    ...devServer,
  },
})

// eslint-disable-next-line import/no-default-export
export default defineConfig(createConfig())
