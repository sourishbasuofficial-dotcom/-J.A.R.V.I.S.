import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseJarvisResponse,
  isDestructiveAction,
  formatActionSummary,
} from './jarvisParser';

test('parseJarvisResponse extracts single ACTION block and strips it from spoken text', () => {
  const raw =
    'Right away, Sir. Launching Visual Studio Code now. [ACTION: {"cmd": "open_app", "target": "vscode"}]';
  const parsed = parseJarvisResponse(raw);

  assert.equal(parsed.actions.length, 1);
  assert.deepEqual(parsed.actions[0], { cmd: 'open_app', target: 'vscode' });
  assert.equal(parsed.displayText, 'Right away, Sir. Launching Visual Studio Code now.');
  assert.equal(parsed.spokenText, 'Right away, Sir. Launching Visual Studio Code now.');
  assert.equal(parsed.parseErrors.length, 0);
});

test('parseJarvisResponse extracts multiple ACTION blocks including numeric values', () => {
  const raw =
    'Adjusting workstation audio and opening Spotify, Rik.\n[ACTION: {"cmd": "set_volume", "target": "system", "value": 50}]\n[ACTION: {"cmd": "open_app", "target": "spotify"}]';
  const parsed = parseJarvisResponse(raw);

  assert.equal(parsed.actions.length, 2);
  assert.equal(parsed.actions[0].cmd, 'set_volume');
  assert.equal(parsed.actions[0].value, 50);
  assert.equal(parsed.actions[1].cmd, 'open_app');
  assert.equal(parsed.actions[1].target, 'spotify');
  assert.equal(parsed.displayText, 'Adjusting workstation audio and opening Spotify, Rik.');
});

test('parseJarvisResponse handles nested JSON args and escaped quotes gracefully', () => {
  const raw =
    'Searching YouTube for your track, Sir. [ACTION: {"cmd": "search_youtube", "target": "AC/DC \\"Shoot to Thrill\\"", "args": {"autoplay": true}}]';
  const parsed = parseJarvisResponse(raw);

  assert.equal(parsed.actions.length, 1);
  assert.equal(parsed.actions[0].cmd, 'search_youtube');
  assert.equal(parsed.actions[0].target, 'AC/DC "Shoot to Thrill"');
  assert.deepEqual(parsed.actions[0].args, { autoplay: true });
});

test('parseJarvisResponse reports malformed JSON without crashing', () => {
  const raw = 'Attempting command, Sir. [ACTION: {bad json}]';
  const parsed = parseJarvisResponse(raw);

  assert.equal(parsed.actions.length, 0);
  assert.equal(parsed.parseErrors.length, 1);
  assert.ok(parsed.displayText.includes('Attempting command'));
});

test('isDestructiveAction accurately flags sensitive workstation commands', () => {
  assert.equal(isDestructiveAction({ cmd: 'lock_pc', target: 'workstation' }), true);
  assert.equal(isDestructiveAction({ cmd: 'shutdown_pc', target: 'workstation' }), true);
  assert.equal(isDestructiveAction({ cmd: 'restart', target: 'workstation' }), true);
  assert.equal(isDestructiveAction({ cmd: 'run_command', target: 'shutdown /s /t 0' }), true);
  assert.equal(isDestructiveAction({ cmd: 'open_app', target: 'vscode' }), false);
  assert.equal(isDestructiveAction({ cmd: 'set_volume', target: 'system', value: 40 }), false);
});

test('formatActionSummary produces clean human-readable labels', () => {
  assert.equal(formatActionSummary({ cmd: 'open_app', target: 'vscode' }), 'Launch VSCODE');
  assert.equal(formatActionSummary({ cmd: 'set_volume', target: 'system', value: 50 }), 'Set Volume to 50%');
  assert.equal(formatActionSummary({ cmd: 'lock_pc', target: 'workstation' }), 'Lock Windows Workstation');
});
