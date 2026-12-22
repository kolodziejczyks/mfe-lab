import { join } from 'node:path';

export interface Config {
  port: number;
  dataDir: string;
  hostDir: string;
  deployToken: string;
  publicBaseUrl: string;
  nodeEnv: string;
  isProduction: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const nodeEnv = env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const dataDir = env.DATA_DIR || (isProduction ? '/data' : join(process.cwd(), 'data'));
  const hostDir =
    env.HOST_DIR ||
    join(process.cwd(), '..', 'host', 'dist');

  return {
    port: Number(env.PORT || 3000),
    dataDir,
    hostDir,
    deployToken: env.DEPLOY_TOKEN || (isProduction ? '' : 'dev-deploy-token'),
    publicBaseUrl: (env.PUBLIC_BASE_URL || '').replace(/\/$/, ''),
    nodeEnv,
    isProduction,
  };
}
