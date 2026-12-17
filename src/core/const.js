// Základní konstanty sdílené hlavním vláknem i workery.
export const CS = 32;                 // hrana chunku ve voxelech
export const CS2 = CS * CS, CS3 = CS * CS * CS;
export const PN = CS + 2;             // hrana vycpaného objemu pro meshing (1 voxel okraj)
export const PN2 = PN * PN, PN3 = PN * PN * PN;
export const VS = 0.01;               // velikost voxelu nejjemnější úrovně (L0) v metrech (1 cm)
export const LEVELS = 10;             // úrovně detailu: L = 0..9, voxel VS·2^L (1 cm … 5,12 m)
// kolize hráče: úroveň PHYS_L (výchozí L3 = 8 cm, stejná jako nejjemnější kreslená úroveň předvolby T460; „kino“ = L1 = 2 cm).
// 0.7.0 měla L1 natvrdo: pás těla 29 × 89 buněk × 8 kroků = ~48 000 dotazů za snímek = 3,9 ms – největší žrout CPU.
export let PHYS_L = 3;
export function setPhysL(L) { PHYS_L = L; }
export const lvlSize = (L) => VS * (1 << L);
export const VERSION = '0.10.0';

// typy materiálů (paleta → typ)
export const M_AIR = 0, M_SOLID = 1, M_WATER = 2, M_GLASS = 3, M_LEAVES = 4, M_EMIT = 5;
export const isSolidType = (t) => t === M_SOLID || t === M_LEAVES || t === M_EMIT || t === M_GLASS;
export const isOpaqueType = (t) => t === M_SOLID || t === M_LEAVES || t === M_EMIT;

// klíč chunku: cx, cz v ±2^20, cy v ±2^10 (53 bitů, bezpečné celé číslo)
const HX = 1048576, HY = 1024;
export const ckey = (cx, cy, cz) => ((cx + HX) * 2048 + (cy + HY)) * 2097152 + (cz + HX);
export const ckeyX = (k) => Math.floor(k / (2048 * 2097152)) - HX;
export const ckeyY = (k) => (Math.floor(k / 2097152) % 2048) - HY;
export const ckeyZ = (k) => (k % 2097152) - HX;
