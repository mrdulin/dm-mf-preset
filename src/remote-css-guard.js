// remote 构建的 CSS 不得含裸全局规则：宿主与子应用共享同一份全局 CSS 作用域，
// MF runtime 追加的 <link> 不经过宿主的优先级队列，裸规则会变成注入顺序依赖。
// 判定基于产物 CSS（SCSS 的 :global 嵌套只有编译后才看得出是否带 hash 父级）。
const postcss = require('postcss');

const GLOBAL_CLASS_PREFIXES = ['ant-', 'antv4-', 'dmuiv4-', 'dmui-v4-', 'dm-'];
// 支持 CSS Module 产物里的转义类名（如 `.\+xppZXTsbN8SiQCxgkVYiQ\=\=`），
// 否则合法 hash 类会被当成裸元素选择器误报。
const CLASS_TOKEN = /\.(-{0,2}(?:\\.|[a-zA-Z_])(?:\\.|[a-zA-Z0-9_-])*)/g;

function classTokens(selector) {
  const result = [];
  let match;
  CLASS_TOKEN.lastIndex = 0;
  while ((match = CLASS_TOKEN.exec(selector))) result.push(match[1]);
  return result;
}

// 模块类：产物 CSS 里由 css-loader 生成的 hash 类（或开发态带应用前缀的类）。
// 判定依据是它不带已知组件库的全局前缀；仅用于定位 hash 父级，不理解为语义上的「scoped」。
function isModuleClass(name) {
  return !GLOBAL_CLASS_PREFIXES.some((prefix) => name.startsWith(prefix));
}

function isInsideKeyframes(rule) {
  let parent = rule.parent;
  while (parent) {
    if (parent.type === 'atrule' && /keyframes/i.test(parent.name)) return true;
    parent = parent.parent;
  }
  return false;
}

function findForbiddenRules(css) {
  const root = postcss.parse(css);
  const violations = [];
  root.walkRules((rule) => {
    if (isInsideKeyframes(rule)) return;
    if (rule.parent && rule.parent.type === 'atrule' && /font-face/i.test(rule.parent.name)) return;

    const classes = classTokens(rule.selector);
    if (classes.length === 0) {
      violations.push(`裸元素选择器 ${JSON.stringify(rule.selector)}`);
      return;
    }

    // 第一个模块类的位置即为 hash 父级边界：它之前的 dm- 类没有 hash 父级，会和宿主同特异性冲突。
    const firstModuleIndex = classes.findIndex(isModuleClass);
    const bareGlobalClass = classes.find(
      (name, index) => name.startsWith('dm-') && (firstModuleIndex < 0 || index < firstModuleIndex),
    );
    if (bareGlobalClass) {
      violations.push(`无 hash 父级的全局类 .${bareGlobalClass}（选择器 ${JSON.stringify(rule.selector)}）`);
    }
  });
  return violations;
}

class RemoteCssGuardPlugin {
  apply(compiler) {
    compiler.hooks.compilation.tap('RemoteCssGuardPlugin', (compilation) => {
      compilation.hooks.processAssets.tap(
        { name: 'RemoteCssGuardPlugin', stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_REPORT },
        () => {
          const violations = [];
          for (const asset of compilation.getAssets()) {
            if (!asset.name.endsWith('.css')) continue;
            const source = asset.source.source();
            if (typeof source !== 'string' && !Buffer.isBuffer(source)) continue;
            for (const message of findForbiddenRules(String(source))) {
              violations.push(`${asset.name}: ${message}`);
            }
          }
          if (violations.length > 0) {
            compilation.errors.push(
              new Error(`[remote-css-guard] remote 产物含裸全局 CSS：\n${violations.join('\n')}`),
            );
          }
        },
      );
    });
  }
}

module.exports = { findForbiddenRules, RemoteCssGuardPlugin, GLOBAL_CLASS_PREFIXES };
