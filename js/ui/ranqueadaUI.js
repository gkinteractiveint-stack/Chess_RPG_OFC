/**
 * ranqueadaUI.js — Pedaços de tela da ranqueada usados em mais de um lugar:
 * cartão do elo (tela da ranqueada e perfil), janela com todos os elos e o bloco de
 * troféus da janela de fim de partida.
 */
import { ELOS, eloDe, emblemaElo } from "../perfil/elos.js";
import { abrirModal } from "./modal.js";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Cartão com emblema, elo, troféus, barra até o próximo degrau e sequência. */
export function cartaoElo(ranq, { compacto = false } = {}) {
  const info = eloDe(ranq.trofeus);
  const pct = Math.round(info.progresso * 100);
  const falta = info.proximo === null
    ? `<small class="elo-falta">Topo do ranking!</small>`
    : `<small class="elo-falta"><b>${info.proximo - info.trofeus} 🏆</b> para ${eloDe(info.proximo).nome}</small>`;
  const seq = ranq.seq >= 2 ? `<span class="elo-seq">🔥 ${ranq.seq} vitórias seguidas</span>` : "";
  return `<div class="cartao-elo${compacto ? " compacto" : ""}" style="--elo:${info.elo.cor};--elo2:${info.elo.cor2}">
    <div class="cartao-elo-emblema">${emblemaElo(ranq.trofeus, compacto ? 72 : 104)}</div>
    <div class="cartao-elo-info">
      <small class="elo-rotulo">Seu elo</small>
      <b class="elo-nome">${info.nome}</b>
      <span class="elo-trofeus">🏆 ${info.trofeus} <small>troféus</small></span>
      <div class="elo-barra" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
      ${falta}
      ${seq}
    </div>
  </div>`;
}

/**
 * Janela "Todos os elos": um card grande por elo, arrastando para o lado
 * (abre já no elo atual). Setas e bolinhas também navegam.
 */
export function abrirElos(trofeus) {
  const atual = eloDe(trofeus).indice;
  const cards = ELOS.map((e, i) => {
    const fim = Number.isFinite(e.tamanho) ? `${e.min} – ${e.min + e.tamanho - 1}` : `${e.min}+`;
    const divs = e.divisoes > 1
      ? `<div class="elo-divs">${["IV", "III", "II", "I"].map((d, k) => `<span><b>${d}</b>${e.min + k * 100}</span>`).join("")}</div>`
      : `<div class="elo-divs unica"><span>${i === ELOS.length - 1 ? "O topo do ranking" : "Divisão única"}</span></div>`;
    const selo = i === atual ? `<em class="elo-voce">Você está aqui</em>` : i < atual ? `<em class="elo-passou">✔ Conquistado</em>` : `<em class="elo-meta">Faltam ${e.min - eloDe(trofeus).trofeus} 🏆</em>`;
    return `<article class="elo-card${i === atual ? " atual" : ""}${i > atual ? " bloqueado" : ""}" style="--elo:${e.cor};--elo2:${e.cor2}">
      <div class="elo-card-brilho"></div>
      ${emblemaElo(e.min, 140, { divisao: false })}
      <h3>${esc(e.nome)}</h3>
      <p class="elo-faixa">🏆 ${fim}</p>
      ${divs}
      ${selo}
    </article>`;
  }).join("");
  abrirModal({
    titulo: "",
    classe: "modal-elos",
    conteudo: `<h2 class="elos-titulo">🏆 Elos da Ranqueada</h2>
      <div class="elos-carrossel">
        <button class="elos-seta ant" type="button" aria-label="Anterior">‹</button>
        <div class="elos-trilho">${cards}</div>
        <button class="elos-seta prox" type="button" aria-label="Próximo">›</button>
      </div>
      <div class="elos-pontos">${ELOS.map((e, i) => `<i style="--elo:${e.cor}" data-i="${i}"></i>`).join("")}</div>
      <p class="elos-dica">Arraste para o lado para ver os outros elos</p>`,
    botoes: [{ texto: "Fechar", valor: null, classe: "primario" }],
    aoAbrir: (raiz) => {
      const trilho = raiz.querySelector(".elos-trilho");
      const cartas = [...trilho.children];
      const pontos = [...raiz.querySelectorAll(".elos-pontos i")];
      const ir = (i, suave = true) => {
        const c = cartas[Math.max(0, Math.min(cartas.length - 1, i))];
        trilho.scrollTo({ left: c.offsetLeft - (trilho.clientWidth - c.offsetWidth) / 2, behavior: suave ? "smooth" : "auto" });
      };
      const visivel = () => {
        const meio = trilho.scrollLeft + trilho.clientWidth / 2;
        let melhor = 0, d = Infinity;
        cartas.forEach((c, i) => { const x = Math.abs(c.offsetLeft + c.offsetWidth / 2 - meio); if (x < d) { d = x; melhor = i; } });
        return melhor;
      };
      const marcar = () => {
        const v = visivel();
        pontos.forEach((p, i) => p.classList.toggle("ativo", i === v));
        cartas.forEach((c, i) => c.classList.toggle("foco", i === v));
      };
      trilho.addEventListener("scroll", () => requestAnimationFrame(marcar), { passive: true });
      raiz.querySelector(".elos-seta.ant").onclick = () => ir(visivel() - 1);
      raiz.querySelector(".elos-seta.prox").onclick = () => ir(visivel() + 1);
      pontos.forEach((p, i) => { p.onclick = () => ir(i); });
      // arrastar com o mouse também (no toque o navegador já arrasta)
      let arrasto = null;
      trilho.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") arrasto = { x: e.clientX, s: trilho.scrollLeft }; });
      trilho.addEventListener("pointermove", (e) => { if (arrasto) { trilho.classList.add("arrastando"); trilho.scrollLeft = arrasto.s - (e.clientX - arrasto.x); } });
      const soltar = () => { if (!arrasto) return; arrasto = null; trilho.classList.remove("arrastando"); ir(visivel()); };
      trilho.addEventListener("pointerup", soltar);
      trilho.addEventListener("pointerleave", soltar);
      requestAnimationFrame(() => { ir(atual, false); marcar(); });
    },
  });
}

/** Bloco da janela de fim de partida: +30 🏆, subiu/caiu de elo, sequência. */
export function htmlFimRanqueada(r) {
  if (!r) return "";
  const sinal = r.delta > 0 ? "+" : "";
  const classe = r.delta > 0 ? "ganhou" : r.delta < 0 ? "perdeu" : "igual";
  let aviso = "";
  if (r.subiu) aviso = `<p class="fim-elo subiu">⬆ Você subiu para <b>${r.eloDepois.nome}</b>!</p>`;
  else if (r.caiu) aviso = `<p class="fim-elo caiu">⬇ Você caiu para <b>${r.eloDepois.nome}</b></p>`;
  const seq = r.seq >= 2 ? `<p class="fim-elo seq">🔥 ${r.seq} vitórias seguidas</p>` : "";
  return `<div class="fim-ranqueada ${classe}" style="--elo:${r.eloDepois.elo.cor};--elo2:${r.eloDepois.elo.cor2}">
    <div class="fim-ranq-emblema">${emblemaElo(r.depois, 56)}</div>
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
