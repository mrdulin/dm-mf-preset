const { createMFRspackConfig, DEFAULT_SHARED, DEFAULT_SHARED_VERSIONS, FORCED_DEV_SERVER } = require('./create-mf-rspack-config');
const {
  createSubAppRspackConfig,
  parseLocalDevHosts,
  resolveLocalDevHost,
} = require('./create-subapp-rspack-config');
const { doctor } = require('./doctor');
const { findForbiddenRules, RemoteCssGuardPlugin } = require('./remote-css-guard');
const { generateDevCerts } = require('./gen-cert');
const { syncSharedCerts } = require('./sync-cert');

module.exports = {
  generateDevCerts,
  syncSharedCerts,
  createMFRspackConfig,
  createSubAppRspackConfig,
  parseLocalDevHosts,
  resolveLocalDevHost,
  doctor,
  findForbiddenRules,
  RemoteCssGuardPlugin,
  DEFAULT_SHARED,
  DEFAULT_SHARED_VERSIONS,
  FORCED_DEV_SERVER,
};
