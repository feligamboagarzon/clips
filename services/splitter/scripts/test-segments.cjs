// Pure unit test for computeSegments — no ffmpeg, no network.
// Run after building (or after a targeted compile of src/types.ts + src/segments.ts):
//   node scripts/test-segments.cjs
const assert = require("assert");
const { computeSegments } = require("../lib/segments");

const OPTS = { minClip: 2.0, maxGapMerge: 0.4, sceneScoreStrong: 0.4 };
let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("  ✓", name);
}

// 1. Separators: black + silence gaps define the clips; padding is trimmed.
check("separators: black/silence gaps split and trim", () => {
  const signals = {
    sceneCuts: [],
    blackIntervals: [[10, 10.5], [20, 20.5]],
    silenceIntervals: [[10, 10.6]], // overlaps first black → merges to [10, 10.6]
  };
  const r = computeSegments(signals, 30, OPTS);
  assert.strictEqual(r.strategy, "separators");
  assert.deepStrictEqual(r.segments, [
    { start: 0, end: 10 },
    { start: 10.6, end: 20 },
    { start: 20.5, end: 30 },
  ]);
});

// 2. Scene fallback: no separators → split on scene cuts.
check("scene-cuts fallback", () => {
  const signals = {
    sceneCuts: [
      { time: 5, score: 0.6 },
      { time: 10, score: 0.7 },
      { time: 15, score: 0.5 },
    ],
    blackIntervals: [],
    silenceIntervals: [],
  };
  const r = computeSegments(signals, 20, OPTS);
  assert.strictEqual(r.strategy, "scene-cuts");
  assert.deepStrictEqual(r.segments, [
    { start: 0, end: 5 },
    { start: 5, end: 10 },
    { start: 10, end: 15 },
    { start: 15, end: 20 },
  ]);
});

// 3. minClip merges away too-close cuts (no slivers).
check("minClip merges close cuts", () => {
  const signals = {
    sceneCuts: [
      { time: 1, score: 0.6 },
      { time: 1.5, score: 0.6 },
      { time: 10, score: 0.6 },
    ],
    blackIntervals: [],
    silenceIntervals: [],
  };
  const r = computeSegments(signals, 20, OPTS);
  assert.strictEqual(r.strategy, "scene-cuts");
  assert.deepStrictEqual(r.segments, [
    { start: 0, end: 10 },
    { start: 10, end: 20 },
  ]);
});

// 4. Nothing to split on → whole source as one clip.
check("whole: no signals", () => {
  const r = computeSegments(
    { sceneCuts: [], blackIntervals: [], silenceIntervals: [] },
    10,
    OPTS
  );
  assert.strictEqual(r.strategy, "whole");
  assert.deepStrictEqual(r.segments, [{ start: 0, end: 10 }]);
});

// 5. A single short sliver between two gaps is dropped (not enough → whole).
check("sub-minClip middle sliver is dropped", () => {
  const signals = {
    sceneCuts: [],
    blackIntervals: [[5, 5.5], [6, 6.5]], // leaves only a 0.5s clip between them
    silenceIntervals: [],
  };
  const r = computeSegments(signals, 7, OPTS);
  // head [0,5] (5s) ok; middle [5.5,6] (0.5s) dropped; tail [6.5,7] (0.5s) dropped
  // → only 1 separator clip → falls through to "whole".
  assert.strictEqual(r.strategy, "whole");
});

console.log(`\n${passed} passed`);
