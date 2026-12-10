// 子进程脚本：用 @rspack/cli 自身的配置加载与合并逻辑，产出「CLI 最终使用的配置」。
// 必须独立进程运行：smoke 测试主进程给 @module-federation/enhanced 打了桩，
// 在进程内读取配置会拿到假插件，无法代表真实构建。
const fs = require('fs');
const { pathToFileURL } = require('url');

const cliEntry = require.resolve('@rspack/cli');

function isPlainObject(value) {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// 插件实例、正则、函数无法直接 JSON 化：降级成可断言的结构。
// 插件只暴露构造名与构造参数，避免把内部实现细节写进断言。
function replacer(key, value) {
  if (typeof value === 'function') return '[function]';
  if (value instanceof RegExp) return { __regexp: String(value) };
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !isPlainObject(value) &&
    !(value instanceof Date)
  ) {
    const serialized = { __class: (value.constructor && value.constructor.name) || 'unknown' };
    // 插件把构造参数存放在 options 或 _options 上，统一成 options 便于断言；
    // rspack 1.7.x 的内置 DefinePlugin 把构造实参放在 _args，取首个参数保持同一形状，
    // 否则基础配置的 NODE_ENV 定义在断言里读不到。
    const options =
      value.options ||
      value._options ||
      (Array.isArray(value._args) && value._args.length > 0 ? value._args[0] : undefined);
    if (options && typeof options === 'object') serialized.options = options;
    return serialized;
  }
  return value;
}

(async () => {
  const { RspackCLI } = await import(pathToFileURL(cliEntry).href);
  const cli = new RspackCLI();
  // buildCompilerConfig 正是 CLI build 命令取得最终配置的入口，包含 extends 合并与命令行覆盖
  const config = await cli.buildCompilerConfig({ config: process.argv[2] }, 'build');
  // 写文件而不是 stdout：配置加载期的任何日志都不会污染取回的数据
  fs.writeFileSync(process.argv[3], JSON.stringify(config, replacer));
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
