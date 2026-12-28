// MF runtime plugin：在注册 remote 前按宿主页面提供的部署槽解析宿主 manifest 地址。
// 无有效槽信息时保持构建期入口，覆盖本地 dev 与独立运行场景。
const {
  DEPLOY_SLOT_GLOBAL,
  HOST_REMOTE_NAME,
  resolveDeploySlotHostManifestPath,
} = require('./host-remote');

function createHostRemoteDeploySlotPlugin() {
  return {
    name: 'dm-mf-preset-host-remote-deploy-slot',
    beforeRegisterRemote(args) {
      const remote = args && args.remote;
      if (!remote || remote.name !== HOST_REMOTE_NAME) return;
      const deploySlot = typeof window === 'undefined' ? undefined : window[DEPLOY_SLOT_GLOBAL];
      const manifestPath = resolveDeploySlotHostManifestPath(deploySlot);
      if (!manifestPath) return;
      remote.entry = manifestPath;
    },
  };
}

module.exports = createHostRemoteDeploySlotPlugin;
