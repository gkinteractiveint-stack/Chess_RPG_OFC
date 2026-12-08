/**
 * cartasCaos.js — A parte visual do Super Aleatório:
 *
 *   revelarCarta(carta)   a carta entra girando, vira com brilho e mostra a
 *                         casualidade; some sozinha ou com um toque (Promise)
 *   atualizarHudCaos(ex)  selo no canto do tabuleiro com a regra valendo e
 *                         quantos lances faltam (tocar mostra a carta de novo)
 *   abrirRegrasAleatorio() janela com o baralho inteiro
 *   fecharCartas()        tira tudo da tela (saiu da partida)
 *
 * Só lê dados de aleatorioCartas.js; quem decide é o controlador da partida.
 */
import { CARTAS, CARTA_POR_ID, INTERVALO_CARTAS, textoCarta } from "../regras/aleatorioCartas.js";
import { abrirModal } from "./modal.js";
import { tocar } from "./som.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function selo(def) {
  if (def.tipo !== "regra") return "⚡ Na hora!";
  const rodadas = def.dur / 2;
  return `⏳ Vale por ${rodadas} rodada${rodadas === 1 ? "" : "s"}`;
}

function htmlCarta(carta, virada = false) {
  const def = CARTA_POR_ID[carta.id];
  return `
    <div class="caos-carta ${def.tipo}${virada ? " virada" : ""}">
      <div class="caos-face caos-verso">
        <div class="caos-verso-borda">
          <span class="caos-interrogacao">?</span>
          <b>SUPER<br>ALEATÓRIO</b>
        </div>
      </div>
      <div class="caos-face caos-frente">
        <div class="caos-selo">${selo(def)}</div>
        <div class="caos-icone">${def.icone}</div>
        <h3 class="caos-nome">${esc(def.nome)}</h3>
        <p class="caos-texto">${esc(textoCarta(carta))}</p>
        <div class="caos-rodape">Carta nº ${carta.n ?? "?"}</div>
      </div>
    </div>`;
}

/** Faíscas saindo do centro da carta quando ela vira. */
function faiscas(cena, tipo) {
  const cores = tipo === "regra" ? ["#a78bfa", "#38bdf8", "#f8e08e", "#fff"] : ["#fb923c", "#f43f5e", "#f8e08e", "#fff"];
  for (let i = 0; i < 26; i++) {
    const f = document.createElement("i");
    f.className = "caos-faisca";
    const ang = (Math.PI * 2 * i) / 26 + Math.random() * 0.3;
    const dist = 130 + Math.random() * 120;
    f.style.setProperty("--dx", `${Math.cos(ang) * dist}px`);
    f.style.setProperty("--dy", `${Math.sin(ang) * dist}px`);
    f.style.setProperty("--cor", cores[i % cores.length]);
    f.style.animationDelay = `${Math.random() * 80}ms`;
    cena.appendChild(f);
    setTimeout(() => f.remove(), 1200);
  }
}

let aberta = null;

/**
 * Mostra a carta sorteada. Resolve quando ela some.
 * @param {object} carta  { n, id, lado?, tipo? } (extras().carta)
 * @param {object} [o]
 * @param {boolean} [o.jaVirada]  só reabrir para ler (tocar no selo)
 */
export function revelarCarta(carta, { jaVirada = false } = {}) {
  const def = CARTA_POR_ID[carta?.id];
  if (!def) return Promise.resolve();
  fecharCartas();
  return new Promise((resolver) => {
    const fundo = document.createElement("div");
    fundo.className = `caos-fundo ${def.tipo}`;
    fundo.innerHTML = `
      <div class="caos-raios"></div>
      <div class="caos-cena">${htmlCarta(carta, jaVirada)}</div>
      <p class="caos-dica">Toque para continuar</p>`;
    document.body.appendChild(fundo);
    const cena = fundo.querySelector(".caos-cena");
    const el = fundo.querySelector(".caos-carta");
    let fechada = false, podeFechar = jaVirada;
    const timers = [];
    const fechar = () => {
      if (fechada) return;
      fechada = true;
      timers.forEach(clearTimeout);
      fundo.classList.add("saindo");
      setTimeout(() => { fundo.remove(); if (aberta?.fundo === fundo) aberta = null; resolver(); }, 380);
    };
    aberta = { fundo, fechar };
    fundo.addEventListener("pointerdown", () => { if (podeFechar) fechar(); });

    if (jaVirada) { tocar("pop"); fundo.classList.add("mostrando"); return; }
    tocar("carta");
    if (navigator.vibrate) navigator.vibrate(40);
    timers.push(setTimeout(() => {
      el.classList.add("virada");
      fundo.classList.add("revelada");
      tocar("virarCarta");
      if (navigator.vibrate) navigator.vibrate([30, 30, 60]);
      faiscas(cena, def.tipo);
    }, 900));
    timers.push(setTimeout(() => { podeFechar = true; fundo.classList.add("mostrando"); }, 1500));
    timers.push(setTimeout(fechar, 4600));
  });
}

