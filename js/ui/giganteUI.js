/**
 * giganteUI.js — Janela de regras do Xadrez Gigante 10×10 (com o desenho das peças novas).
 */
import { abrirModal } from "./modal.js";
import { svgPeca } from "./pecas.js";

const PECAS = [
  ["a", "Arcebispo", "Anda como <b>bispo</b> ou como <b>cavalo</b>. Vale 7."],
  ["c", "Chanceler", "Anda como <b>torre</b> ou como <b>cavalo</b>. Vale 8."],
  ["d", "Dragão", "Anda <b>1 casa</b> para qualquer lado (como o rei) ou <b>salta 2 casas</b> em linha reta ou diagonal, pulando por cima de quem estiver no meio. Vale 4."],
];

export function abrirRegrasGigante() {
  const lista = PECAS.map(([t, nome, txt]) => `
    <li><span class="peca-estatica brancas">${svgPeca(t)}</span><div><b>${nome}</b><small>${txt}</small></div></li>`).join("");
  abrirModal({
    titulo: "🏰 Xadrez Gigante 10×10",
    classe: "modal-regras",
    conteudo: `<div class="regras-rpg">
      <ul>
        <li>Tabuleiro de <b>10×10</b> casas (colunas a–j). Cada lado tem <b>dois Dragões</b> nos cantos da segunda fileira, além das peças de sempre e de duas peças novas.</li>
        <li><b>Xeque, xeque-mate</b> e afogamento valem como no clássico.</li>
        <li>Peão anda 1 casa (ou 2 na primeira vez), captura na diagonal e tem en passant. Na última fileira ele vira <b>qualquer peça</b>, até Dragão, Arcebispo ou Chanceler.</li>
        <li>No histórico: <b>A</b> = Arcebispo, <b>Ch</b> = Chanceler, <b>Dr</b> = Dragão.</li>
        <li><b>Roque:</b> o rei anda 2 casas para o lado da torre e a torre pula para o lado dele.</li>
      </ul>
      <p class="rotulo">Peças novas</p>
      <ul class="gigante-pecas">${lista}</ul>
    </div>`,
    botoes: [{ texto: "Entendi!", valor: true, classe: "primario" }],
  });
}
