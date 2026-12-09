// 通用配置骨架：只包含与业务无关的静态构建配置，供子应用通过 `@rspack/cli` 的 `extends` 按包名继承。
//
// 边界（见 docs/adr/0002-common-rspack-config-boundary.md、0004-extends-based-common-config.md）：
// - 参数化规则不进来：swc/scss 规则、postcss 配置路径、entry、output 路径与唯一名、publicPath、
//   Html 插件参数、devServer 主机/端口/证书。`extends` 的数组只拼接不去重，同一条规则出现两次
//   会让同一个文件被两条同类规则命中。
// - 宿主定制不进来：多入口、SharedWorker、产物拷贝、本地 proxy，以及依赖宿主入口名/容器名的
//   chunk 过滤判据。
// - 诊断/增强插件不进来：ReactRefresh、RetryChunkLoad、Rsdoctor、TsChecker、code-inspector。
//   其中 ReactRefreshPlugin 与 swc 的 react.refresh/runtime 成对生效，单独下沉只会得到无效配置。
//
// mode/devtool 跟随 CLI 的 NODE_ENV 约定（`rspack build` 会把 NODE_ENV 默认设为 production），
// 与宿主一致；应用仍可用简单值覆盖（例如 devtool: false / cache: false）。
const rspack = require('@rspack/core');

const {
  DefinePlugin,
  CssExtractRspackPlugin,
  ProgressPlugin,
  SwcJsMinimizerRspackPlugin,
  LightningCssMinimizerRspackPlugin,
} = rspack;

const isProduction = process.env.NODE_ENV === 'production';
// CSS 兼容目标取子应用基线 chrome 48，而不是宿主的 chrome 49：宿主的写法会改变现有子应用的
// CSS 产出（见 ADR 0002），骨架只保留两边都验证过的下限。
// 该取值写在 minimizer 数组里，extends 只拼接数组，应用改不了它；方向是比应用自己的 CSS 链目标
// 更保守（多降级而不是少降级），所以不需要提供覆盖入口。
const CSS_TARGETS = 'chrome >= 48';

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
  // optimization 基线沿用宿主生产构建的取值，但去掉只有在宿主才成立的部分：
  // - 关闭方式只有简单值（`minimize: false` / `splitChunks: false`）。extends 的数组只拼接不去重，
  //   传空数组既删不掉基础 minimizer，也删不掉 cacheGroups。
  // - minimizer 显式写全，避免 rspack 的内置默认组合随版本变化；宿主对 pdf-dist 的 exclude
  //   是宿主遗留依赖的 workaround，不属于通用骨架。
  optimization: {
    minimizer: [
      new SwcJsMinimizerRspackPlugin(),
      // errorRecovery 与宿主一致：CSS 压缩失败时中断构建，而不是产出被截断的样式。
      new LightningCssMinimizerRspackPlugin({
        minimizerOptions: { targets: CSS_TARGETS, errorRecovery: false },
      }),
    ],
    splitChunks: {
      // 宿主的 chunks 函数用于把 SharedWorker 入口排除在拆分之外，属于宿主身份判断，不进骨架；
      // 子应用没有该入口，'all' 与宿主的「除 SharedWorker 外全部参与」等价。
      chunks: 'all',
      // cacheGroups 不再各自写 chunks，复用上面的 'all'，避免把宿主容器名写进判据。
      cacheGroups: {
        // 两个分组的 test 都命中 node_modules 的 CSS，靠 priority 分胜负：vendors 用默认 0，
        // styles 显式 -10。vendors 没开 enforce，仍受 minSize 约束，所以体积不够时 node_modules 的
        // CSS 会落到 styles（styles 的 enforce 让小于默认 minSize 的样式文件也能拆出来）。
        vendors: {
          name: 'vendors',
          test: /[\\/]node_modules[\\/].*\.css$/,
        },
        styles: {
          name: 'styles',
          test: /\.(css|scss)$/,
          enforce: true,
          priority: -10,
        },
      },
    },
  },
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
