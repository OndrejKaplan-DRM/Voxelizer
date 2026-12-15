// Přemapovatelné ovládání: akce → kódy kláves (e.code, nezávislé na rozložení). Uživatelské změny jsou v nastavení (settings.keys).
import { IN } from './input.js';

export const ACTIONS = [
  // Svět
  ['fwd', 'svet', 'Dopředu', ['KeyW', 'ArrowUp']], ['back', 'svet', 'Dozadu', ['KeyS', 'ArrowDown']],
  ['left', 'svet', 'Vlevo', ['KeyA']], ['right', 'svet', 'Vpravo', ['KeyD']],
  ['jump', 'svet', 'Skok / nahoru', ['Space']], ['run', 'svet', 'Běh', ['ShiftLeft', 'ShiftRight']],
  ['crouch', 'svet', 'Krčení / dolů', ['KeyC', 'ControlLeft', 'ControlRight']], ['down', 'svet', 'Dolů při létání', ['KeyQ']],
  ['fly', 'svet', 'Létání', ['KeyF']], ['noclip', 'svet', 'Průchod zdmi', ['KeyN']], ['time', 'svet', 'Zrychlit čas', ['KeyT']], ['tour', 'svet', 'Prohlídka krajiny (přelet jako mapa)', ['KeyP']], ['chainNext', 'svet', 'Řetězová reakce: další úroveň', ['Enter']], ['chainRetry', 'svet', 'Řetězová reakce: znovu', ['Backspace']],
  ['rot', 'svet', 'Otočit model', ['KeyR']], ['inv', 'svet', 'Inventář', ['Tab', 'KeyE']],
  ['free', 'svet', 'Volná myš (podržet)', ['AltLeft', 'AltRight']],
  ['bigger', 'svet', 'Položka +: větší kostka, těžší TNT, otočit model', ['Equal', 'NumpadAdd', 'BracketRight']], ['smaller', 'svet', 'Položka −: menší kostka, lehčí TNT, otočit zpět', ['Minus', 'NumpadSubtract', 'BracketLeft']],
  ['tBlock', 'svet', 'Nástroj: stavební blok', ['KeyB']], ['tTnt', 'svet', 'Nástroj: TNT (opakovaně = 50 / 400 / 3 200 kg)', ['KeyX']],
  ['tWand', 'svet', 'Nástroj: hůlka světla', ['KeyV']], ['tModel', 'svet', 'Nástroj: model z Dílny', ['KeyM']],
  ['detonate', 'svet', 'Ohnivá linie: rozbuška (odpálit nálože)', ['KeyG']], ['forecast', 'svet', 'Ohnivá linie: předpověď požáru', ['KeyM']],
  ['slot1', 'svet', 'Slot 1', ['Digit1']], ['slot2', 'svet', 'Slot 2', ['Digit2']], ['slot3', 'svet', 'Slot 3', ['Digit3']],
  ['slot4', 'svet', 'Slot 4', ['Digit4']], ['slot5', 'svet', 'Slot 5', ['Digit5']], ['slot6', 'svet', 'Slot 6', ['Digit6']],
  ['slot7', 'svet', 'Slot 7', ['Digit7']], ['slot8', 'svet', 'Slot 8', ['Digit8']], ['slot9', 'svet', 'Slot 9', ['Digit9']],
  // Dílna
  ['eDraw', 'dilna', 'Kreslit', ['KeyB']], ['eErase', 'dilna', 'Mazat', ['KeyX']], ['ePaint', 'dilna', 'Barvit', ['KeyP']],
  ['ePick', 'dilna', 'Kapátko', ['KeyI']], ['eFill', 'dilna', 'Výplň', ['KeyF']], ['eWand', 'dilna', 'Hůlka (výběr)', ['KeyG']], ['eBox', 'dilna', 'Kvádr', ['KeyK']],
  ['cLeft', 'dilna', 'Kamera: otočit vlevo', ['ArrowLeft', 'KeyA']], ['cRight', 'dilna', 'Kamera: otočit vpravo', ['ArrowRight', 'KeyD']],
  ['cUp', 'dilna', 'Kamera: přes hlavu nahoru', ['ArrowUp', 'KeyW']], ['cDown', 'dilna', 'Kamera: dolů', ['ArrowDown', 'KeyS']],
  ['cRollL', 'dilna', 'Kamera: náklon vlevo', ['KeyQ']], ['cRollR', 'dilna', 'Kamera: náklon vpravo', ['KeyE']],
  ['cIn', 'dilna', 'Kamera: přiblížit', ['PageUp', 'Equal', 'NumpadAdd']], ['cOut', 'dilna', 'Kamera: oddálit', ['PageDown', 'Minus', 'NumpadSubtract']],
  ['cHome', 'dilna', 'Kamera: výchozí pohled', ['Home']],
  ['sRot', 'dilna', 'Výběr: otočit', ['KeyR']], ['sMirror', 'dilna', 'Výběr: zrcadlit', ['KeyM']],
  // prohlídka krajiny (vlastní skupina: v prohlídce mají klávesy jiný význam než ve Světě)
  ['pAuto', 'prohl', 'Vyhlídkový let', ['Space']], ['pHere', 'prohl', 'Hráč sem', ['Enter']], ['pTilt', 'prohl', 'Miniatura (rozostření)', ['KeyT']],
  ['pLeft', 'prohl', 'Otočit vlevo', ['KeyQ']], ['pRight', 'prohl', 'Otočit vpravo', ['KeyE']],
  ['pUp', 'prohl', 'Výš', ['KeyR', 'PageUp']], ['pDown', 'prohl', 'Níž', ['KeyF', 'PageDown']],
  // obojí
  ['switch', 'oba', 'Přepnout Dílna / Svět', ['F2']], ['help', 'oba', 'Ovládání a nápověda', ['KeyH', 'F1']], ['debug', 'oba', 'Ladicí údaje', ['F3']],
];
const DEF = Object.fromEntries(ACTIONS.map(([id, , , k]) => [id, k]));
export const KM = { map: { ...DEF } };
export function setKeys(over) { KM.map = { ...DEF }; for (const id in over || {}) if (DEF[id] && Array.isArray(over[id])) KM.map[id] = over[id].slice(0, 3); }
export const act = (id) => { if (IN.va.has(id)) return true; const k = KM.map[id]; if (!k) return false; for (const c of k) if (IN.down.has(c)) return true; return false; };
export const actHit = (id) => { if (IN.vaHit.has(id)) return true; const k = KM.map[id]; if (!k) return false; for (const c of k) if (IN.pressed.has(c)) return true; return false; };
export const keysOf = (id) => KM.map[id] || [];
export const defaultsOf = (id) => DEF[id] || [];
// čitelný název klávesy
export function keyName(c) {
  if (!c) return '—';
  if (c.startsWith('Key')) return c.slice(3);
  if (c.startsWith('Digit')) return c.slice(5);
  const N = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Mezerník', ShiftLeft: 'Shift', ShiftRight: 'Pravý Shift', ControlLeft: 'Ctrl', ControlRight: 'Pravý Ctrl', AltRight: 'Pravý Alt (AltGr)', Tab: 'Tab',
    BracketLeft: '[ (ú)', BracketRight: '] ())', Equal: '= (´)', Minus: '− (=)', PageUp: 'PgUp', PageDown: 'PgDn', NumpadAdd: 'Num +', NumpadSubtract: 'Num −', Escape: 'Esc', Backspace: '⌫', AltLeft: 'Alt' };
  return N[c] || c;
}
