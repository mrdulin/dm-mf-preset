// 通用配置骨架：只包含与业务无关的静态构建配置，供子应用通过 `@rspack/cli` 的 `extends` 按包名继承。
//
// 边界（见 docs/adr/0002-common-rspack-config-boundary.md、0004-extends-based-common-config.md）：
// - 参数化规则不进来：swc/scss 规则、postcss 配置路径、entry、output 路径与唯一名、publicPath、
//   Html 插件参数、devServer 主机/端口/证书。基础配置再写一条同类规则会让同一个文件被两条规则命中
//   （extends 的数组合并语义见 docs/adr/0004-extends-based-common-config.md）。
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

const { CORS_HEADERS } = require('./dev-server-headers');

const isProduction = process.env.NODE_ENV === 'production';
// CSS 兼容目标取子应用基线 chrome 48，而不是宿主的 chrome 49：宿主的写法会改变现有子应用的
// CSS 产出（见 ADR 0002），骨架只保留两边都验证过的下限。
// 静态链与 minimizer 共用一个值，避免链上放行、压缩时又降级回更旧目标。
// 该值写在 rules / minimizer 数组里，合并改不动其中的 targets，所以只能在加载基础配置前改写
// process.env.MF_CSS_TARGETS 覆盖：CLI 先执行应用自己的配置、再加载被继承的基础配置。
const CSS_TARGETS = process.env.MF_CSS_TARGETS || 'chrome >= 48';

// 构建 loader 由 preset 自身依赖提供（见 ADR 0005）：这里直接用 require.resolve 的结果，
// 应用侧不需要安装 css-loader / postcss-loader / sass-loader，也不会被应用自己装的版本顶掉。
const cssLoaderPath = require.resolve('css-loader');
const postcssLoaderPath = require.resolve('postcss-loader');
const sassLoaderPath = require.resolve('sass-loader');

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
  // - 关闭方式用简单值（`minimize: false` / `splitChunks: false`）：cacheGroups 是对象，深合并删不掉，
  //   只能靠 splitChunks 关闭；数组项能否删掉随 CLI 版本变化，不作为关闭手段（见 ADR 0004）。
  // - minimizer 显式写全，避免 rspack 的内置默认组合随版本变化；宿主对 pdf-dist 的 exclude
  //   是宿主遗留依赖的 workaround，不属于通用骨架。
  optimization: {
    minimizer: [
      new SwcJsMinimizerRspackPlugin(),
      // errorRecovery 与宿主一致：CSS 压缩失败时中断构建，而不是产出被截断的样式。
      // targets 与静态 CSS 链共用 CSS_TARGETS：应用覆盖 MF_CSS_TARGETS 时两边一起跟随，
      // 否则链上放行的语法会在压缩阶段又被降级回更旧的目标。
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
        // styles 显式 -10。vendors 没开 enforce，仍受默认 minSize 约束；CLI 1.7.x 会为
        // css/mini-extract 伪模块计体积，超阈值的 node_modules CSS 单独产出 vendors.css，
        // 其余 css/scss 由 styles 的 enforce 拆走（分组本身仍按宿主保留）。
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
  // 应用侧的 scss 规则留在应用里，但它的 loader 名（'sass-loader'、'css-loader'）也要能从 preset 解析，
  // 应用才不用再安装这些构建包。用 alias 而不是给 resolveLoader.modules 加目录：npm 提升与 pnpm
  // 虚拟存储下「preset 的依赖」并不总在同一个 node_modules 里，按目录查找会在 pnpm 布局下失效。
  // alias 命中后应用自装的同名 loader 会被忽略，loader 版本随 preset 下发。
  resolveLoader: {
    alias: {
      'css-loader': cssLoaderPath,
      'postcss-loader': postcssLoaderPath,
      'sass-loader': sassLoaderPath,
    },
  },
  module: {
    rules: [
      // 静态 CSS 链：只负责 .css。scss 规则带 CSS Module 前缀，属于参数化差异，由应用自己提供；
      // 这里再写一条 .scss 规则会让同一个文件被两条同类规则命中。
      // loader 顺序与宿主一致：postcss → lightningcss → css-loader → CssExtract。
      {
        test: /\.css$/,
        use: [
          CssExtractRspackPlugin.loader,
          cssLoaderPath,
          {
            loader: 'builtin:lightningcss-loader',
            options: {
              targets: CSS_TARGETS,
            },
          },
          // 不传 config 路径：postcss 配置属于参数化差异，交给 postcss-load-config 从资源所在
          // 目录向上发现应用自己的 postcss.config.js；找不到配置时按空插件处理，不中断构建。
          postcssLoaderPath,
        ],
      },
      {
        test: /\.(png|jpg|gif|svg)$/i,
        type: 'asset',
        parser: {
          dataUrlCondition: {
            maxSize: 8 * 1024,
          },
        },
        generator: {
          filename: 'images/[name].[hash:8][ext]',
        },
      },
      {
        test: /\.(woff|woff2|eot|ttf|otf)$/,
        type: 'asset/resource',
        generator: {
          filename: 'fonts/[hash][ext][query]',
        },
      },
      {
        test: /\.wasm$/,
        type: 'asset/resource',
        generator: {
          filename: 'wasm/[name].[hash:8][ext]',
        },
      },
    ],
  },
  resolve: {
    extensions: ['.js', '.ts', '.tsx', '.scss'],
    // React 16 不提供 jsx-runtime 的包入口解析，宿主与两个子应用都靠这条别名指向同文件。
    alias: {
      'react/jsx-runtime': 'react/jsx-runtime.js',
    },
  },
  // devServer 通用项：跨源加载 remoteEntry 所需的 CORS 头、关闭编译错误浮层、前端路由刷新回落。
  // extends 对对象做深合并，应用侧同名字段覆盖这里的值、未覆盖的字段继续生效，所以应用可以只改
  // overlay 的一个字段或追加自己的 proxy 数组，而不会丢掉 CORS 头。
  // 主机、端口、证书读取（server）与本地 proxy 属于应用身份，基础配置一律不提供：端口与
  // allowedHosts 由 MF 工厂给出，证书要在 dev serve 时读本地文件、build 在 CI 上不能读。
  // 注意对象合并只能覆盖、不能删除：应用也无法把这里的某个键置空，默认值必须是所有应用都能接受的值。
  devServer: {
    // 与 MF 工厂共用同一份头，避免两处取值漂移后合并结果取决于谁覆盖谁
    headers: CORS_HEADERS,
    client: {
      // 与宿主一致关掉错误/警告浮层，避免本地调试被遮挡。宿主另外把 runtimeErrors 也关掉
      // （antd 的 ResizeObserver 循环告警），那是宿主对自身依赖的 workaround，不下沉成默认值。
      overlay: { errors: false, warnings: false },
    },
    historyApiFallback: true,
  },
  plugins: [
    // 只定义 NODE_ENV；API_ENV/CONFIG_ENV 等应用身份相关的常量由应用自己的 DefinePlugin 补充。
    // rspack 对同一个键以先注册的定义为准，应用不要再重复定义 NODE_ENV，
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
