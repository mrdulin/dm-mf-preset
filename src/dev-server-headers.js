// dev server 的 CORS 头：宿主的 MF DevTools 代理与跨端口加载 manifest / remoteEntry 都依赖它们。
// 基础配置（子应用通过 `extends` 继承）与 MF 工厂（`FORCED_DEV_SERVER`）各自要下发同一份头，
// 抽成一处共用，避免两边取值单独漂移后合并结果取决于谁覆盖谁。
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

module.exports = { CORS_HEADERS };
