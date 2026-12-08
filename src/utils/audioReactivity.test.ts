import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAudioMetrics, synthesizeSpeechBins } from './audioReactivity';

test('computeAudioMetrics returns calm idle baseline on zero frequency bins', () => {
  const silent = new Uint8Array(32);
  const metrics = computeAudioMetrics(silent, 'idle');

  assert.equal(metrics.energy, 0);
  assert.equal(metrics.bass, 0);
  assert.equal(metrics.ringScale, 1);
  assert.equal(metrics.rotationSpeedMultiplier, 0.45);
});

test('computeAudioMetrics increases SVG ring scale and rotation speed under strong audio energy', () => {
  const loud = new Uint8Array(32).fill(220);
  const metrics = computeAudioMetrics(loud, 'listening');

  assert.ok(metrics.energy > 0.8);
  assert.ok(metrics.bass > 0.8);
  assert.ok(metrics.ringScale > 1.1 && metrics.ringScale <= 1.16);
  assert.ok(metrics.rotationSpeedMultiplier > 3.5 && metrics.rotationSpeedMultiplier <= 5.2);
});

test('computeAudioMetrics accelerates spin during processing mode even without mic input', () => {
  const quiet = new Uint8Array(32);
  const idle = computeAudioMetrics(quiet, 'idle');
  const processing = computeAudioMetrics(quiet, 'processing');

  assert.ok(processing.rotationSpeedMultiplier > idle.rotationSpeedMultiplier * 4);
  assert.ok(processing.ringScale > idle.ringScale);
});

test('synthesizeSpeechBins generates bounded non-zero spectrum for speaking cadence', () => {
  const bins = synthesizeSpeechBins(32, 1.25, 0.75);
  assert.equal(bins.length, 32);
  let sum = 0;
  for (let i = 0; i < bins.length; i++) {
    assert.ok(bins[i] >= 0 && bins[i] <= 255);
    sum += bins[i];
  }
  assert.ok(sum > 400);
});
