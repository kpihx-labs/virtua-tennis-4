import core from '../config/core.json' with { type: 'json' };
import rules from '../config/rules.json' with { type: 'json' };
import courts from '../config/courts.json' with { type: 'json' };
import controls from '../config/controls.json' with { type: 'json' };
import display from '../config/display.json' with { type: 'json' };
import i18n from '../config/i18n.json' with { type: 'json' };

export const defaults = { core, rules, courts, controls, display, i18n };
export const shots = ['flat', 'topspin', 'slice', 'lob'];
export const actions = [...shots, 'charge', 'pause', 'next'];
export const directions = ['up', 'down', 'left', 'right'];

function check(value, path, expected) {
  if (!value) throw new Error(`${path}: ${expected}`);
}
const object = (value, path) => check(value && typeof value === 'object' && !Array.isArray(value), path, 'expected object');
const array = (value, path) => check(Array.isArray(value) && value.length, path, 'expected nonempty array');
const string = (value, path) => check(typeof value === 'string' && value.trim(), path, 'expected nonempty string');
const boolean = (value, path) => check(typeof value === 'boolean', path, 'expected boolean');
const color = (value, path) => check(/^#[0-9a-f]{6}$/i.test(value), path, 'expected #RRGGBB');
function range(value, path, min, max, integer = false) {
  check(Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value)),
    path, `expected ${integer ? 'integer' : 'number'} from ${min} to ${max}`);
}
function fields(value, path, schema) {
  object(value, path);
  for (const [key, validate] of Object.entries(schema)) validate(value[key], `${path}.${key}`);
}
const bounded = (...limits) => (value, path) => range(value, path, ...limits);
function unique(items, path) {
  check(new Set(items).size === items.length, path, 'duplicate values');
}
const unit = bounded(0, 1);

