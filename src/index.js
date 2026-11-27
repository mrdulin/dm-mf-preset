const { createMFRspackConfig, DEFAULT_SHARED, DEFAULT_SHARED_VERSIONS, FORCED_DEV_SERVER } = require('./create-mf-rspack-config');
const { doctor } = require('./doctor');

module.exports = {
  createMFRspackConfig,
  doctor,
  DEFAULT_SHARED,
  DEFAULT_SHARED_VERSIONS,
  FORCED_DEV_SERVER,
};
