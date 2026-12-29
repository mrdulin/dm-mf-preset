// 纯函数模块：CLI 证书路径与构建工厂共享，不依赖 @rspack/core / postcss 等构建依赖。
// 禁止在此文件引入任何构建依赖，否则 cli.js 的 doctor / gen:cert / sync:cert 会被拉回重依赖。

// 纯 hostname：禁止协议、端口、路径与空白，只允许字母数字、连字符和点分隔的标签。
const LOCAL_DEV_HOST_PATTERN = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;

function parseLocalDevHosts(value) {
  if (!value) return {};
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`[local-dev-hosts] LOCAL_DEV_HOSTS 不是合法 JSON：${value}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`[local-dev-hosts] LOCAL_DEV_HOSTS 必须是以环境名为 key 的对象：${value}`);
  }
  for (const host of Object.values(parsed)) {
    if (typeof host !== 'string' || !LOCAL_DEV_HOST_PATTERN.test(host)) {
      throw new Error(`[local-dev-hosts] LOCAL_DEV_HOSTS 的值必须是纯 hostname：${value}`);
    }
  }
  return /** @type {Record<string, string>} */ (parsed);
}

function resolveLocalDevHost(configEnv, localDevHosts) {
  const host = localDevHosts[configEnv];
  if (!host) {
    throw new Error(
      `[local-dev-hosts] CONFIG_ENV="${configEnv}" 在 LOCAL_DEV_HOSTS 中没有对应的本地开发域名；可选：${Object.keys(localDevHosts).join(', ') || '（空）'}`,
    );
  }
  return host;
}

module.exports = { parseLocalDevHosts, resolveLocalDevHost };
