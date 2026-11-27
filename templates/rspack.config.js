const { defineConfig } = require('@rspack/cli');
const { createMFRspackConfig } = require('@d-matrix/mf-preset');

module.exports = defineConfig(
  Object.assign(
    {
      builtins: {},
      module: { rules: [] },
      plugins: [],
    },
    createMFRspackConfig({
      name: 'mfeReplaceMe',
      exposes: { './export-app': './src/export-app.tsx' },
      remotes: {},
      port: 3002,
    }),
  ),
);
