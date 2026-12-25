const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = (() => {
  try {
    return require('jsdom');
  } catch {
    return {};
  }
})();
const { findForbiddenRules, RemoteCssGuardPlugin } = require('../src/remote-css-guard');
const rspack = require('@rspack/core');

function expectViolations(css, label) {
  const violations = findForbiddenRules(css);
  assert.ok(violations.length > 0, `${label} 应被判红`);
  console.log(`${label}: ${violations[0]}`);
}

function expectClean(css, label) {
  const violations = findForbiddenRules(css);
  assert.deepStrictEqual(violations, [], `${label} 不应被判红：${violations.join(', ')}`);
  console.log(`${label}: PASS`);
}

expectViolations('body { color: red; }', '裸元素选择器');
expectViolations('html { --theme-color: red; }', '裸 html 元素（自定义属性也不放行）');
expectViolations('.dm-table { width: 100%; }', '裸 dm- 类');
expectViolations('.dm-table .ant-tag { color: red; }', '无 hash 父级的 dm- 后代');
expectViolations('.dm-table .hashed { color: red; }', 'dm- 在 hash 父级之前');
expectClean('.hashed .dm-table { color: red; }', 'hash 父级之后的 dm- 类');
expectClean('.mfeInstitutionPosition-src__tags .ant-tag { color: red; }', 'hash 父级下的 ant- 类');
expectClean('._5pE884anY-6KmXkuq6RadQ\\=\\= { color: red; }', '生产 hash 类');
expectClean('html .--lzsGZRZTNQqBRBR7DFZg\\=\\= { color: red; }', '双横线开头的 hash 类');
expectClean('.\\+xppZXTsbN8SiQCxgkVYiQ\\=\\= { color: red; }', '转义 + 开头的 hash 类');
expectClean('.mfeIndustryClassification-src__tags .\\+xppZXTsbN8SiQCxgkVYiQ\\=\\= { color: red; }', '转义 hash 类作为父级');
expectClean('.dmuiv4-modal-wrap { z-index: 1000; }', '裸 dmuiv4- 类（按约定不拦）');
expectClean('@keyframes spin { from { transform: rotate(0); } to { transform: rotate(360deg); } }', 'keyframes');

function compileWithGuard(css, done) {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mf-preset-css-guard-'));
  const entry = path.join(dir, 'entry.js');
  const stylesheet = path.join(dir, 'style.css');
  fs.writeFileSync(entry, `import './style.css';\n`);
  fs.writeFileSync(stylesheet, css);
  const compiler = rspack({
    mode: 'development',
    context: dir,
    entry: './entry.js',
    output: { path: path.join(dir, 'dist') },
    module: {
      rules: [{ test: /\.css$/, use: [rspack.CssExtractRspackPlugin.loader, require.resolve('css-loader')] }],
    },
    plugins: [new rspack.CssExtractRspackPlugin(), new RemoteCssGuardPlugin()],
  });
  compiler.run((error, stats) => {
    compiler.close(() => {
      fs.rmSync(dir, { recursive: true, force: true });
      const failed = error || (stats.hasErrors() ? new Error(stats.toString({ all: false, errors: true })) : null);
      done(failed, stats);
    });
  });
}

const { promisify } = require('util');
const compile = promisify(compileWithGuard);

(async () => {
  try {
    await assert.rejects(compile('body { color: red; }'), /remote-css-guard/);
    console.log('插件集成: 裸元素规则令 compilation 报错 PASS');
    await compile('.hashed .dm-table { color: red; }');
    console.log('插件集成: 合规规则通过 PASS');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
})();

console.log('remote CSS guard passed');
