// Spustí všechny testy postupně (swiftshader nesnese paralelní běhy).
import { execSync } from 'child_process';
let fail = 0;
for (const t of ['u_fire.mjs', 't1_smoke.mjs', 't2_fyzika.mjs', 't3_dilna.mjs', 't4_detail.mjs', 't5_tnt.mjs', 't6_dotyk.mjs', 't7_zvirata.mjs', 't8_menu.mjs', 't9_ohniva.mjs', 't10_vykon.mjs', 't11_kontext.mjs', 't12_bench.mjs', 't13_vlakna.mjs', 't14_smrt.mjs', 't15_stavba.mjs', 't16_priroda.mjs', 't17_ekologie.mjs', 't18_zvuky.mjs', 't19_prohlidka.mjs', 't20_retez.mjs', 't21_hon.mjs']) {
  try { const o = execSync(`node test/${t}`, { encoding: 'utf8', timeout: 600000 }); console.log(t, o.trim().split('\n').pop().slice(-200)); }
  catch (e) { fail++; console.log(t, 'SELHAL', (e.stdout || '').slice(-400)); }
}
process.exit(fail ? 1 : 0);
