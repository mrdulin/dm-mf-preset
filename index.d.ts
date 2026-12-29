import type { Configuration } from '@rspack/core';

export type MFDtsConsumeOptions = {
  typesOnBuild?: boolean;
  consumeAPITypes?: boolean;
  abortOnError?: boolean;
  typesFolder?: string;
  remoteTypeUrls?: Record<string, { alias?: string; api?: string; zip: string }>;
};

export type MFDtsOptions = {
  generateTypes?: boolean | Record<string, unknown>;
  consumeTypes?: boolean | MFDtsConsumeOptions;
  tsConfigPath?: string;
  extraOptions?: Record<string, unknown>;
  implementation?: string;
  cwd?: string;
  displayErrorInTerminal?: boolean;
};

export type MFRuntimePluginEntry = string | [string, Record<string, unknown>];

export type MFPresetOptions = {
  name: string;
  exposes?: Record<string, string>;
  remotes?: Record<string, string>;
  shared?: Record<string, unknown>;
  sharedVersions?: Record<string, string>;
  dts?: boolean | MFDtsOptions;
  port?: number;
  devServer?: Record<string, unknown>;
  runtimePlugins?: MFRuntimePluginEntry[];
};

export type SubAppBuildMode = 'standalone' | 'remote';

export type SubAppIdentity = {
  uniqueName: string;
  mfName: string;
  buildMode: SubAppBuildMode;
  /** 子应用本地联调代理：按 rspack devServer.proxy 原生数组形状传入，仅 serve 生效 */
  devServerProxy?: NonNullable<Configuration['devServer']>['proxy'];
};

export type DoctorFinding = {
  rule: string;
  level: 'error' | 'warning';
  message: string;
  detail?: string;
};

export function createMFRspackConfig(options: MFPresetOptions): {
  plugins: unknown[];
  devServer: Record<string, unknown>;
};

export function createSubAppRspackConfig(options: SubAppIdentity): Record<string, unknown>;

export function parseLocalDevHosts(value?: string): Record<string, string>;
export function resolveLocalDevHost(configEnv: string, localDevHosts: Record<string, string>): string;

export const BUILD_MODES: { readonly STANDALONE: 'standalone'; readonly REMOTE: 'remote' };

export function shouldIgnoreRemoteGlobalCss(resource: string, context?: string): boolean;

/** 返回 remote CSS 产物中违反裸全局规则约束的选择器说明；无违规时返回空数组。 */
export function findForbiddenRules(css: string): string[];

/** rspack 插件：remote 构建发现裸全局 CSS 规则时向 compilation 注入错误。 */
export class RemoteCssGuardPlugin {
  apply(compiler: unknown): void;
}

export type GenerateDevCertsOptions = {
  root?: string;
  envFile?: string;
  outDir?: string;
  /** 目标目录已有 .crt/.key 时报错退出、不覆盖，只允许空目录首次生成。 */
  ifEmpty?: boolean;
};

export type SharedCertResult = {
  dir: string;
  status: 'copied' | 'skipped' | 'error';
  detail?: string;
};

export type SyncSharedCertsOptions = {
  envFile: string;
  fromDir: string;
  toDirs: string[];
};

export type DoctorOptions = {
  envFile?: string;
  fromDir?: string;
  toDirs?: string[];
};

export function generateDevCerts(options?: GenerateDevCertsOptions | string): string[];
export function syncSharedCerts(options: SyncSharedCertsOptions): { hosts: string[]; results: SharedCertResult[] };
export function doctor(root?: string, options?: DoctorOptions): DoctorFinding[];

export const DEFAULT_SHARED: Record<string, unknown>;
export const DEFAULT_SHARED_VERSIONS: Record<string, string>;
export const FORCED_DEV_SERVER: Record<string, unknown>;
