/**
 * rpgUI.js — Pedaços de interface do Xadrez RPG fora da batalha:
 *   mostrarFicha()        cartão com vida/ataque/poder ao tocar numa peça
 *   perguntarConfronto()  "Investida! Confrontar?" para o dono da peça atacada
 *   abrirRegras()         janela com as regras e a tabela de fichas
 * Só lê dados (rpgDados.js); quem decide é o controlador da partida.
 */
import { svgPeca } from "./pecas.js";
import { abrirModal } from "./modal.js";
import { tocar } from "./som.js";
import { nomeUnidade, ehFeminino } from "./telaBatalha.js";

/** "o"/"a" (ou "O"/"A" no começo da frase). */
const artigo = (tipo, maiuscula) => (ehFeminino(tipo) ? "a" : "o")[maiuscula ? "toUpperCase" : "toLowerCase"]();
import { FICHAS, PODERES, REGRAS_RPG } from "../regras/rpgDados.js";


/** Cartão flutuante sobre o tabuleiro com a ficha da peça (some sozinho). */
export function mostrarFicha(tela, peca) {
  if (!peca?.hpMax) return;
  const moldura = tela.querySelector(".moldura-tabuleiro");
  moldura.querySelector(".ficha-peca")?.remove();
  const f = FICHAS[peca.tipo], P = PODERES[f.poder];
  const el = document.createElement("div");
  el.className = "ficha-peca";
  el.innerHTML = `
    <span class="ficha-arte peca-estatica ${peca.cor}">${svgPeca(peca.tipo)}</span>
    <div>
      <b>${nomeUnidade(peca.tipo, peca.cor)}</b>
      <div class="ficha-hp" style="--vida:${peca.hp / peca.hpMax}"><i></i></div>
      <div class="ficha-stats"><span>❤ ${peca.hp}/${peca.hpMax}</span><span>⚔ ${f.atk}</span><span>💨 ${f.vel}</span></div>
      <div class="ficha-poder">${P.icone} ${P.nome} — <small>${P.desc}</small></div>
    </div>`;
  moldura.appendChild(el);
  clearTimeout(moldura._tFicha);
  moldura._tFicha = setTimeout(() => {
    el.classList.add("saindo");
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

function membros(lista) {
  return lista.map((m) => `
    <div class="confronto-membro${m.lider ? " lider" : ""}" title="${nomeUnidade(m.tipo, m.cor)}">
      <span class="peca-estatica ${m.cor}">${svgPeca(m.tipo)}</span>
      <span>❤ ${m.hp}</span>
    </div>`).join("");
}

/**
 * Pergunta ao dono da peça atacada se quer gastar um contra-ataque.
 * @param {object} p        pendência { atacante, equipes:{atacantes, defensores}, alvo }
 * @param {object} o
 * @param {string} [o.nome] quem decide (partida no mesmo aparelho: diz de quem é a vez)
 * @param {number} o.contra contra-ataques disponíveis
 * @param {AbortSignal} [o.cancelar]
 * @returns {Promise<boolean>}
 */
export async function perguntarConfronto(p, { nome, contra, cancelar } = {}) {
  const lider = p.equipes.atacantes[0], alvo = p.equipes.defensores[0];
  const na = p.equipes.atacantes.length, nd = p.equipes.defensores.length;
  tocar("investida");
  if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
  const r = await abrirModal({
    titulo: "Investida!",
    classe: "modal-confronto",
    fechavel: false,
    cancelar,
    conteudo: `
      <div class="confronto-icone">⚔️</div>
      <p>${nome ? `<strong class="confronto-nome"></strong>, ` : ""}${artigo(lider.tipo, !nome)} <strong>${nomeUnidade(lider.tipo, lider.cor)}</strong>
         vai capturar ${ehFeminino(alvo.tipo) ? "sua" : "seu"} <strong>${nomeUnidade(alvo.tipo, alvo.cor)}</strong> em ${p.alvo}.</p>
      <div class="confronto-times">
        <div class="confronto-time ataque">${membros(p.equipes.atacantes)}</div>
        <span class="confronto-x">×</span>
        <div class="confronto-time defesa">${membros(p.equipes.defensores)}</div>
      </div>
      <div class="confronto-placar">${na} × ${nd}</div>
      <p class="confronto-contra">Você tem ${contra} contra-ataque${contra === 1 ? "" : "s"}. Confrontar gasta 1.</p>`,
    botoes: [
      { texto: "Deixar capturar", valor: false, classe: "secundario" },
      { texto: "⚔ Confrontar!", valor: true, classe: "primario" },
    ],
    aoAbrir: (raiz) => { const n = raiz.querySelector(".confronto-nome"); if (n) n.textContent = nome; },
  });
  return r === true;
}

/** Janela "Regras do Xadrez RPG". */
export function abrirRegras() {
  const linhas = Object.entries(FICHAS).map(([tipo, f]) => {
    const P = PODERES[f.poder];
    return `<tr>
      <td><span class="mini peca-estatica brancas">${svgPeca(tipo)}</span> ${f.nome}</td>
      <td>${f.hp}</td><td>${f.atk}</td><td>${f.vel}</td>
      <td>${P.icone} <b>${P.nome}</b><br><small>${P.desc}</small></td></tr>`;
  }).join("");
  return abrirModal({
    titulo: "📜 Regras do Xadrez RPG",
    classe: "modal-regras",
    conteudo: `<div class="regras-rpg">
      <p>É xadrez normal, mas toda peça tem <b>vida, ataque, velocidade e um poder</b>.</p>
      <ul>
        <li><b>Contra-ataques ⚔:</b> cada lado começa com ${REGRAS_RPG.CONTRA_INICIAL}. A cada ${REGRAS_RPG.INVESTIDAS_POR_CONTRA} investidas (capturas tentadas) você ganha mais 1.</li>
        <li>Quando uma peça sua é atacada, você pode <b>gastar 1 contra-ataque e entrar em confronto</b> em vez de deixar capturar.</li>
        <li>Cada líder leva até <b>${REGRAS_RPG.MAX_AJUDANTES} aliados encostados</b> nele (as 8 casas em volta): de 1×1 até 3×3.${REGRAS_RPG.REI_AJUDA ? "" : " O rei só luta se for ele o atacante."}</li>
        <li>Batalha por turnos: age primeiro quem é mais rápido. <b>Atacar</b>, <b>Poder</b> (1× por batalha) ou <b>Defender</b> (metade do dano até a próxima vez).</li>
        <li>Quem zera a vida morre e sai do tabuleiro. <b>Quem sobrevive continua com a vida que sobrou</b> — a vida não volta.</li>
        <li>Se o atacante vence, ele toma a casa. Se a defesa vence, o atacante morre e a vez passa.</li>
        <li>Se um <b>rei</b> cair, o dono dele perde na hora. Xeque-mate continua valendo.</li>
      </ul>
      <table class="tabela-fichas">
        <tr><th>Peça</th><th>❤ Vida</th><th>⚔ Ataque</th><th>💨 Vel.</th><th>Poder</th></tr>
        ${linhas}
      </table>
      <p><small>Dica: toque em qualquer peça para ver a ficha e a vida dela.</small></p>
    </div>`,
    botoes: [{ texto: "Bora jogar!", valor: true, classe: "primario" }],
  });
}
