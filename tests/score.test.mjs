import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeMimicScore, normalizeText, levenshtein } from '../public/js/audio.js';
import { DEFAULT_MEMES } from '../public/js/memes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Verify every built-in meme uses a real downloaded local MP3 asset (no TTS fallback)
assert.ok(DEFAULT_MEMES.length >= 20, `Expected >=20 memes, got ${DEFAULT_MEMES.length}`);
for (const meme of DEFAULT_MEMES) {
  assert.ok(meme.audioSrc && meme.audioSrc.startsWith('/assets/memes/'), `Missing audioSrc on ${meme.id}`);
  const filePath = path.join(ROOT, 'public', meme.audioSrc.replace(/^\//, ''));
  assert.ok(fs.existsSync(filePath), `Missing MP3 file for ${meme.id}: ${filePath}`);
  const size = fs.statSync(filePath).size;
  assert.ok(size > 5000, `MP3 file too small (${size} bytes) for ${meme.id}`);
}

const cidMeme = DEFAULT_MEMES.find((m) => m.id === 'cid-gadbad');
const ashneerMeme = DEFAULT_MEMES.find((m) => m.id === 'bhai-kya-kar-raha');
const pakadMeme = DEFAULT_MEMES.find((m) => m.id === 'pakad-mc');
assert.ok(cidMeme && ashneerMeme && pakadMeme, 'Expected CID, Ashneer, and Pakad memes to exist');

assert.equal(normalizeText('Utha le re baba!!'), 'utha le re baba');
assert.equal(levenshtein('baba', 'baba'), 0);

const exactCid = computeMimicScore({
  meme: cidMeme,
  transcript: 'Nahi nahi nahi Salunkhe yahan kuch toh gadbad hai',
  activeSamples: 35,
  totalSamples: 45,
  peakCount: 6,
  avgVolume: 0.15,
  elapsedMs: 2600,
  speechSupported: true,
});
assert.ok(exactCid.total >= 88, `Expected high score for exact CID mimic, got ${exactCid.total}`);

const partial = computeMimicScore({
  meme: ashneerMeme,
  transcript: 'kya kar raha',
  activeSamples: 14,
  totalSamples: 45,
  peakCount: 2,
  avgVolume: 0.06,
  elapsedMs: 1800,
  speechSupported: true,
});
assert.ok(partial.total < exactCid.total && partial.total > 20, `Partial score out of range: ${partial.total}`);

const silent = computeMimicScore({
  meme: pakadMeme,
  transcript: '',
  activeSamples: 0,
  totalSamples: 45,
  peakCount: 0,
  avgVolume: 0.002,
  elapsedMs: 3000,
  speechSupported: true,
});
assert.ok(silent.silent && silent.total < 20, `Expected low silent score, got ${silent.total}`);

console.log('All 22 MP3 asset checks & scoring tests passed:', {
  totalMemes: DEFAULT_MEMES.length,
  exactCid: exactCid.total,
  partial: partial.total,
  silent: silent.total,
});
