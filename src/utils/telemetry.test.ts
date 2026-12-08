import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_SIMULATED_TELEMETRY,
  clampPercent,
  stepSimulatedTelemetry,
  normalizeBridgeTelemetry,
} from './telemetry';

test('clampPercent clamps out-of-range and invalid numbers safely', () => {
  assert.equal(clampPercent(120), 100);
  assert.equal(clampPercent(-5), 0);
  assert.equal(clampPercent(Number.NaN), 0);
  assert.equal(clampPercent(42.36), 42.4);
});

test('stepSimulatedTelemetry keeps all metrics bounded smoothly across ticks', () => {
  let state = INITIAL_SIMULATED_TELEMETRY;
  for (let tick = 1; tick <= 60; tick++) {
    state = stepSimulatedTelemetry(state, tick);
    assert.ok(state.cpu >= 0 && state.cpu <= 100);
    assert.ok(state.ram >= 0 && state.ram <= 100);
    assert.ok(state.battery >= 0 && state.battery <= 100);
    assert.ok(state.disk >= 0 && state.disk <= 100);
  }
});

test('normalizeBridgeTelemetry parses alternate Windows bridge field names', () => {
  const normalized = normalizeBridgeTelemetry({
    cpu_percent: 37.8,
    memory_percent: 64.2,
    battery_percent: 91,
    disk_percent: 58.1,
    plugged: true,
  });

  assert.deepEqual(normalized, {
    cpu: 38,
    ram: 64,
    battery: 91,
    disk: 58,
    isCharging: true,
    uptime: undefined,
  });

  assert.equal(normalizeBridgeTelemetry(null), null);
  assert.equal(normalizeBridgeTelemetry({ unrelated: 'value' }), null);
});
