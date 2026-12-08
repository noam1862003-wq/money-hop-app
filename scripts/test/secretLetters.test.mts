import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SECRET_LETTERS } from '../../src/data/secretLetters.ts';
import {
  b64ToBytes,
  bytesToB64,
  decryptLetter,
  encryptLetter,
  normalizeCode,
  unlockLetter,
} from '../../src/utils/secretLettersCrypto.ts';

assert.ok(Array.isArray(SECRET_LETTERS));
assert.ok(SECRET_LETTERS.length >= 1, 'expected at least one sealed letter');
for (const row of SECRET_LETTERS) {
  assert.equal(row.v, 1);
  assert.ok(row.salt && row.iv && row.data);
}
const bundle = readFileSync(resolve(import.meta.dirname, '../../src/data/secretLetters.ts'), 'utf8');
assert.match(bundle, /export const SECRET_LETTERS/);
assert.equal(bundle.includes('title:'), false);
assert.equal(bundle.includes('body:'), false);
assert.equal(/[\u0590-\u05FF]/.test(bundle), false, 'no Hebrew plaintext in the sealed table');

assert.equal(normalizeCode('  foo   bar  '), 'foo bar');
assert.equal(normalizeCode('אַ'), 'אַ'.normalize('NFC'));

const sample = { title: 'מכתב בדיקה', body: 'שלום, זה מכתב בעברית.\nשורה שנייה 💌' };
const code = '  סוד-7  ';
const sealed = await encryptLetter(code, sample);
assert.equal(sealed.v, 1);
assert.ok(sealed.salt && sealed.iv && sealed.data);
assert.equal(Buffer.from(sample.title).toString('utf8') in { [sealed.data]: 1 }, false);
assert.equal(sealed.data.includes('מכתב'), false);
assert.equal(sealed.data.includes('שלום'), false);
assert.deepEqual(b64ToBytes(bytesToB64(b64ToBytes(sealed.salt))), b64ToBytes(sealed.salt));

const opened = await decryptLetter('סוד-7', sealed);
assert.deepEqual(opened, sample);
assert.equal(await unlockLetter('סוד-7', [sealed]).then((l) => l?.title), sample.title);
assert.equal(await unlockLetter('wrong-code', [sealed]), null);
assert.equal(await unlockLetter('סוד-7', []), null);
assert.equal(await unlockLetter('   ', [sealed]), null);

let threw = false;
try {
  await decryptLetter('nope', sealed);
} catch {
  threw = true;
}
assert.equal(threw, true);

const second = await encryptLetter('other-code', { title: 'Other', body: 'B' });
const hit = await unlockLetter('other-code', [sealed, second]);
assert.deepEqual(hit, { title: 'Other', body: 'B' });

console.log('secretLetters OK');
