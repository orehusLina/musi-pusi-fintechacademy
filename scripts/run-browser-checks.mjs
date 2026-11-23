import { spawn } from 'node:child_process';
import { build, preview } from 'vite';

const buildOptions = { outDir: 'artifacts/qa-dist' };
await build({ build: buildOptions });
const host = '127.0.0.1';
const server = await preview({ build: buildOptions, preview: { host, port: 0 } });
const { port } = server.httpServer.address();
const baseUrl = `http://${host}:${port}`;

function runCheck(script) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [`scripts/${script}`], {
      env: { ...process.env, APP_BASE_URL: baseUrl, PROTOTYPE_URL: baseUrl, MOBILE_CHECK: '0' },
      stdio: 'inherit',
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`${script} завершился с ${signal || code}`)));
  });
}

try {
  const checks = ['browser-check.mjs', 'mobile-check.mjs', 'support-check.mjs'];
  const results = await Promise.allSettled(checks.map(runCheck));
  for (const result of results) {
    if (result.status === 'rejected') {
      console.error(result.reason.message);
      process.exitCode = 1;
    }
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
