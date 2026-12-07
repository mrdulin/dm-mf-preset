export interface MFPresetOptions {
  name: string;
  exposes?: Record<string, string>;
  remotes?: Record<string, string>;
  shared?: Record<string, unknown>;
  sharedVersions?: Record<string, string>;
  dts?: boolean | Record<string, unknown>;
  port?: number;
  devServer?: Record<string, unknown>;
}

export interface DoctorFinding {
  rule: string;
  level: 'error' | 'warning';
  message: string;
  detail?: string;
}

export function createMFRspackConfig(options: MFPresetOptions): {
  plugins: unknown[];
  devServer: Record<string, unknown>;
};

export function doctor(root?: string): DoctorFinding[];

export const DEFAULT_SHARED: Record<string, unknown>;
export const DEFAULT_SHARED_VERSIONS: Record<string, string>;
export const FORCED_DEV_SERVER: Record<string, unknown>;
