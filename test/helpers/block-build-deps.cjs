// CLI 隔离 preload：拦截构建期重依赖的模块解析，命中即抛错。
// 由 test/cli-isolation.test.js 通过 `node --require` 注入子进程。
const Module = require('module');

const FORBIDDEN = ['@rspack/core', '@module-federation/enhanced', 'postcss'];

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (FORBIDDEN.includes(request) || FORBIDDEN.some((name) => request.startsWith(name + '/'))) {
    throw new Error('[cli-isolation] CLI 路径不得加载构建依赖: ' + request);
  }
  return originalResolve.call(this, request, ...rest);
};
