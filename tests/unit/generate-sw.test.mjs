import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

const ROOT = new URL('../..', import.meta.url).pathname;
const SCRIPT = join(ROOT, 'scripts/generate-sw.mjs');
const OUTPUTS = [
  join(ROOT, 'public/sw.js'),
  join(ROOT, 'public/firebase-messaging-sw.js'),
];
const ENV_FILES = [
  join(ROOT, '.env.local'),
  join(ROOT, '.env.production.local'),
];

const FIREBASE_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
];

const FIREBASE_ENV = {
  VITE_FIREBASE_API_KEY: 'test-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'share-crops-app.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'share-crops-app',
  VITE_FIREBASE_STORAGE_BUCKET: 'share-crops-app.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '764953465643',
  VITE_FIREBASE_APP_ID: '1:764953465643:web:9433426e334aed02a4eb6e',
};

const LOCAL_ENV = {
  VITE_FIREBASE_API_KEY: 'local-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'local.example.test',
  VITE_FIREBASE_PROJECT_ID: 'local-project',
  VITE_FIREBASE_STORAGE_BUCKET: 'local-bucket.test',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '1111111111',
  VITE_FIREBASE_APP_ID: '1:1111111111:web:local',
};

const backupPaths = [...OUTPUTS, ...ENV_FILES];
let backups;

function serializeEnv(env) {
  return `${FIREBASE_KEYS.map((key) => `${key}=${env[key]}`).join('\n')}\n`;
}

function clearEnvFiles() {
  for (const file of ENV_FILES) {
    if (existsSync(file)) unlinkSync(file);
  }
}

function readOutputs() {
  return OUTPUTS.map((file) => readFileSync(file, 'utf8')).join('\n---\n');
}

function runGenerate(overrides = {}) {
  const env = { ...process.env };
  for (const key of FIREBASE_KEYS) {
    delete env[key];
    delete env[`${key}_B64`];
  }
  for (const key of ['CI', 'NETLIFY', 'NETLIFY_INJECT_FIREBASE', 'VERCEL', 'NODE_ENV']) {
    delete env[key];
  }
  return spawnSync(process.execPath, [SCRIPT], {
    cwd: ROOT,
    env: { ...env, ...overrides },
    encoding: 'utf8',
  });
}

function b64Env(env) {
  return Object.fromEntries(
    FIREBASE_KEYS.map((key) => [
      `${key}_B64`,
      Buffer.from(env[key], 'utf8').toString('base64'),
    ]),
  );
}

describe('generate-sw.mjs', () => {
  beforeEach(() => {
    backups = new Map(
      backupPaths.map((file) => [
        file,
        existsSync(file) ? readFileSync(file, 'utf8') : null,
      ]),
    );
    clearEnvFiles();
  });

  afterEach(() => {
    for (const [file, content] of backups) {
      if (content === null) {
        if (existsSync(file)) unlinkSync(file);
      } else {
        writeFileSync(file, content, 'utf8');
      }
    }
  });

  it('renders explicit Firebase env into both service workers', () => {
    const result = runGenerate(FIREBASE_ENV);

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const generated = readOutputs();
    assert.match(generated, /"apiKey": "test-api-key"/);
    assert.match(generated, /"projectId": "share-crops-app"/);
    assert.doesNotMatch(generated, /fake-api-key/);
  });

  it('uses .env.production.local instead of .env.local for production builds', () => {
    writeFileSync(join(ROOT, '.env.local'), serializeEnv(LOCAL_ENV), 'utf8');
    writeFileSync(join(ROOT, '.env.production.local'), serializeEnv(FIREBASE_ENV), 'utf8');

    const result = runGenerate({ CI: 'true' });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const generated = readOutputs();
    assert.match(generated, /"apiKey": "test-api-key"/);
    assert.doesNotMatch(generated, /local-api-key/);
  });

  it('accepts Firebase env values supplied via *_B64 vars', () => {
    const result = runGenerate({ VERCEL: '1', ...b64Env(FIREBASE_ENV) });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const generated = readOutputs();
    assert.match(generated, /"apiKey": "test-api-key"/);
    assert.match(generated, /"appId": "1:764953465643:web:9433426e334aed02a4eb6e"/);
  });

  it('fails production builds instead of falling back to local dev config', () => {
    writeFileSync(join(ROOT, '.env.local'), serializeEnv(LOCAL_ENV), 'utf8');

    const result = runGenerate({ CI: 'true' });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr + result.stdout, /missing required Firebase env vars/);
    assert.match(result.stderr + result.stdout, /VITE_FIREBASE_API_KEY/);
  });

  it('keeps Netlify placeholder mode isolated from real config', () => {
    writeFileSync(join(ROOT, '.env.production.local'), serializeEnv(FIREBASE_ENV), 'utf8');

    const result = runGenerate({ NETLIFY: 'true' });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const generated = readOutputs();
    assert.match(generated, /"apiKey": "fake-api-key"/);
    assert.doesNotMatch(generated, /test-api-key/);
  });
});
