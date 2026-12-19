// Keyboard + mouse input. Discrete presses are queued for the state machine;
// held keys and the pointer feed the flight model each frame.

import { clamp } from './flight.js';

const GAME_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyM', 'KeyR', 'KeyT',
  'Enter', 'Escape', 'Digit1', 'Digit2', 'Digit3', 'ShiftLeft', 'ShiftRight',
  'ControlLeft', 'ControlRight',
]);

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    pressed: new Set(),
    mouse: { x: 640, y: 400, down: false, inside: false },
    mouseSteer: false,
    anyInteraction: false,
  };

  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (!event.repeat) input.pressed.add(event.code);
    input.keys.add(event.code);
    input.anyInteraction = true;
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.code);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.mouse.down = false;
  });

  function pointerPos(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 800,
    };
  }
  canvas.addEventListener('pointermove', (event) => {
    const pos = pointerPos(event);
    input.mouse.x = pos.x;
    input.mouse.y = pos.y;
    input.mouse.inside = true;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const pos = pointerPos(event);
    input.mouse.x = pos.x;
    input.mouse.y = pos.y;
    input.mouse.down = true;
    input.anyInteraction = true;
    canvas.focus();
  });
  window.addEventListener('pointerup', () => {
    input.mouse.down = false;
  });
  canvas.addEventListener('pointerleave', () => {
    input.mouse.inside = false;
  });

  input.consumePressed = function consumePressed() {
    const out = new Set(input.pressed);
    input.pressed.clear();
    return out;
  };

  // Translate held keys / pointer into flight controls.
  input.control = function control() {
    const k = input.keys;
    let pitchInput = 0;
    let bankInput = 0;
    let throttleDelta = 0;

    if (k.has('ArrowUp')) pitchInput += 1;
    if (k.has('ArrowDown')) pitchInput -= 1;
    if (k.has('ArrowLeft') || k.has('KeyA')) bankInput -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) bankInput += 1;
    if (k.has('KeyW') || k.has('ShiftLeft') || k.has('ShiftRight')) throttleDelta += 1;
    if (k.has('KeyS') || k.has('ControlLeft') || k.has('ControlRight')) throttleDelta -= 1;

    if (input.mouseSteer && input.mouse.inside) {
      const dx = (input.mouse.x - 640) / 420;
      const dy = (400 - input.mouse.y) / 300;
      if (Math.abs(dx) > 0.08) bankInput = clamp(dx, -1, 1);
      if (Math.abs(dy) > 0.08) pitchInput = clamp(dy, -1, 1);
    }

    return {
      pitchInput: clamp(pitchInput, -1, 1),
      bankInput: clamp(bankInput, -1, 1),
      throttleDelta,
      boost: input.mouse.down || k.has('Space'),
    };
  };

  return input;
}
