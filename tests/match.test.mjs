import assert from 'node:assert/strict';
import test from 'node:test';
import { defaults, validate } from '../src/config.mjs';
import { Match, pointText, scorePoint } from '../src/match.mjs';

const config = validate(defaults);
const court = config.courts.courts[0];
function until(match, condition, input = () => ({}), steps = 1500) {
  for (let i = 0; i < steps && !condition(match.state); i++) match.step(input(match.state, i));
  assert.ok(condition(match.state), `timed out in ${match.state.phase}`);
}

test('validation locates invalid dimensions, binding collisions and references', () => {
  for (const [edit, message] of [
    [c => { c.courts.courts[0].serviceLine = 80; }, /courts.courts\[0\].serviceLine/],
    [c => { c.courts.defaultCourt = 'absent'; }, /courts.defaultCourt/],
    [c => { c.controls.players[0].keyboard.flat = c.controls.players[0].keyboard.charge; }, /keyboard: duplicate/],
    [c => { c.controls.players[0].gamepad.axisMap.y = c.controls.players[0].gamepad.axisMap.x; }, /axisMap: duplicate/],
    [c => { c.rules.match.tiebreakAt = 1; }, /rules.match.tiebreakAt/],
    [c => { c.display.scene.kits = ['blue']; }, /display.scene.kits/],
    [c => { c.i18n.fallbackChain = ['missing']; }, /i18n.catalogs/],
  ]) {
    const changed = structuredClone(config);
    edit(changed);
    assert.throws(() => validate(changed), message);
  }
  const extended = structuredClone(config);
  extended.courts.courts[0].future = { fields: true };
  assert.equal(validate(extended), extended);
});

test('same fixed-step inputs reproduce the same state and finished point stays frozen', () => {
  const games = Array.from({ length: 2 }, () => new Match(config, court));
  for (const match of games) {
    for (let i = 0; i < 950; i++) match.step({ x: i < 17 ? 0.3 : 0, charge: i < 55, shot: i === 55 ? 'flat' : undefined });
    assert.equal(match.state.phase, 'point');
    assert.ok(match.state.rally >= 2);
    const saved = structuredClone(match.state);
    match.step({ x: 1, shot: 'flat' });
    assert.deepEqual(match.state, saved);
    assert.equal(saved.score.points.reduce((a, b) => a + b), 1);
  }
  assert.equal(JSON.stringify(games[0].state), JSON.stringify(games[1].state));
  games[0].advance();
  assert.equal(games[0].state.phase, 'ready');
});

test('surface coefficients control rebound and the human can return every shot type', () => {
  const rebounds = config.courts.courts.map(option => {
    const match = new Match(config, option);
    match.step({ shot: 'flat' });
    until(match, s => s.ball.bounces === 1);
    return match.state.ball.vy;
  });
  assert.equal(new Set(rebounds).size, 3);

  for (const shot of ['flat', 'topspin', 'slice', 'lob']) {
    const match = new Match(config, court);
    match.step({ shot: 'flat' });
    until(match, s => s.rally === 3, s => {
      if (s.ball.hitter !== 1) return {};
      const { ball, players: [player] } = s;
      const close = ball.z > 3.75;
      const targetZ = Math.max(8, Math.min(12.1, ball.z));
      return {
        x: close ? Math.max(-1, Math.min(1, (ball.x - player.x) * 2)) : 0,
        z: close ? Math.max(-1, Math.min(1, (targetZ - player.z) * 2)) : 0,
        shot: match.canHit(0) ? shot : undefined,
      };
    });
    assert.equal(match.state.players[0].gesture, shot);
    assert.equal(match.state.ball.hitter, 0);
  }
});

test('out serve is retried and a double fault awards the receiver a point', () => {
  const modified = structuredClone(config);
  modified.rules.physics.serveAim = 5;
  const match = new Match(modified, court);
  for (const phase of ['fault', 'point']) {
    match.step({ x: 1, shot: 'flat' });
    until(match, s => s.phase === phase);
    if (phase === 'fault') {
      assert.equal(match.state.faults, 1);
      assert.deepEqual(match.state.score.points, [0, 0]);
      match.advance();
    }
  }
  assert.equal(match.state.decision, 'double');
  assert.deepEqual(match.state.score.points, [0, 1]);
});

test('deuce, game rotation, tie-break rotation and the final set are deterministic', () => {
  const rules = structuredClone(config.rules);
  rules.match.gamesPerSet = rules.match.tiebreakAt = 1;
  const match = new Match({ ...config, rules }, court);
  const score = match.state.score;
  const point = player => scorePoint(score, player, rules);
  for (let i = 0; i < 3; i++) { point(0); point(1); }
  point(0);
  assert.equal(pointText(score, rules.scoring.pointLabels, 0), 'AD');
  point(1);
  assert.equal(pointText(score, rules.scoring.pointLabels, 0), '40');
  point(0); point(0);
  assert.deepEqual(score.games, [1, 0]);
  assert.equal(score.server, 1);
  for (let i = 0; i < 4; i++) point(1);
  assert.equal(score.tie, true);
  assert.equal(score.server, 0);
  point(0);
  assert.equal(score.server, 1);
  point(0);
  assert.equal(score.server, 1);
  point(0);
  assert.equal(score.server, 0);
  for (let i = 0; i < 4; i++) point(0);
  assert.equal(score.winner, 0);
  assert.deepEqual(score.history, [[2, 1]]);
});

test('a configured deciding point replaces advantage scoring', () => {
  const rules = structuredClone(config.rules);
  rules.match.winByTwo = false;
  const { state: { score } } = new Match({ ...config, rules }, court);
  for (let i = 0; i < 3; i++) {
    scorePoint(score, 0, rules);
    scorePoint(score, 1, rules);
  }
  scorePoint(score, 0, rules);
  assert.deepEqual(score.games, [1, 0]);
});
