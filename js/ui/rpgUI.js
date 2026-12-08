/**
 * rpgUI.js — Pedaços de interface do Xadrez RPG fora da batalha:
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
import { ARMAS, REGRAS_TPS } from "../regras/tpsDados.js";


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
export async function perguntarConfronto(p, { nome, contra, cancelar, tiroteio = false } = {}) {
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
      ${p.para !== p.alvo ? `<p class="confronto-ep">♟ <b>En passant:</b> seu peão andou 2 casas e parou ao lado do peão inimigo. Pela regra do xadrez, ele pode ser capturado como se tivesse andado só 1: o inimigo vai para ${p.para}.</p>` : ""}
      <div class="confronto-times">
        <div class="confronto-time ataque">${membros(p.equipes.atacantes)}</div>
        <span class="confronto-x">×</span>
        <div class="confronto-time defesa">${membros(p.equipes.defensores)}</div>
      </div>
      <div class="confronto-placar">${tiroteio ? `${ARMAS[lider.tipo].icone} ${ARMAS[lider.tipo].nome} × ${ARMAS[alvo.tipo].icone} ${ARMAS[alvo.tipo].nome}` : `${na} × ${nd}`}</div>
      <p class="confronto-contra">Você tem ${contra} contra-ataque${contra === 1 ? "" : "s"}. Confrontar gasta 1.</p>`,
    botoes: [
      { texto: "Deixar capturar", valor: false, classe: "secundario" },
      { texto: tiroteio ? "🔫 Tiroteio!" : "⚔ Confrontar!", valor: true, classe: "primario" },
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
      <p><small>A barrinha embaixo de cada peça mostra a vida que ela ainda tem.</small></p>
    </div>`,
    botoes: [{ texto: "Bora jogar!", valor: true, classe: "primario" }],
  });
}

/** Janela "Regras do Chess TPS" (armas de cada peça e como funciona o tiroteio). */
export function abrirRegrasTPS() {
  const linhas = Object.entries(ARMAS).map(([tipo, a]) => `<tr>
      <td><span class="mini peca-estatica brancas">${svgPeca(tipo)}</span> ${FICHAS[tipo].nome}</td>
      <td>${FICHAS[tipo].hp}</td>
      <td>${a.icone} <b>${a.nome}</b><br><small>${a.desc}</small></td></tr>`).join("");
  return abrirModal({
    titulo: "🔫 Regras do Chess TPS",
    classe: "modal-regras",
    conteudo: `<div class="regras-rpg">
      <p>Xadrez normal, mas quando uma peça vai comer outra pode virar <b>tiroteio em 3D</b>!</p>
      <ul>
        <li><b>Contra-ataques ⚔:</b> cada lado começa com ${REGRAS_RPG.CONTRA_INICIAL}. A cada ${REGRAS_RPG.INVESTIDAS_POR_CONTRA} investidas você ganha mais 1. Quando atacarem uma peça sua, gaste 1 para partir para o tiroteio em vez de deixar capturar.</li>
        <li><b>Cover:</b> cada lado tem 3 paredes. Toque ◀ ● ▶ para correr até outra — no caminho você fica exposto.</li>
        <li><b>Atirar:</b> segure ATIRAR e a peça sai do cover atirando, com a câmera por cima do ombro. Solte e ela volta.</li>
        <li><b>Mirar:</b> toque MIRAR (no PC, segure o botão direito) para mirar em primeira pessoa pela mira da arma: mais precisão, mas você fica exposto.</li>
        <li><b>Tiro na cabeça</b> dá ×${REGRAS_TPS.CABECA_MULT} de dano.</li>
        <li><b>Paredes quebram:</b> todo tiro lasca o bloco que acerta e, com tiros o bastante, abre brechas: dá para atirar por elas (e levar tiro também). Rifle e revólver furam rápido, a escopeta esburaca, a bazuca arranca um pedaço.</li>
        <li>Quem zerar a vida cai. A vida que sobrar fica na peça (não volta). Em ${REGRAS_TPS.TEMPO}s, se ninguém cair, perde quem tem menos vida.</li>
        <li>Atacante vence → toma a casa. Defesa vence → o atacante morre. Se um <b>rei</b> cair, o dono perde a partida.</li>
        <li><b>Online:</b> o tiroteio é ao vivo contra o outro jogador. Fechar o jogo no meio conta como abandono.</li>
      </ul>
      <table class="tabela-fichas">
        <tr><th>Peça</th><th>❤ Vida</th><th>Arma</th></tr>
        ${linhas}
      </table>
    </div>`,
    botoes: [{ texto: "Bora jogar!", valor: true, classe: "primario" }],
  });
}
