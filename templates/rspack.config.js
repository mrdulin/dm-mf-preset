// 新项目模板：通用构建骨架通过 `@rspack/cli` 的 `extends` 按包名继承，应用侧只声明自己独有的部分。
// 脚手架生成时会把 mfeReplaceMe 替换成新项目的 MF 容器名（同时用于 output.uniqueName）。
//
// 参数化差异必须留在应用侧：基础配置里再有一份同类规则会让同一个文件被两条规则处理。因此 swc
// 规则（chrome target / React runtime / include）、带 CSS Module 前缀的 scss 规则、入口与输出、
// 本地域名与证书都在这里维护。数组的哨兵写法见 README 的合并语义说明。
const path = require('node:path');
const rspack = require('@rspack/core');
const { createMFRspackConfig } = require('@d-matrix/mf-preset');

const name = 'mfeReplaceMe';
// CSS 兼容目标写在基础配置的 rules / minimizer 数组里，配置层改不动；只能在本文件被加载前
// 改写环境变量（CLI 先执行本文件、再加载被继承的基础配置）。基础配置的 .css 链与本文件的
// scss 规则共用同一个值，避免链上放行的语法在压缩阶段又被降级。
const cssTargets = process.env.MF_CSS_TARGETS || 'chrome >= 48';

const mf = createMFRspackConfig({
  name,
  exposes: { './export-app': './src/export-app.tsx' },
  remotes: {},
  port: 3002,
});

/** @type {import('@rspack/core').Configuration} */
module.exports = {
  extends: '@d-matrix/mf-preset/rspack.base',
  context: __dirname,
  // Rspack 1.7.4 起根级 asyncStartup 才会把入口改成异步启动，只开 MF 插件内的同名开关不够
  experiments: { asyncStartup: true },
  entry: './src/index.tsx',
  output: {
    path: path.resolve(__dirname, 'main', 'dist'),
    filename: '[name].[contenthash:8].js',
    chunkFilename: '[name].[contenthash:8].js',
    // remoteEntry 由宿主按其部署地址加载，产物内部资源路径交给 rspack 自行推断
    publicPath: 'auto',
    uniqueName: name,
    clean: true,
  },
  module: {
    rules: [
      // 保留基础 .css 链与 asset 规则
      '...',
      {
        test: /\.(j|t)sx?$/,
        loader: 'builtin:swc-loader',
        options: {
          env: { targets: 'chrome >= 48' },
          jsc: {
            parser: { syntax: 'typescript', tsx: true },
            // React 16 不提供 automatic runtime，沿用 classic；基础配置的 jsx-runtime 别名与之配套
            transform: { react: { runtime: 'classic' } },
          },
        },
        include: path.resolve(__dirname, 'src'),
      },
      {
        test: /\.scss$/,
        use: [
          rspack.CssExtractRspackPlugin.loader,
          {
            loader: 'css-loader',
            options: {
              // 类名前缀与容器名同源且字面可见，避免与其他应用共享样式作用域时同名类互相污染
              modules: { localIdentName: `${name}-[hash:base64:8]` },
            },
          },
          { loader: 'builtin:lightningcss-loader', options: { targets: cssTargets } },
          // loader 保持裸名：基础配置的 resolveLoader.alias 指向 preset 自持的版本，应用无需安装
          { loader: 'sass-loader', options: { api: 'modern-compiler' } },
        ],
      },
    ],
  },
  // 基础插件在前，MF 插件由现有工厂给出且只注册一次
  plugins: ['...', ...mf.plugins],
  // 端口、allowedHosts 与 CORS 头由工厂给出；本地域名、证书读取与本地 proxy 属于应用身份，
  // 需要时在展开结果上追加：devServer: { ...mf.devServer, host: 'local.example.com' }
  devServer: { ...mf.devServer },
};
