// 子应用反向加载宿主 exposes 的线协议常量与部署槽解析规则。
// 该模块会被打包进浏览器 MF runtime，只能依赖纯 JS，不能引入 Node 内置模块。
const HOST_REMOTE_NAME = 'dmWebFederation';
const HOST_REMOTE_MANIFEST = 'mf-manifest.json';
const DEFAULT_HOST_DEPLOY_SLOT = 'quote-web';
const DEPLOY_SLOT_GLOBAL = 'SUBPATH';
// 宿主生产模板里的占位符；postbuild 未替换时视为没有可用部署槽。
const UNRESOLVED_SUBPATH = 'SUBPATH_OVERRIDE';
// 槽名会拼进 URL 路径：只放行路径段安全字符，避免斜杠、点号与空格把请求带到其他地址。
const DEPLOY_SLOT_PATTERN = /^[A-Za-z0-9_-]+$/;

function resolveDeploySlotHostManifestPath(deploySlot) {
  if (typeof deploySlot !== 'string' || !deploySlot) return undefined;
  if (deploySlot === UNRESOLVED_SUBPATH) return undefined;
  if (!DEPLOY_SLOT_PATTERN.test(deploySlot)) return undefined;
  return `/${deploySlot}/${HOST_REMOTE_MANIFEST}`;
}

module.exports = {
  DEFAULT_HOST_DEPLOY_SLOT,
  DEPLOY_SLOT_GLOBAL,
  HOST_REMOTE_MANIFEST,
  HOST_REMOTE_NAME,
  resolveDeploySlotHostManifestPath,
};
