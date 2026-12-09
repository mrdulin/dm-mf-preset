// 通用配置骨架：只包含与业务无关的静态构建配置，供子应用通过 `@rspack/cli` 的 `extends` 按包名继承。
//
// 边界（见 docs/adr/0002-common-rspack-config-boundary.md、0004-extends-based-common-config.md）：
// - 参数化规则不进来：swc/scss 规则、postcss 配置路径、entry、output 路径与唯一名、publicPath、
//   Html 插件参数、devServer 主机/端口/证书。`extends` 的数组只拼接不去重，同一条规则出现两次
//   会让同一个文件被两条同类规则命中。
// - 宿主定制不进来：多入口、SharedWorker、产物拷贝、本地 proxy。
// - 诊断/增强插件不进来：ReactRefresh、RetryChunkLoad、Rsdoctor、TsChecker、code-inspector。
//   其中 ReactRefreshPlugin 与 swc 的 react.refresh/runtime 成对生效，单独下沉只会得到无效配置。
//
// mode/devtool 跟随 CLI 的 NODE_ENV 约定（`rspack build` 会把 NODE_ENV 默认设为 production），
// 与宿主一致；应用仍可用简单值覆盖（例如 devtool: false / cache: false）。
const rspack = require('@rspack/core');

const { DefinePlugin, CssExtractRspackPlugin, ProgressPlugin } = rspack;

const isProduction = process.env.NODE_ENV === 'production';

module.exports = {
  mode: isProduction ? 'production' : 'development',
  target: ['web', 'es5'],
  // dev 环境取宿主的 eval-source-map；生产环境默认不出 sourcemap，需要时由应用覆盖 devtool。
  devtool: isProduction ? false : 'eval-source-map',
  cache: true,
  experiments: {
    cache: true,
  },
  stats: {
    assets: false,
    children: false,
    modules: false,
    errorDetails: true,
  },
  ignoreWarnings: [() => true],
  resolve: {
    extensions: ['.js', '.ts', '.tsx', '.scss'],
    // React 16 不提供 jsx-runtime 的包入口解析，宿主与两个子应用都靠这条别名指向同文件。
    alias: {
      'react/jsx-runtime': 'react/jsx-runtime.js',
    },
  },
  plugins: [
    // 只定义 NODE_ENV；API_ENV/CONFIG_ENV 等应用身份相关的常量由应用自己的 DefinePlugin 补充。
    // 数组按序拼接，但 rspack 对同一个键以先注册的定义为准：应用不要再重复定义 NODE_ENV，
    // 否则自己的值会被这里静默忽略。
    new DefinePlugin({
      'process.env.NODE_ENV': JSON.stringify(isProduction ? 'production' : 'development'),
    }),
    // 不带 options：宿主用 contenthash 命名属于宿主定制，子应用不消费基础配置里的命名策略，
    // 这里沿用插件默认命名，避免把宿主的产物命名强加给子应用。
    new CssExtractRspackPlugin(),
    new ProgressPlugin(),
  ],
};
