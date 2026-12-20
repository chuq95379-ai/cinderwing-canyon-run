// input.js — keyboard and mouse together: WASD/arrows fly, SHIFT/CTRL work
// the throttle, the mouse steers gently toward where you point, and single
// keys toggle camera, gear, pause, sound and restart.
export function createInput(canvas, hooks) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, active: false, down: false };
  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    hooks.onKey?.(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); mouse.down = false; });
  canvas.addEventListener('mousemove', (e) => {
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = (e.clientY / innerHeight) * 2 - 1;
    mouse.active = true;
  });
  canvas.addEventListener('mousedown', () => { mouse.down = true; hooks.onPointer?.(); });
  addEventListener('mouseup', () => { mouse.down = false; });
  canvas.addEventListener('touchstart', (e) => { hooks.onPointer?.(); e.preventDefault(); }, { passive: false });

  const has = (...codes) => codes.some((c) => keys.has(c));
  return {
    sample() {
      let pitch = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0);
      let roll = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0);
      if (mouse.active && Math.abs(mouse.x) > 0.08) roll += mouse.x * 0.85;
      if (mouse.active && Math.abs(mouse.y) > 0.10) pitch += -mouse.y * 0.7;
      return {
        pitch: Math.max(-1, Math.min(1, pitch)),
        roll: Math.max(-1, Math.min(1, roll)),
        throttleDelta: (has('ShiftLeft', 'ShiftRight', 'Equal') ? 1 : 0)
                     - (has('ControlLeft', 'ControlRight', 'KeyC', 'Minus') ? 1 : 0),
        brake: has('KeyB'),
        boost: has('Space') || mouse.down,
      };
    },
    keys,
  };
}
export const CONTROLS_TEXT = [
  ['W / S or ↑ / ↓', 'climb / descend'],
  ['A / D or ← / →', 'bank left / right'],
  ['Mouse', 'steer toward the pointer'],
  ['SHIFT / CTRL', 'throttle up / down'],
  ['SPACE or hold mouse', 'boost (burns fuel)'],
  ['B', 'air brake'],
  ['G', 'landing gear'],
  ['V', 'chase / cockpit camera'],
  ['P', 'pause'],
  ['R', 'restart sortie'],
  ['M', 'sound on / off'],
];
