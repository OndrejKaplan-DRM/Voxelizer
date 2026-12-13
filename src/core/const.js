// Základní konstanty sdílené hlavním vláknem i workery.
export const CS = 32;                 // hrana chunku ve voxelech
export const CS2 = CS * CS, CS3 = CS * CS * CS;
export const PN = CS + 2;             // hrana vycpaného objemu pro meshing (1 voxel okraj)
export const PN2 = PN * PN, PN3 = PN * PN * PN;
export const VS = 0.5;                // velikost voxelu světa v metrech
export const VERSION = '0.1.0';

// typy materiálů (paleta → typ)
export const M_AIR = 0, M_SOLID = 1, M_WATER = 2, M_GLASS = 3, M_LEAVES = 4, M_EMIT = 5;
export const isSolidType = (t) => t === M_SOLID || t === M_LEAVES || t === M_EMIT || t === M_GLASS;
export const isOpaqueType = (t) => t === M_SOLID || t === M_LEAVES || t === M_EMIT;

// klíč chunku: cx, cz v ±512, cy v ±512
export const ckey = (cx, cy, cz) => ((cx + 512) * 1024 + (cy + 512)) * 1024 + (cz + 512);
export const ckeyX = (k) => Math.floor(k / 1048576) - 512;
export const ckeyY = (k) => (Math.floor(k / 1024) % 1024) - 512;
export const ckeyZ = (k) => (k % 1024) - 512;
