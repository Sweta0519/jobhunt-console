#!/usr/bin/env node
// Rotates the drafts-ingest token and prints it ONCE.
//
//   node scripts/drafts-token.mjs
//
// 32 random bytes, base64url. Only sha256(token) is stored, in jobhunt.secrets
// under `drafts_ingest`, where the database functions compare hashes. The
// plaintext goes into the routine's env as DRAFTS_INGEST_TOKEN and nowhere else.
// Running this again invalidates the old token. Needs the service role key
// (.env.local), so run it on her PC, never in the routine.

import { randomBytes, createHash } from 'node:crypto';
import { setSecret } from '../workers/lib/db.mjs';

const token = randomBytes(32).toString('base64url');
const sha256 = createHash('sha256').update(token, 'utf8').digest('hex');
await setSecret('drafts_ingest', { sha256 });
console.log('Stored the hash. Token (shown once, copy it now):');
console.log(token);
