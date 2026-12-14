// Vstup: klávesy podle e.code (nezávislé na české klávesnici), myš, kolečko, hrany stisků za snímek.
export const IN = { down: new Set(), pressed: new Set(), mouse: [false, false, false], clicked: [false, false, false], wheel: 0, dx: 0, dy: 0, locked: false,
  va: new Set(), vaHit: new Set(), rel2: 0 };   // virtuální akce z dotykových tlačítek
export function initInput(canvas) {
  addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (!IN.down.has(e.code)) IN.pressed.add(e.code);
    IN.down.add(e.code);
    if (['Space', 'Tab', 'F1', 'F2', 'F3', 'AltLeft', 'AltRight', 'ArrowUp', 'ArrowDown'].includes(e.code) || (e.ctrlKey && ['KeyS', 'KeyZ', 'KeyY', 'KeyD'].includes(e.code))) e.preventDefault();
  });
  addEventListener('keyup', (e) => IN.down.delete(e.code));
  addEventListener('blur', () => { IN.down.clear(); IN.mouse = [false, false, false]; });
  canvas.addEventListener('mousedown', (e) => { IN.mouse[e.button] = true; IN.clicked[e.button] = true; });
  addEventListener('mouseup', (e) => { IN.mouse[e.button] = false; });
  addEventListener('mousemove', (e) => { if (IN.locked) { IN.dx += e.movementX; IN.dy += e.movementY; } });
  // kolečko; Ctrl+kolečko by v prohlížeči zvětšovalo stránku – nad plátnem ho bere aplikace
  canvas.addEventListener('wheel', (e) => { IN.wheel += Math.sign(e.deltaY); IN.wheelMod = e.shiftKey || e.ctrlKey; if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('pointerlockchange', () => { IN.locked = document.pointerLockElement === canvas; });
}
export function endFrame() { IN.vaHit.clear(); if (IN.rel2 > 0 && --IN.rel2 === 0) IN.mouse[2] = false; IN.pressed.clear(); IN.clicked = [false, false, false]; IN.wheel = 0; IN.wheelMod = false; IN.dx = 0; IN.dy = 0; }
export const key = (c) => IN.down.has(c);
export const hit = (c) => IN.pressed.has(c);
