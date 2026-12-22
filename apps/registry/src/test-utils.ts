import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadConfig } from './config.js';
import { createApp, listen, type AppContext } from './server.js';

export interface TestServer {
  app: AppContext;
  baseUrl: string;
  dataDir: string;
  token: string;
  close: () => Promise<void>;
}

export async function startTestServer(
  overrides: Partial<{ deployToken: string; nodeEnv: string }> = {},
): Promise<TestServer> {
  const dataDir = mkdtempSync(join(tmpdir(), 'mfe-lab-'));
  mkdirSync(join(dataDir, 'bundles'), { recursive: true });

  // Minimal host SPA so / and /panel respond
  const hostDir = join(dataDir, 'host-dist');
  mkdirSync(hostDir, { recursive: true });
  writeFileSync(
    join(hostDir, 'index.html'),
    '<!doctype html><html><body><div id="root">host</div></body></html>',
  );

  const token = overrides.deployToken ?? 'test-token';
  const config = loadConfig({
    NODE_ENV: overrides.nodeEnv ?? 'test',
    PORT: '0',
    DATA_DIR: dataDir,
    HOST_DIR: hostDir,
    DEPLOY_TOKEN: token,
    PUBLIC_BASE_URL: '',
  });

  const app = createApp(config);
  await listen(app);
  const addr = app.server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind test server');
  }

  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    app,
    baseUrl,
    dataDir,
    token,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        app.server.close((err) => (err ? reject(err) : resolve()));
      });
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export async function uploadBundle(
  server: TestServer,
  service: string,
  version: string,
  body = 'export const meta={name:"x",version:"1"}; export function mount(){} export function unmount(){}',
  token?: string | null,
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/javascript',
  };
  if (token !== null) {
    headers.Authorization = `Bearer ${token ?? server.token}`;
  }
  return fetch(`${server.baseUrl}/api/upload/${service}/${version}`, {
    method: 'POST',
    headers,
    body,
  });
}

export async function publishDeploy(
  server: TestServer,
  payload: Record<string, unknown>,
  token?: string | null,
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token !== null) {
    headers.Authorization = `Bearer ${token ?? server.token}`;
  }
  return fetch(`${server.baseUrl}/topics/deployments`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}
