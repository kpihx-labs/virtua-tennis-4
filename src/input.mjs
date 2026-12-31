import { actions, directions, shots } from './config.mjs';

export const arrows = { up: '↑', down: '↓', left: '←', right: '→' };
export function keyLabel(code) {
  return code.startsWith('Arrow') ? arrows[code.slice(5).toLowerCase()] ?? code :
    code.replace(/^Key(?=[A-Z]$)|^Digit(?=[0-9]$)/, '');
}

export class Input {
  constructor(config, dialog) {
    this.config = config;
    this.keys = new Set();
    this.pointers = new Map();
    this.edges = new Set();
    this.padActions = new Set();
    const byKey = new Map(Object.entries(config.keyboard).map(([action, key]) => [key, action]));
    window.addEventListener('keydown', event => {
      const action = byKey.get(event.code);
      if (!action || dialog.open || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest?.('select, input, textarea, [contenteditable]') ||
        (['Enter', 'Space'].includes(event.code) && event.target.closest?.('a, button'))) return;
      event.preventDefault();
      if (!event.repeat) this.press(action);
      this.keys.add(action);
    });
    window.addEventListener('keyup', event => this.keys.delete(byKey.get(event.code)));
    window.addEventListener('blur', () => this.clear());
  }

  press(action) {
    if (actions.includes(action) && action !== 'charge') this.edges.add(action);
  }

  touch(button, action) {
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, action);
      this.press(action);
    });
    const release = event => this.pointers.delete(event.pointerId);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(event, release);
    button.addEventListener('click', event => {
      if (event.detail === 0) this.press(action);
    });
  }

  held(action) {
    return this.keys.has(action) || [...this.pointers.values()].includes(action);
  }

  take(action) {
    return this.edges.delete(action);
  }

  clear() {
    this.keys.clear();
    this.pointers.clear();
    this.edges.clear();
  }

  poll() {
    const { gamepad } = this.config;
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(item => item?.connected);
    const pressed = new Set();
    for (const action of actions) {
      if (pad?.buttons[gamepad.buttonMap[action]]?.pressed) {
        pressed.add(action);
        if (!this.padActions.has(action)) this.press(action);
      }
    }
    this.padActions = pressed;
    const axis = name => {
      const value = pad?.axes[gamepad.axisMap[name]] ?? 0;
      const magnitude = Math.abs(value);
      return magnitude <= gamepad.deadzone ? 0 : Math.sign(value) * (magnitude - gamepad.deadzone) / (1 - gamepad.deadzone);
    };
    const [up, down, left, right] = directions;
    return {
      x: (Number(this.held(right)) - Number(this.held(left))) || axis('x'),
      z: (Number(this.held(down)) - Number(this.held(up))) || axis('y'),
      charge: this.held('charge') || pressed.has('charge'),
    };
  }

  shot() {
    const action = shots.find(shot => this.edges.has(shot));
    shots.forEach(shot => this.edges.delete(shot));
    return action;
  }
}
