// `@rspack/cli` 的 `extends` 入口：`extends: '@d-matrix/mf-preset/rspack.base'`。
// 放在包根是为了让 CLI 的 require.resolve 能按包名子路径直接命中，实现仍留在 src/。
module.exports = require('./src/rspack-base-config');
