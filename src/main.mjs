import { directions, fetchConfig, shots } from './config.mjs';
import { arrows, Input, keyLabel } from './input.mjs';
import { CourtView } from './court.mjs';
import { Match, pointText } from './match.mjs';

const $ = id => document.getElementById(id);
const selectAll = selector => [...document.querySelectorAll(selector)];
const text = (tag, value, className) => {
  const element = document.createElement(tag);
  element.textContent = value;
  if (className) element.className = className;
  return element;
};
const setText = (element, value) => {
  if (element.textContent !== value) element.textContent = value;
};

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem('baseline.settings.v1')) ?? {};
  } catch {
    return {};
  }
}

function persist(settings) {
  try {
    localStorage.setItem('baseline.settings.v1', JSON.stringify(settings));
  } catch {
    // The match also runs in contexts with browser storage disabled.
  }
}

function pointAudio(context, event, volume) {
  if (context.state !== 'running' || !['hit', 'bounce', 'fault', 'point'].includes(event)) return;
  const data = context.createBuffer(1, Math.ceil(context.sampleRate * 0.1), context.sampleRate);
  const buffer = data.getChannelData(0);
  const frequency = { hit: 325, bounce: 117, fault: 88, point: 450 }[event];
  for (let i = 0; i < buffer.length; i++) {
    const time = i / context.sampleRate;
    buffer[i] = (Math.sin(time * frequency * Math.PI * 2) * 0.55 + (Math.random() * 2 - 1) * 0.38) * Math.exp(-time * 58);
  }
  const node = context.createBufferSource();
  const level = context.createGain();
  level.gain.value = volume;
  node.buffer = data;
  node.connect(level).connect(context.destination);
  node.start();
}