export function validate(data) {
  for (const key of Object.keys(defaults)) {
    object(data[key], key);
    check(data[key].schemaVersion === 1, `${key}.schemaVersion`, 'expected version 1');
  }
  const { core, rules, courts, controls, display, i18n } = data;
  check(core.mode === 'webgl-simulation', 'core.mode', 'expected webgl-simulation');
  fields(core.simulation, 'core.simulation', { fixedStepHz: bounded(60, 240, true), seed: bounded(1, 0xffffffff, true) });
  fields(core.streamAdapter, 'core.streamAdapter', { enabled: boolean, assetRoot: string, url: string });
  check(/^https:\/\/[^\s]+$/.test(core.streamAdapter.url), 'core.streamAdapter.url', 'expected HTTPS URL');
  fields(rules.match, 'rules.match', {
    setsToWin: bounded(1, 9, true), gamesPerSet: bounded(1, 12, true),
    tiebreakAt: bounded(1, 24, true), tiebreakPoints: bounded(2, 30, true), winByTwo: boolean, firstServer: bounded(0, 1, true),
  });
  check(rules.match.tiebreakAt >= rules.match.gamesPerSet, 'rules.match.tiebreakAt', 'must be at least gamesPerSet');
  fields(rules.scoring, 'rules.scoring', { pointLabels: array, serveAlternation: string, serveFaultsAllowed: bounded(1, 5, true) });
  check(rules.scoring.pointLabels.length === 5, 'rules.scoring.pointLabels', 'expected five labels');
  rules.scoring.pointLabels.forEach((value, i) => string(value, `rules.scoring.pointLabels[${i}]`));
  check(rules.scoring.serveAlternation === 'every-game', 'rules.scoring.serveAlternation', 'expected every-game');
  fields(rules.physics, 'rules.physics', {
    gravity: bounded(6, 14), ballRadius: bounded(0.02, 0.1), outTolerance: bounded(0, 0.2),
    playerSpeed: bounded(2, 15), reach: bounded(0.3, 3), maxContactHeight: bounded(1, 4), runout: bounded(1, 6),
    serveTime: bounded(0.78, 1.6), serveHeight: bounded(1.7, 3), serveAim: bounded(0, 5),
    aiSpeed: bounded(1, 12), aiReaction: bounded(0, 1), aiError: bounded(0, 2),
    shotTime: (value, path) => fields(value, path, Object.fromEntries(shots.map(key => [key, bounded(0.86, 2.5)]))),
  });
  fields(rules.stamina, 'rules.stamina', { enabled: boolean, drainPerSwing: unit, regenPerSecond: unit });

  array(courts.courts, 'courts.courts');
  for (const [i, court] of courts.courts.entries()) {
    const path = `courts.courts[${i}]`;
    fields(court, path, {
      id: string, surface: string, name: string, length: bounded(15, 36), widthSingles: bounded(5, 14), widthDoubles: bounded(6, 16),
      serviceLine: bounded(3, 10), netHeight: bounded(0.65, 1.3), traction: bounded(0.5, 1.5),
      bounce: (value, key) => fields(value, key, { restitution: bounded(0.45, 0.95), friction: bounded(0.45, 1) }),
      colors: (value, key) => fields(value, key, Object.fromEntries(['playing', 'out', 'line', 'wall', 'accent', 'stands'].map(k => [k, color]))),
    });
    check(court.widthDoubles >= court.widthSingles, `${path}.widthDoubles`, 'must cover singles width');
    check(court.serviceLine < court.length / 2, `${path}.serviceLine`, 'must fall inside the court');
    check(['clay', 'grass', 'hard'].includes(court.surface), `${path}.surface`, 'expected clay, grass or hard');
  }
  unique(courts.courts.map(court => court.id), 'courts.courts.id');
  check(courts.courts.some(court => court.id === courts.defaultCourt), 'courts.defaultCourt', 'unknown court ID');

  check(controls.conflictPolicy === 'fail-fast', 'controls.conflictPolicy', 'expected fail-fast');
  check(Array.isArray(controls.players) && controls.players.length === 1, 'controls.players', 'expected one human player');
  const player = controls.players[0];
  fields(player, 'controls.players[0]', {
    index: bounded(0, 0, true),
    keyboard: (value, path) => {
      const keys = [...directions, ...actions];
      fields(value, path, Object.fromEntries(keys.map(key => [key, string])));
      unique(keys.map(key => value[key]), path);
    },
    gamepad: (value, path) => fields(value, path, {
      deadzone: bounded(0, 0.75),
      axisMap: (axes, key) => {
        fields(axes, key, { x: bounded(0, 31, true), y: bounded(0, 31, true) });
        unique([axes.x, axes.y], key);
      },
      buttonMap: (buttons, key) => {
        fields(buttons, key, Object.fromEntries(actions.map(action => [action, bounded(0, 63, true)])));
        unique(actions.map(action => buttons[action]), key);
      },
    }),
    touch: (value, path) => {
      fields(value, path, { enabled: boolean, shots: array });
      unique(value.shots, `${path}.shots`);
      check(value.shots.every(action => [...shots, 'charge'].includes(action)), `${path}.shots`, 'unknown touch action');
      check(!value.enabled || value.shots.some(action => shots.includes(action)), `${path}.shots`, 'include a shot when touch is enabled');
    },
    swingCalibration: (value, path) => fields(value, path, {
      chargeWindowMs: bounded(100, 2500), timingToleranceMs: bounded(40, 1000),
    }),
  });
  fields(display.canvas, 'display.canvas', {
    aspectRatio: (value, path) => check(/^[1-9][0-9]?:[1-9][0-9]?$/.test(value), path, 'expected W:H'),
    pixelRatioCap: bounded(0.5, 3), antialias: boolean,
    fullscreen: (value, path) => fields(value, path, { enabled: boolean }),
  });
  fields(display.camera, 'display.camera', {
    fovDegrees: bounded(25, 80), height: bounded(6, 30), distance: bounded(14, 50),
    targetZ: bounded(-12, 8), followBall: boolean, smoothing: bounded(0.01, 1),
  });
  fields(display.hud, 'display.hud', { showScore: boolean, showStamina: boolean, showControls: boolean });
  fields(display.scene, 'display.scene', {
    sky: color, fog: color, sun: color, ambient: color, ball: color, shadow: boolean, crowd: boolean,
    grain: unit, lightIntensity: bounded(0.1, 8),
    kits: (value, path) => {
      check(Array.isArray(value) && value.length === 2, path, 'expected two kit colors');
      value.forEach((kit, i) => color(kit, `${path}[${i}]`));
    },
  });
  fields(display.theme, 'display.theme', {
    tokens: (value, path) => fields(value, path,
      Object.fromEntries(['background', 'panel', 'border', 'ink', 'muted', 'accent'].map(key => [key, color]))),
  });
  fields(display.sound, 'display.sound', { enabled: boolean, volume: unit });

  fields(i18n, 'i18n', { canonicalLanguage: string, fallbackChain: array, catalogs: object });
  for (const lang of [i18n.canonicalLanguage, ...i18n.fallbackChain]) {
    check(Object.hasOwn(i18n.catalogs, lang), 'i18n.catalogs', `unknown locale ${lang}`);
  }
  for (const [lang, catalog] of Object.entries(i18n.catalogs)) {
    object(catalog, `i18n.catalogs.${lang}`);
    for (const [key, value] of Object.entries(catalog)) string(value, `i18n.catalogs.${lang}.${key}`);
  }
  for (const key of Object.keys(defaults.i18n.catalogs.en)) {
    check(Object.hasOwn(i18n.catalogs[i18n.canonicalLanguage], key), 'i18n.canonicalLanguage', `missing ${key}`);
  }
  return data;
}

export async function fetchConfig(base = import.meta.env?.BASE_URL ?? './') {
  const documents = await Promise.all(Object.keys(defaults).map(async key => {
    const response = await fetch(`${base}config/${key}.json`);
    if (!response.ok) throw new Error(`config/${key}.json: HTTP ${response.status}`);
    return [key, await response.json()];
  }));
  return validate(Object.fromEntries(documents));
}
