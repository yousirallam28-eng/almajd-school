import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../legacy/js/daily-time-wheels.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('wheels: hours 0-99, minutes and seconds 0-59, Arabic labels', () => {
  assert.match(src, /buildWheel\(99, 'ساعات', 'dailyTimeHours'\)/);
  assert.match(src, /buildWheel\(59, 'دقايق', 'dailyTimeMinutes'\)/);
  assert.match(src, /buildWheel\(59, 'ثواني', 'dailyTimeSeconds'\)/);
});
test('wheels use the existing inputs as the single source of the value (seconds, validation and required rule unchanged)', () => {
  assert.match(src, /o\.input\.value = String\(o\.idx\)/);
  assert.match(src, /w\.updateDailyManualTime\(\)/);
  assert.ok(html.includes('id="dailyTimeHours"') && html.includes('id="dailyTimeMinutes"') && html.includes('id="dailyTimeSeconds"'));
});
test('scroll snap, selected highlight, reduced motion, LTR order like 00:00:00', () => {
  assert.match(src, /scroll-snap-type:y mandatory/);
  assert.match(src, /scroll-snap-align:center/);
  assert.match(src, /\.dtw-item\.sel/);
  assert.match(src, /prefers-reduced-motion:reduce/);
  assert.match(src, /direction:ltr/);
});
test('script is loaded by index.html and both copies are identical', () => {
  assert.ok(html.includes('src="legacy/js/daily-time-wheels.js"'));
  assert.equal(src, readFileSync(new URL('../public/legacy/js/daily-time-wheels.js', import.meta.url), 'utf8'));
});
test('the app refresh function is wrapped, and user scrolling is never fought', () => {
  assert.match(src, /w\.renderDailyTimer = function/);
  assert.match(src, /Date\.now\(\) - lastUser < 150/);
});

test('tick sound: WebAudio only, unlocked by user touch, no sound at load; faster snapping', () => {
  assert.ok(/createOscillator/.test(src) && !/new Audio\(|\.mp3|\.wav/.test(src));
  assert.ok(/addEventListener\(ev, unlockAudio/.test(src));
  assert.ok(/state !== 'running'\) return/.test(src), 'no sound before the audio is unlocked');
  assert.ok(!/scroll-snap-stop:always/.test(src), 'fast flicks must not stop at every item');
  assert.ok(!/behavior: 'smooth'/.test(src), 'taps use the quick animation');
});

test('sticky portions: wired in index.html, only trusted typing is remembered, per teacher+class+day', () => {
  const sp = readFileSync(new URL('../legacy/js/daily-sticky-portions.js', import.meta.url), 'utf8');
  assert.match(html, /daily-sticky-portions\.js/);
  for (const id of ['newTopicToday','newPagesCount','oldTopicToday','oldPagesCount','recitationTopicToday','recitationPagesCount']) assert.ok(sp.includes("'" + id + "'"));
  assert.ok(!/TopicRecited/.test(sp.replace(/\/\*[\s\S]*?\*\//g, '')), 'what was actually recited stays per student');
  assert.match(sp, /ev\.isTrusted/);
  assert.match(sp, /Africa\/Cairo/);
  assert.match(sp, /_dailyTypeSaved/);
});
