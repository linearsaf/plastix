// Guards docker-compose.yml: secrets are required, published ports stay on loopback,
// and slicer-sandbox keeps its isolation. Run: node scripts/check-compose.mjs
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'compose-check-'));
const failures = [];
const fail = (msg) => failures.push(msg);

// The caller's env minus everything docker-compose.yml interpolates, so only the env file counts.
const COMPOSE_VARS = /^(POSTGRES_|MEILI|PG_PORT$|VALKEY_|SLICER_|MAILPIT_)/;
const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !COMPOSE_VARS.test(k)));

function composeConfig(envFileContent) {
  const envFile = join(dir, `env-${Math.random().toString(36).slice(2)}`);
  writeFileSync(envFile, envFileContent);
  return spawnSync('docker', ['compose', '--env-file', envFile, 'config', '--format', 'json'], {
    env: baseEnv,
    encoding: 'utf8',
  });
}

try {
  const missing = composeConfig('');
  if (missing.status === 0) fail('compose config must fail without secrets');
  else if (!/isi \S+ di \.env/.test(missing.stderr))
    fail(`missing-secret message should say "isi … di .env": ${missing.stderr.trim()}`);

  const ok = composeConfig(
    'POSTGRES_PASSWORD=dummy-password-123\nMEILISEARCH_MASTER_KEY=dummy-master-key-123\n',
  );
  if (ok.status !== 0) throw new Error(`compose config failed with dummy env: ${ok.stderr}`);
  const { services } = JSON.parse(ok.stdout);

  for (const [name, svc] of Object.entries(services)) {
    for (const port of svc.ports ?? []) {
      if (port.host_ip !== '127.0.0.1') fail(`${name}: port ${port.published} must bind host_ip 127.0.0.1`);
    }
  }

  const sandbox = services['slicer-sandbox'];
  if (!sandbox) fail('service slicer-sandbox is missing');
  else {
    if (sandbox.network_mode !== 'none') fail('slicer-sandbox: network_mode must be none');
    if (JSON.stringify(sandbox.cap_drop) !== '["ALL"]') fail('slicer-sandbox: cap_drop must be [ALL]');
    if (sandbox.read_only !== true) fail('slicer-sandbox: read_only must be true');
    if (sandbox.user !== '10001:10001') fail('slicer-sandbox: user must be 10001:10001');
    if (!(sandbox.security_opt ?? []).some((o) => o.startsWith('no-new-privileges')))
      fail('slicer-sandbox: security_opt no-new-privileges required');
    if (sandbox.ports?.length) fail('slicer-sandbox: must not publish ports');
    if (!sandbox.pids_limit && !sandbox.deploy?.resources?.limits?.pids)
      fail('slicer-sandbox: pids limit required');
    if (!sandbox.mem_limit && !sandbox.deploy?.resources?.limits?.memory)
      fail('slicer-sandbox: memory limit required');
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`compose check failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('compose check ok');
