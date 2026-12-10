// 发布期文本替换脚本：随 preset 发布，构建时由 CopyPostbuildScriptPlugin 烘焙环境白名单与
// 默认部署目录名后复制进产物目录。脚本随产物交付，不依赖 preset 或应用源码。
const fs = require('fs');
const path = require('path');

// 与身份参数解析共用同一份白名单：由复制插件写入，避免配置与脚本各存一份后漂移。
const CONFIG_ENVS = /* 环境清单注入点 */ [];
const PREVIEW_FOLDER_NAME = /* 应用目录名注入点 */ '';
const PUBLIC_PATH_OVERRIDE = 'PUBLIC_PATH_OVERRIDE';

const argvs = {};
process.argv.forEach((value) => {
  const i = value.indexOf('=');
  if (i > 0) {
    argvs[value.substring(0, i)] = value.substring(i + 1);
  }
});

const version = argvs.version || '0';
const configEnv = CONFIG_ENVS.includes(argvs.env) ? argvs.env : 'prod';
const previewFolderName = argvs.previewFolderName || PREVIEW_FOLDER_NAME;
const publicPath =
  configEnv === 'prod'
    ? `https://cdn.innodealing.com/${previewFolderName}/`
    : `/${previewFolderName}/`;

// 产物目录就是脚本自身所在目录，构建与发布阶段的工作目录可能不同
const distDir = path.resolve(__dirname);

console.log('postbuild | version:', version, '| env:', configEnv, '| publicPath:', publicPath);

function walkDir(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) results.push(...walkDir(fullPath));
    else if (stat.isFile()) results.push(fullPath);
  }
  return results;
}

function replacePublicPathOverride(content) {
  const replacements = [
    [new RegExp(`/?${PUBLIC_PATH_OVERRIDE}/?(?=assets/)`, 'g'), publicPath],
    [new RegExp(`/${PUBLIC_PATH_OVERRIDE}/`, 'g'), publicPath],
    [new RegExp(`${PUBLIC_PATH_OVERRIDE}/`, 'g'), publicPath],
    [new RegExp(PUBLIC_PATH_OVERRIDE, 'g'), publicPath],
    [/\.\/\//g, './'],
  ];
  return replacements.reduce((nextContent, [pattern, replacement]) => nextContent.replace(pattern, () => replacement), content);
}

function postbuildFunc() {
  if (!fs.existsSync(distDir)) {
    console.error('dist directory not found:', distDir);
    process.exit(1);
  }

  for (const filePath of walkDir(distDir)) {
    try {
      // 脚本自身跳过：它含有占位符字面量，替换自己会破坏后续发布
      if (path.basename(filePath) === 'postbuild.js') continue;
      const ext = path.extname(filePath).toLowerCase();
      if (['.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.woff', '.woff2', '.ttf', '.eot'].includes(ext)) continue;

      let fileString = fs.readFileSync(filePath, { encoding: 'utf8' });
      let replaceFlag = false;
      for (const [token, value] of [
        ['VERSION_OVERRIDE', version],
        ['CONFIG_ENV_OVERRIDE', configEnv],
        [PUBLIC_PATH_OVERRIDE, publicPath],
      ]) {
        if (fileString.indexOf(token) > -1) {
          console.log('postbuild |', token, '|', path.basename(filePath));
          replaceFlag = true;
          fileString =
            token === PUBLIC_PATH_OVERRIDE
              ? replacePublicPathOverride(fileString)
              : fileString.replace(new RegExp(token, 'g'), value);
        }
      }
      if (replaceFlag) fs.writeFileSync(filePath, fileString);
    } catch (error) {
      // 单个产物读写失败不应中断整批发布：记录后继续处理其余文件
      console.error('postbuild error:', error, filePath);
    }
  }
}

postbuildFunc();