/** Tira a carta da tela na hora (saiu da partida, desfez o lance…). */
export function fecharCartas() {
  aberta?.fechar();
  aberta = null;
}

/* ------------------------------------------------------------ selo da regra */

/**
 * Selo no canto do tabuleiro com a carta de regra valendo.
 * @param {object|null} extras  extras() da variante (sem `ativa` → some)
 */
export function atualizarHudCaos(extras) {
  const moldura = document.querySelector("#tela-partida .moldura-tabuleiro");
  if (!moldura) return;
  let hud = moldura.querySelector(".caos-hud");
  const ativa = extras && "ativa" in extras ? extras.ativa : null;
  if (!ativa) { if (hud) hud.hidden = true; return; }
  const def = CARTA_POR_ID[ativa.id];
  if (!def) return;
  if (!hud) {
    hud = document.createElement("button");
    hud.className = "caos-hud";
    hud.type = "button";
    moldura.appendChild(hud);
  }
  const chave = `${ativa.id}|${ativa.lado || ""}|${ativa.tipo || ""}`;
  if (hud.dataset.chave !== chave) {
    hud.dataset.chave = chave;
    hud.classList.remove("chegou");
    void hud.offsetWidth;
    hud.classList.add("chegou");
  }
  hud.hidden = false;
  hud.innerHTML = `<span class="caos-hud-icone">${def.icone}</span><span class="caos-hud-nome">${esc(def.nome)}</span><b>${ativa.restam}</b>`;
  hud.title = `${def.nome}: ${textoCarta(ativa)} (faltam ${ativa.restam} lances)`;
  hud.setAttribute("aria-label", hud.title);
  hud.onclick = () => revelarCarta({ ...ativa, n: extras.carta?.n }, { jaVirada: true });
}

/* ------------------------------------------------------------ regras */

export function abrirRegrasAleatorio() {
  const linha = (c) => `
    <li class="caos-lista-item ${c.tipo}">
      <span class="caos-lista-icone">${c.icone}</span>
      <div><b>${esc(c.nome)}</b><small>${esc(textoCarta({ id: c.id, lado: "w", tipo: "n" }).replace("brancas", "brancas (ou pretas)").replace("Os cavalos", "Um tipo de peça sorteado"))}</small></div>
      <em>${c.tipo === "regra" ? `${c.dur / 2} rod.` : "na hora"}</em>
    </li>`;
  abrirModal({
    titulo: "🃏 Super Aleatório",
    classe: "modal-regras modal-caos",
    conteudo: `<div class="regras-rpg">
      <ul>
        <li>É o <b>xadrez clássico</b>, com uma diferença: a cada <b>${INTERVALO_CARTAS.min} a ${INTERVALO_CARTAS.max} lances</b> sai uma <b>carta de casualidade</b>.</li>
        <li><b>Cartas de regra</b> (roxas) mudam o jogo por algumas rodadas. O selo no canto do tabuleiro mostra quantos lances faltam.</li>
        <li><b>Cartas instantâneas</b> (laranja) mexem no tabuleiro na hora.</li>
        <li>Xeque e mate valem sob a regra do momento. Uma carta nunca deixa seu rei capturável nem te deixa sem lance.</li>
      </ul>
      <p class="rotulo">O baralho (${CARTAS.length} cartas)</p>
      <ul class="caos-lista">${CARTAS.map(linha).join("")}</ul>
    </div>`,
    botoes: [{ texto: "Entendi!", valor: true, classe: "primario" }],
  });
}
