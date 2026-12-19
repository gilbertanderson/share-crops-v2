import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

const ROOT = new URL('../..', import.meta.url).pathname;
const SCRIPT = join(ROOT, 'scripts/generate-sw.mjs');
const SW = join(ROOT, 'public/sw.js');
const FCM_SW = join(ROOT, 'public/firebase-messaging-sw.js');
const ENV_LOCAL = join(ROOT, '.env.local');
const ENV_PRODUCTION_LOCAL = join(ROOT, '.env.production.local');

const FIREBASE_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
];
const FIREBASE_B64_KEYS = FIREBASE_KEYS.map((key) => `${key}_B64`);

const FIREBASE_ENV = {
  VITE_FIREBASE_API_KEY: 'render-test-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'render-test.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'render-test-project',
  VITE_FIREBASE_STORAGE_BUCKET: 'render-test.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '987654321',
  VITE_FIREBASE_APP_ID: '1:987654321:web:render',
};

const PROD_FILE_ENV = {
  VITE_FIREBASE_API_KEY: 'prod-file-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'prod-file.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'prod-file-project',
  VITE_FIREBASE_STORAGE_BUCKET: 'prod-file.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '111222333',
  VITE_FIREBASE_APP_ID: '1:111222333:web:prodfile',
};

const LOCAL_FILE_ENV = {
  VITE_FIREBASE_API_KEY: 'local-file-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'local-file.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'local-file-project',
  VITE_FIREBASE_STORAGE_BUCKET: 'local-file.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '444555666',
  VITE_FIREBASE_APP_ID: '1:444555666:web:localfile',
};

let snapshots;

function snapshotFile(path) {
  return existsSync(path)
    ? { exists: true, content: readFileSync(path, 'utf8') }
    : { exists: false, content: '' };
}

function restoreFile(path, snapshot) {
  if (snapshot.exists) {
    writeFileSync(path, snapshot.content, 'utf8');
  } else {
    rmSync(path, { force: true });
  }
}

function writeEnvFile(path, values) {
  writeFileSync(
    path,
    `${Object.entries(values)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n')}\n`,
    'utf8',
  );
}

function cleanEnv(extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  for (const key of [
    ...FIREBASE_KEYS,
    ...FIREBASE_B64_KEYS,
    'CI',
    'NETLIFY',
    'NETLIFY_INJECT_FIREBASE',
    'NODE_ENV',
    'VERCEL',
  ]) {
    if (!(key in extraEnv)) delete env[key];
  }
  return env;
}

function runGenerate(extraEnv = {}) {
  return spawnSync(process.execPath, [SCRIPT], {
    cwd: ROOT,
    env: cleanEnv(extraEnv),
    encoding: 'utf8',
  });
}

function assertServiceWorkersContain(expected) {
  const sw = readFileSync(SW, 'utf8');
  const fcmSw = readFileSync(FCM_SW, 'utf8');
  for (const value of Object.values(expected)) {
    assert.ok(sw.includes(JSON.stringify(value)));
    assert.ok(fcmSw.includes(JSON.stringify(value)));
  }
}

describe('generate-sw.mjs', () => {
  beforeEach(() => {
    snapshots = new Map([
      [SW, snapshotFile(SW)],
      [FCM_SW, snapshotFile(FCM_SW)],
      [ENV_LOCAL, snapshotFile(ENV_LOCAL)],
      [ENV_PRODUCTION_LOCAL, snapshotFile(ENV_PRODUCTION_LOCAL)],
    ]);
    rmSync(ENV_PRODUCTION_LOCAL, { force: true });
  });

  afterEach(() => {
    for (const [path, snapshot] of snapshots) restoreFile(path, snapshot);
  });

  it('renders explicit Firebase web config into both service workers', () => {
    const result = runGenerate(FIREBASE_ENV);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assertServiceWorkersContain(FIREBASE_ENV);
  });

  it('fails production builds when Firebase config is missing', () => {
    rmSync(ENV_LOCAL, { force: true });

    const result = runGenerate({ CI: 'true' });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /missing required Firebase env vars for production build/);
    assert.match(result.stderr, /VITE_FIREBASE_API_KEY/);
  });

  it('uses .env.production.local instead of .env.local for production builds', () => {
    writeEnvFile(ENV_LOCAL, LOCAL_FILE_ENV);
    writeEnvFile(ENV_PRODUCTION_LOCAL, PROD_FILE_ENV);

    const result = runGenerate({ CI: 'true' });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    assertServiceWorkersContain(PROD_FILE_ENV);
    assert.doesNotMatch(readFileSync(SW, 'utf8'), /local-file-api-key/);
    assert.doesNotMatch(readFileSync(FCM_SW, 'utf8'), /local-file-api-key/);
  });

  it('accepts production Firebase web config supplied through *_B64 env vars', () => {
    rmSync(ENV_LOCAL, { force: true });

    const encodedEnv = Object.fromEntries(
      Object.entries(FIREBASE_ENV).map(([key, value]) => [
        `${key}_B64`,
        Buffer.from(value).toString('base64'),
      ]),
    );
    const result = runGenerate({ CI: 'true', ...encodedEnv });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    assertServiceWorkersContain(FIREBASE_ENV);
  });

  it('keeps Netlify placeholder generation isolated from production config requirements', () => {
    rmSync(ENV_LOCAL, { force: true });

    const result = runGenerate({ CI: 'true', NETLIFY: 'true' });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(readFileSync(SW, 'utf8'), /fake-api-key/);
    assert.match(readFileSync(FCM_SW, 'utf8'), /fake-api-key/);
  });
});