async function start() {
  const config = await fetchConfig();
  const { core, rules, display, courts, i18n } = config;
  const settings = loadSettings();
  const preferred = navigator.language.split('-')[0];
  const findCourt = id => courts.courts.find(court => court.id === id);
  const browserLocale = Object.hasOwn(i18n.catalogs, preferred) ? preferred : i18n.canonicalLanguage;
  let language = Object.hasOwn(i18n.catalogs, settings.language) ? settings.language : browserLocale;
  let court = findCourt(settings.court) ?? findCourt(courts.defaultCourt);
  let sound = display.sound.enabled && (settings.sound ?? true) === true;
  let audio;
  const t = key => {
    for (const locale of [language, ...i18n.fallbackChain, i18n.canonicalLanguage]) {
      if (Object.hasOwn(i18n.catalogs[locale], key)) return i18n.catalogs[locale][key];
    }
    return key;
  };
  const save = () => persist({ language, court: court.id, sound });
  for (const [key, value] of Object.entries(display.theme.tokens)) {
    if (['background', 'panel', 'border', 'ink', 'muted', 'accent'].includes(key)) {
      document.documentElement.style.setProperty(`--${key}`, value);
    }
  }
  $('stage').style.setProperty('--aspect', display.canvas.aspectRatio.replace(':', '/'));
  $('fullscreen').hidden = !display.canvas.fullscreen.enabled || !document.fullscreenEnabled;
  $('sound').hidden = !display.sound.enabled;
  $('score').hidden = !display.hud.showScore;
  $('stamina-block').hidden = !display.hud.showStamina || !rules.stamina.enabled;
  $('shortcuts').hidden = !display.hud.showControls;
  $('stream').hidden = !core.streamAdapter.enabled;
  if (core.streamAdapter.enabled) $('stream').href = core.streamAdapter.url;
  $('touch').hidden = !config.controls.players[0].touch.enabled;

  const control = config.controls.players[0];
  const input = new Input(control, $('controls'));
  const view = new CourtView($('court'), display);
  const scoreRows = [0, 1].map(() => {
    const tr = document.createElement('tr');
    const cells = Array.from({ length: 4 }, () => text('td', ''));
    const label = text('span', '');
    cells[0].append(text('span', '', 'serve-dot'), label);
    tr.append(...cells);
    $('score-rows').append(tr);
    return { tr, cells, label };
  });

  function unlockSound() {
    if (!sound || !window.AudioContext) return;
    audio ??= new AudioContext();
    audio.resume().catch(() => {});
  }
  window.addEventListener('pointerdown', unlockSound);
  window.addEventListener('keydown', unlockSound);
  $('sound').addEventListener('click', () => {
    sound = !sound;
    unlockSound();
    save();
    translate();
  });
  $('fullscreen').addEventListener('click', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('stage').requestFullscreen().catch(() => {});
  });

  let match;
  let paused = false;
  let started = false;
  let previous;
  let lastSerial;
  let accumulator = 0;
  let lastTime = performance.now();

  function reset(newCourt = court) {
    court = newCourt;
    match = new Match(config, court);
    paused = false;
    started = false;
    accumulator = 0;
    previous = structuredClone(match.state);
    lastSerial = match.state.serial;
    input.clear();
    view.setCourt(court, core.simulation.seed, rules.physics.ballRadius);
    $('stage').style.setProperty('--court-accent', court.colors.accent);
    $('stage').dataset.court = court.id;
    save();
    translate();
    update();
  }

  function runAction() {
    if (paused) {
      paused = false;
      $('court').focus();
    }
    else if (!started) {
      started = true;
      $('court').focus();
    } else {
      switch (match.state.phase) {
        case 'ready':
          if (match.state.score.server === 0) input.press('flat');
          else paused = true;
          break;
        case 'fault':
        case 'point':
          match.advance();
          previous = structuredClone(match.state);
          $('court').focus();
          break;
        case 'ended':
          reset();
          break;
        default:
          paused = true;
      }
    }
    unlockSound();
    update();
    if (paused) $('overlay-action').focus();
  }

  for (const id of ['stage-action', 'main-action', 'overlay-action']) $(id).addEventListener('click', runAction);
  $('reset').addEventListener('click', () => reset());
  for (const id of ['help', 'footer-help']) {
    $(id).addEventListener('click', () => {
      input.clear();
      if (started && ['toss', 'rally', 'ready'].includes(match.state.phase)) paused = true;
      $('controls').showModal();
      update();
    });
  }
  $('controls').addEventListener('close', () => input.clear());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && started && ['toss', 'rally'].includes(match.state.phase)) {
      paused = true;
      input.clear();
      update();
    }
  });
  $('language').append(...Object.keys(i18n.catalogs).map(lang => {
    const option = text('option', lang.toUpperCase());
    option.value = lang;
    return option;
  }));
  $('language').value = language;
  $('language').addEventListener('change', () => {
    language = $('language').value;
    save();
    translate();
    update();
  });

  function buildSurfaces() {
    if (!$('surface-list').children.length) {
      for (const option of courts.courts) {
        const button = text('button', '', 'surface');
        button.type = 'button';
        button.dataset.court = option.id;
        button.addEventListener('click', () => {
          if (court.id !== option.id) reset(option);
        });
        const swatch = text('span', '', 'surface-thumb');
        swatch.style.setProperty('--swatch', option.colors.playing);
        const description = text('span', '');
        description.append(text('strong', ''), text('small', ''));
        button.append(swatch, description, text('span', '', 'selection'));
        $('surface-list').append(button);
      }
    }
    for (const button of $('surface-list').children) {
      const option = findCourt(button.dataset.court);
      button.setAttribute('aria-pressed', court.id === option.id);
      setText(button.querySelector('strong'), t(option.surface));
      setText(button.querySelector('small'), t(`surface.${option.surface}.detail`));
    }
  }

  function buildTouch() {
    const directionButtons = text('div', '', 'touch-move');
    const shotButtons = text('div', '', 'touch-shots');
    for (const action of [...directions, ...control.touch.shots]) {
      const direction = directions.includes(action);
      const button = text('button', direction ? arrows[action] : t(`controls.${action}`));
      button.type = 'button';
      button.dataset.input = action;
      if (direction) {
        button.style.gridArea = action;
        button.setAttribute('aria-label', t(`touch.${action}`));
      }
      input.touch(button, action);
      (direction ? directionButtons : shotButtons).append(button);
    }
    $('touch').replaceChildren(directionButtons, shotButtons);
  }

  function translate() {
    document.documentElement.lang = language;
    document.title = t('app.title');
    selectAll('[data-text]').forEach(element => setText(element, t(element.dataset.text)));
    setText($('sound'), t(sound ? 'sound.on' : 'sound.off'));
    $('sound').setAttribute('aria-pressed', sound);
    setText($('venue'), court.name);
    setText($('venue-surface'), t(court.surface));
    setText($('match-format'), `${rules.match.setsToWin} × ${rules.match.gamesPerSet}`);
    $('match-format').title = `${t('format.sets')} · ${t('format.games')}`;
    scoreRows.forEach((row, i) => setText(row.label, t(i === 0 ? 'player.you' : 'player.cpu')));
    setText($('movement-keys'), directions.map(action => keyLabel(control.keyboard[action])).join(' '));
    setText($('charge-key'), keyLabel(control.keyboard.charge));
    $('shot-shortcuts').replaceChildren(...shots.map(shot => {
      const wrapper = text('span', '');
      wrapper.append(text('kbd', keyLabel(control.keyboard[shot])), text('span', t(`controls.${shot}`)));
      return wrapper;
    }));
    $('help-bindings').replaceChildren(...[...shots, 'charge', 'pause', 'next'].flatMap(action => [
      text('dt', t(`controls.${action}`)), text('dd', `${keyLabel(control.keyboard[action])} / #${control.gamepad.buttonMap[action]}`),
    ]));
    buildSurfaces();
    buildTouch();
  }

  function update() {
    const s = match.state;
    const stage = $('stage');
    const phase = paused ? 'paused' : s.phase;
    if (stage.dataset.phase !== phase) stage.dataset.phase = phase;
    const hint = phase === 'ready' ? ((s.score.server && started) ? 'ai' : 'ready') :
      (phase === 'toss' ? (s.score.server ? 'ai' : 'ready') : phase === 'rally' ? 'active' : phase === 'ended' ? 'end' : phase);
    setText($('phase'), t(`prompt.${hint}`) + (s.score.tie ? ` · ${t('prompt.tiebreak')}` : ''));
    const pendingDecision = ['point', 'fault', 'ended'].includes(phase);
    $('overlay').hidden = !paused && !pendingDecision;
    const reason = pendingDecision && s.decision ? t(`prompt.${s.decision}`) : '';
    const winner = s.pointWinner === 0 ? t('player.you') : t('player.cpu');
    setText($('overlay-kicker'), (phase === 'point' || phase === 'ended') ? winner : reason);
    setText($('overlay-title'), phase === 'fault' && s.decision === 'let' ? t('prompt.let') : t(`prompt.${hint}`));
    const action = paused ? 'resume' : !started ? 'start' :
      phase === 'ended' ? 'restart' : pendingDecision ? 'next' : phase === 'ready' && !s.score.server ? 'serve' : 'pause';
    setText($('main-action'), t(action));
    setText($('stage-action'), t(action));
    $('stage-action').hidden = !$('overlay').hidden;
    setText($('overlay-action'), t(action));
    $('rally-stat').hidden = s.rally < 2;
    setText($('rally-stat'), `${s.rally} ×`);
    for (const [i, row] of scoreRows.entries()) {
      const server = i === (phase === 'point' || phase === 'ended' ? s.pointServer : s.score.server);
      if (row.tr.dataset.server !== String(server)) row.tr.dataset.server = server;
      setText(row.cells[1], String(s.score.sets[i]));
      setText(row.cells[2], String(s.score.games[i]));
      setText(row.cells[3], pointText(s.score, rules.scoring.pointLabels, i));
    }
    $('power').value = s.power;
    $('stamina').value = s.players[0].stamina;
    setText($('power-number'), `${Math.round(s.power * 100)}%`);
  }

  function frame(now) {
    const time = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    const axis = input.poll();
    const phase = match.state.phase;
    if ($('controls').open) input.clear();
    else if (input.take('pause') && started && ['ready', 'toss', 'rally'].includes(phase)) {
      paused = !paused;
      update();
      $(paused ? 'overlay-action' : 'court').focus();
    }
    if (input.take('next') && ['ready', 'point', 'fault', 'ended'].includes(phase)) runAction();
    if (!started && shots.some(shot => input.edges.has(shot))) started = true;
    if (!paused && started && ['ready', 'toss', 'rally'].includes(match.state.phase)) {
      accumulator += time;
      while (accumulator >= match.dt) {
        previous = {
          ball: { ...match.state.ball },
          players: match.state.players.map(player => ({ x: player.x, z: player.z })),
        };
        match.step({ ...axis, shot: input.shot() });
        accumulator -= match.dt;
      }
    } else {
      accumulator = 0;
      input.shot();
    }
    if (match.state.serial !== lastSerial) {
      lastSerial = match.state.serial;
      if (audio && sound) pointAudio(audio, match.state.event, display.sound.volume);
      if (['point', 'fault', 'ended'].includes(match.state.phase) && document.activeElement === $('court')) {
        $('overlay-action').focus();
      }
    }
    const frozen = paused || !started || !['ready', 'toss', 'rally'].includes(match.state.phase);
    const alpha = frozen ? 1 : accumulator / match.dt;
    update();
    view.render(match.state, match.dt, alpha, previous, frozen);
    requestAnimationFrame(frame);
  }

  $('match').hidden = false;
  reset();
  requestAnimationFrame(frame);
}

start().catch(error => {
  $('match').hidden = true;
  $('error').hidden = false;
  setText($('error-details'), error instanceof Error ? error.message : String(error));
});
