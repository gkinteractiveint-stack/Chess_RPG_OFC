/**
 * copiar-web.mjs — Junta os arquivos do jogo em www/ para o Capacitor
 * empacotar dentro do APK (o jogo roda direto do aparelho, sem servidor).
 * Rodar: npm run app:web
 */
import { cpSync, rmSync, mkdirSync } from "node:fs";

const ITENS = ["index.html", "css", "js", "assets", "vendor"];
rmSync("www", { recursive: true, force: true });
mkdirSync("www");
// as folhas originais das skins (assets/teste-sprites-xadrez) não vão: o jogo usa os recortes em assets/skins
const fora = (src) => !src.replaceAll("\\", "/").includes("assets/teste-sprites-xadrez");
for (const i of ITENS) cpSync(i, `www/${i}`, { recursive: true, filter: fora });
console.log(`✔ www/ pronto (${ITENS.join(", ")})`);
