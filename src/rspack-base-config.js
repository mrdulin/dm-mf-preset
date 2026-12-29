// 内部静态构建配置：只包含与业务无关的构建骨架，供子应用完整配置工厂组装，不再作为 CLI extends 入口。
// 边界见 docs/adr/0006-subapp-full-config-factory.md：swc/scss、entry/output、Html 参数、devServer
// 主机与证书由工厂补齐；宿主定制与诊断插件不进 preset。
//
// 配置在工厂被调用时才生成：NODE_ENV 可能由 CLI 在加载配置文件之后才设为 production，
// 模块顶层缓存该值会让 mode、devtool 与 DefinePlugin 停留在 development。
const rspack = require('@rspack/core');

const {
  DefinePlugin,
  CssExtractRspackPlugin,
  ProgressPlugin,
  SwcJsMinimizerRspackPlugin,
  LightningCssMinimizerRspackPlugin,
} = rspack;

const { CORS_HEADERS } = require('./dev-server-headers');

// 构建 loader 由 preset 自身依赖提供（见 ADR 0005）：这里直接用 require.resolve 的结果，
// 应用侧不需要安装 css-loader / postcss-loader / sass-loader，也不会被应用自己装的版本顶掉。
const cssLoaderPath = require.resolve('css-loader');
const postcssLoaderPath = require.resolve('postcss-loader');
const sassLoaderPath = require.resolve('sass-loader');

// CSS 兼容目标取子应用基线 chrome 48，而不是宿主的 chrome 49：宿主的写法会改变现有子应用的
// CSS 产出（见 ADR 0002）。静态链、scss 链与压缩器共用这一个常量，不再提供环境变量覆盖入口。
const CSS_TARGETS = 'chrome >= 48';

module.exports = function createBaseRspackConfig() {
  const isProduction = process.env.NODE_ENV === 'production';
  const cssTargets = CSS_TARGETS;

  return {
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
    // minimizer 显式写全，避免 rspack 的内置默认组合随版本变化；宿主对 pdf-dist 的 exclude
    // 是宿主遗留依赖的 workaround，不属于通用骨架。
    optimization: {
      minimizer: [
        new SwcJsMinimizerRspackPlugin(),
        // errorRecovery 与宿主一致：CSS 压缩失败时中断构建，而不是产出被截断的样式。
        // targets 与静态 CSS 链共用 cssTargets，否则链上放行的语法会在压缩阶段又被降级。
        new LightningCssMinimizerRspackPlugin({
          minimizerOptions: { targets: cssTargets, errorRecovery: false },
        }),
      ],
      splitChunks: {
        // 宿主的多入口与 SharedWorker 入口过滤属于宿主身份，子应用统一用 all。
        chunks: 'all',
        // cacheGroups 不各自声明 chunks，复用顶层取值。
        cacheGroups: {
          // 两个分组的 test 都命中 node_modules 的 CSS，靠 priority 分胜负：vendors 用默认 0，
          // styles 显式 -10。vendors 没开 enforce，仍受默认 minSize 约束；CLI 1.7.x 会为
          // css/mini-extract 伪模块计体积，超阈值的 node_modules CSS 单独产出 vendors.css，
          // 其余 css/scss 由 styles 的 enforce 拆走。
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
    // loader 名走 resolveLoader.alias：pnpm 虚拟存储下 preset 的依赖不与应用共享 node_modules，
    // 绝对路径解析才能让工厂生成的 scss 规则也用到 preset 自持的 loader 版本。
    resolveLoader: {
      alias: {
        'css-loader': cssLoaderPath,
        'postcss-loader': postcssLoaderPath,
        'sass-loader': sassLoaderPath,
      },
    },
    module: {
      rules: [
        // 静态 CSS 链只负责 .css；工厂生成唯一的 scss 规则，避免同一文件被两条规则命中。
        // loader 顺序与宿主一致：postcss → lightningcss → css-loader → CssExtract。
        {
          test: /\.css$/,
          use: [
            CssExtractRspackPlugin.loader,
            cssLoaderPath,
            {
              loader: 'builtin:lightningcss-loader',
              options: {
                targets: cssTargets,
              },
            },
            // 不传 config 路径：由 postcss-loader 从应用根自动发现 Tailwind 等配置。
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
    // 工厂在静态项上补齐端口、allowedHosts、主机与证书；默认值必须是所有子应用都能接受的值。
    devServer: {
      // 与 MF 工厂共用同一份头，避免两处取值漂移后合并结果取决于谁覆盖谁
      headers: CORS_HEADERS,
      client: {
        // 与宿主一致关掉错误/警告浮层，避免本地调试被遮挡；runtimeErrors 由工厂单独关闭。
        overlay: { errors: false, warnings: false },
      },
      historyApiFallback: true,
    },
    plugins: [
      // 只定义 NODE_ENV；API_ENV/CONFIG_ENV 由工厂的 DefinePlugin 补充。
      // rspack 对同一个键以先注册的定义为准，应用不要再重复定义 NODE_ENV。
      new DefinePlugin({
        'process.env.NODE_ENV': JSON.stringify(isProduction ? 'production' : 'development'),
      }),
      // CSS 与 JS 一样按内容哈希命名：CDN 对静态资源长期缓存，无哈希的 styles.css 会与新版 JS 错配。
      new CssExtractRspackPlugin({
        filename: '[name].[contenthash:8].css',
        chunkFilename: '[name].[contenthash:8].css',
      }),
      new ProgressPlugin(),
    ],
  };
};

module.exports.CSS_TARGETS = CSS_TARGETS;
