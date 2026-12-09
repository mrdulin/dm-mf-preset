// rspack CLI fixture seam：在系统临时目录里建一个 fixture 应用，执行真实的 `rspack build`，
// 并取回 CLI 合并后的最终配置做断言。
//
// 三个关键约束：
// 1. fixture 必须建在仓库之外：仓库内的目录会按 Node 解析规则上溯到本仓库 node_modules，
//    使「应用侧未安装构建依赖」这类断言永远成立，后续验证 preset 自持依赖时会空跑。
// 2. preset 以 junction 挂进 fixture 的 node_modules，fixture 才能按包名 require / extends，
//    同时 fixture 自身仍然没有任何构建包。
// 3. 断言对象必须是 CLI 的产物：`extends`、命令行覆盖、插件注册时机只有走 CLI 才成立。
//    同一 fixture 可以有多份配置，CLI 合并后的结果才是断言对象。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PRESET_PACKAGE_NAME = '@d-matrix/mf-preset';
const PRESET_LINK = path.join('node_modules', '@d-matrix', 'mf-preset');
const CONFIG_FILE = 'rspack.config.js';
const DUMP_SCRIPT = path.join(__dirname, 'dump-cli-config.js');
const BUILD_TIMEOUT_MS = 120 * 1000;
const LOG_PREFIX = '[mf-preset test]';
// 构建依赖属于 peer，仓库根必须已安装；@rspack/cli 是 ESM 且未导出 bin 路径，只能经 package.json 定位
const REPO_DEPENDENCIES = ['@rspack/cli/package.json', '@rspack/core', '@module-federation/enhanced/rspack'];

let cliBin;

function requireBuildTooling() {
  for (const request of REPO_DEPENDENCIES) {
    try {
      require.resolve(request, { paths: [REPO_ROOT] });
    } catch (error) {
      throw new Error(`${LOG_PREFIX} 缺少 ${request}：CLI fixture seam 需要真实构建依赖，请先在仓库根执行 npm install`);
    }
  }
}

function getCliBin() {
  if (!cliBin) {
    requireBuildTooling();
    const cliPackage = require.resolve('@rspack/cli/package.json', { paths: [REPO_ROOT] });
    cliBin = path.join(path.dirname(cliPackage), 'bin', 'rspack.js');
  }
  return cliBin;
}

function createLink(linkPath, target) {
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  // Windows 上 junction 不需要管理员权限；POSIX 上 type 参数被忽略
  fs.symlinkSync(target, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  return linkPath;
}

// 建一个不含任何构建依赖的 fixture 应用，preset 仅通过 junction 可见。
// linkPackages 用于「应用自己安装 peer」的场景：真实生成的项目会自装 `@rspack/core`，
// 而 preset 的 dependencies 里不该出现它。默认不链接任何包，才能让「应用未安装构建依赖」
// 这类断言真正生效。
function createFixtureApp(files, options) {
  const { linkPackages = [] } = options || {};
  requireBuildTooling();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-preset-cli-'));
  const links = [];
  // junction 指向仓库内的目录，先断开链接再递归删除，避免删除动作沿链接进入仓库
  const removeLinks = () => {
    for (const link of links) {
      try {
        fs.unlinkSync(link);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  };

  try {
    // preset 就是仓库本身，按包名 require / extends 需要这条 junction（仓库自身的 node_modules 里没有自己）
    links.push(createLink(path.join(dir, PRESET_LINK), REPO_ROOT));
    for (const request of linkPackages) {
      const packageDir = path.dirname(require.resolve(`${request}/package.json`, { paths: [REPO_ROOT] }));
      links.push(createLink(path.join(dir, 'node_modules', ...request.split('/')), packageDir));
    }

    for (const [relativePath, content] of Object.entries(files)) {
      const target = path.join(dir, relativePath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    }
  } catch (error) {
    // 建到一半失败时也要清掉临时目录，否则断言失败会留下 mf-preset-cli-* 残留
    removeLinks();
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(`${LOG_PREFIX} 无法准备 fixture 应用：${error.message}`);
  }

  return {
    dir,
    cleanup() {
      removeLinks();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

// envOverrides 用于显式固定 NODE_ENV 等变量：基础配置的 mode/devtool 由 NODE_ENV 派生，
// 不显式传入就会跟宿主机环境漂移，断言结果不可复现。
function runNode(cwd, args, envOverrides) {
  const env = Object.assign({}, process.env, { FORCE_COLOR: '0', NO_COLOR: '1' }, envOverrides);
  // RSPACK_PROFILE 会注入 profile 钩子并改写构建行为，测试环境必须移除
  delete env.RSPACK_PROFILE;
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    env,
    timeout: BUILD_TIMEOUT_MS,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`${LOG_PREFIX} 子进程执行失败（${path.basename(args[0])}）：${result.error.message}`);
  }
  return result;
}

// 执行真实 CLI build；返回原始结果，由调用方断言退出码与输出
function runBuild(fixtureDir, options) {
  const { configFile = CONFIG_FILE, env } = options || {};
  return runNode(fixtureDir, [getCliBin(), 'build', '--config', configFile], env);
}

// 取回 CLI 最终使用的配置（extends 合并 + 命令行覆盖之后的对象）
// 同一 fixture 可有多份配置（如只声明 extends 的基线配置），输出文件按配置文件名区分，互不覆盖。
function loadCliConfig(fixtureDir, options) {
  const { configFile = CONFIG_FILE, env } = options || {};
  const outputFile = path.join(fixtureDir, `cli-config-${path.basename(configFile)}.json`);
  const result = runNode(fixtureDir, [DUMP_SCRIPT, path.resolve(fixtureDir, configFile), outputFile], env);
  if (result.status !== 0) {
    throw new Error(`${LOG_PREFIX} 读取 CLI 最终配置失败：\n${result.stderr || result.stdout}`);
  }
  try {
    return JSON.parse(fs.readFileSync(outputFile, 'utf8'));
  } catch (error) {
    throw new Error(`${LOG_PREFIX} CLI 配置输出不是合法 JSON：${error.message}`);
  }
}

// dump 后的配置里插件被序列化成 { __class, options }，按构造名筛出目标插件
function findPlugins(cliConfig, className) {
  return (cliConfig.plugins || []).filter((plugin) => plugin && plugin.__class === className);
}

module.exports = {
  PRESET_PACKAGE_NAME,
  createFixtureApp,
  findPlugins,
  loadCliConfig,
  runBuild,
};
