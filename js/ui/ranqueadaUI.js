/**
 * ranqueadaUI.js — Pedaços de tela da ranqueada usados em mais de um lugar:
 * cartão do elo (tela da ranqueada e perfil), escada de elos e o bloco de
 * troféus da janela de fim de partida.
 */
import { ELOS, eloDe, emblemaSvg } from "../perfil/elos.js";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Cartão com emblema, elo, troféus, barra até o próximo degrau e sequência. */
export function cartaoElo(ranq, { compacto = false } = {}) {
  const info = eloDe(ranq.trofeus);
  const pct = Math.round(info.progresso * 100);
  const falta = info.proximo === null ? "Topo do ranking!" : `${info.proximo - info.trofeus} 🏆 para ${eloDe(info.proximo).nome}`;
  const seq = ranq.seq >= 2 ? `<span class="elo-seq">🔥 ${ranq.seq} vitórias seguidas</span>` : "";
  return `<div class="cartao-elo${compacto ? " compacto" : ""}" style="--elo:${info.elo.cor};--elo2:${info.elo.cor2}">
    <div class="cartao-elo-emblema">${emblemaSvg(ranq.trofeus, compacto ? 64 : 96)}</div>
    <div class="cartao-elo-info">
      <b class="elo-nome">${info.nome}</b>
      <span class="elo-trofeus">🏆 ${info.trofeus}</span>
      <div class="elo-barra" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
      <small class="elo-falta">${falta}</small>
      ${seq}
    </div>
  </div>`;
}

/** Escada com todos os elos e os troféus de cada um (o atual destacado). */
export function escadaElos(trofeus) {
  const atual = eloDe(trofeus).indice;
  return `<ol class="escada-elos">${ELOS.map((e, i) => `
    <li class="${i === atual ? "atual" : i < atual ? "passou" : ""}" style="--elo:${e.cor}">
      ${emblemaSvg(e.min + (e.divisoes > 1 ? (e.divisoes - 1) * 100 : 0), 30)}
      <span>${e.nome}</span><small>${e.min}+</small>
    </li>`).join("")}</ol>`;
}

/** Bloco da janela de fim de partida: +30 🏆, subiu/caiu de elo, sequência. */
export function htmlFimRanqueada(r) {
  if (!r) return "";
  const sinal = r.delta > 0 ? "+" : "";
  const classe = r.delta > 0 ? "ganhou" : r.delta < 0 ? "perdeu" : "igual";
  let aviso = "";
  if (r.subiu) aviso = `<p class="fim-elo subiu">⬆ Você subiu para <b>${r.eloDepois.nome}</b>!</p>`;
  else if (r.caiu) aviso = `<p class="fim-elo caiu">⬇ Você caiu para <b>${r.eloDepois.nome}</b></p>`;
  else if (r.protegido) aviso = `<p class="fim-elo">🛡 O piso de ${r.eloDepois.elo.nome} segurou a queda</p>`;
  const seq = r.seq >= 2 ? `<p class="fim-elo seq">🔥 ${r.seq} vitórias seguidas</p>` : "";
  return `<div class="fim-ranqueada ${classe}" style="--elo:${r.eloDepois.elo.cor};--elo2:${r.eloDepois.elo.cor2}">
    <div class="fim-ranq-emblema">${emblemaSvg(r.depois, 56)}</div>
    <div class="fim-ranq-info">
      <b class="fim-ranq-delta">${sinal}${r.delta} 🏆</b>
      <span>${esc(r.eloDepois.nome)} · ${r.depois} troféus</span>
    </div>
  </div>${aviso}${seq}`;
}

/** Linha curta do histórico ranqueado (perfil). */
export function linhaHistRanq(h, nomeModo) {
  const icone = h.resultado === "vitoria" ? "🏆" : h.resultado === "derrota" ? "😵" : "🤝";
  const sinal = h.delta > 0 ? "+" : "";
  return `<li class="hist-ranq ${h.resultado}"><span>${icone} ${esc(h.adversario || "—")}</span>
    <small>${esc(nomeModo(h.variante))}${h.afogamento ? " · afogamento" : ""}</small>
    <b>${sinal}${h.delta}</b></li>`;
}
