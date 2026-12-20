import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const firebase = JSON.parse(readFileSync(path.join(ROOT, 'firebase.json'), 'utf8'));

describe('firebase.json auth config', () => {
  it('configures Google OAuth redirects to Firebase auth handlers, not app origins', () => {
    const redirectUris =
      firebase.auth.providers.googleSignIn.authorizedRedirectUris;

    assert.deepEqual(redirectUris, [
      'https://share-crops-app.firebaseapp.com/__/auth/handler',
      'https://share-crops-app.web.app/__/auth/handler',
    ]);
    for (const uri of redirectUris) {
      assert.match(
        uri,
        /^https:\/\/share-crops-app\.(firebaseapp\.com|web\.app)\/__\/auth\/handler$/,
      );
      assert.doesNotMatch(uri, /localhost|vercel\.app|netlify\.app/);
    }
  });
});
