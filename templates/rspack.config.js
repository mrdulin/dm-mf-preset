// 新项目模板：构建、MF、本地开发与发布期配置全部由 preset 工厂生成。
// 脚手架生成时把 mfeReplaceMe 替换成新项目的容器名；本地域名从应用根 .env 的 LOCAL_DEV_HOSTS 读取。
const { createSubAppRspackConfig } = require('@d-matrix/mf-preset');

const mfName = 'mfeReplaceMe';
const uniqueName = 'mfeReplaceMe';

module.exports = createSubAppRspackConfig({
  uniqueName,
  mfName,
  buildMode: process.env.MF_BUILD_MODE,
});
