// 新项目模板：构建、MF、本地开发与发布期配置全部由 preset 工厂生成。
// 脚手架生成时把 mfeReplaceMe 替换成新项目的容器名；DEV_HOSTS 按团队本地域名修改。
// 如需改 CSS 兼容目标，在 require 工厂前设置 process.env.MF_CSS_TARGETS，
// 静态 CSS 链、scss 链与 minimizer 会一起跟随。
const { createSubAppRspackConfig } = require('@d-matrix/mf-preset');

const DEV_HOSTS = {
  dev: 'local.dev.example.com',
  qa: 'local.qa.example.com',
  uat: 'local.uat.example.com',
  prod: 'local.example.com',
};
const mfName = 'mfeReplaceMe';
const uniqueName = 'mfeReplaceMe';

module.exports = createSubAppRspackConfig({
  devHosts: DEV_HOSTS,
  uniqueName,
  mfName,
});
