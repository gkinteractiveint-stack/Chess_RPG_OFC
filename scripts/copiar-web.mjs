/**
 * copiar-web.mjs — Junta os arquivos do jogo em www/ para o Capacitor
 * empacotar dentro do APK (o jogo roda direto do aparelho, sem servidor).
 * Rodar: npm run app:web
 */
import { cpSync, rmSync, mkdirSync } from "node:fs";

const ITENS = ["index.html", "css", "js", "assets", "vendor"];
rmSync("www", { recursive: true, force: true });
mkdirSync("www");
for (const i of ITENS) cpSync(i, `www/${i}`, { recursive: true });
console.log(`✔ www/ pronto (${ITENS.join(", ")})`);
