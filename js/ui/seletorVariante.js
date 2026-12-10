/**
 * seletorVariante.js — "Modo de jogo" como carrossel de cartões com imagem.
 * Arrasta para o lado (toque ou mouse) e clica no cartão para escolher.
 * Ordem fixa: do modo mais convencional ao mais diferente.
 */
import { CONFIG } from "../config.js";
import { listarVariantes } from "../regras/index.js";

const ORDEM = ["classico", "nevoa", "gigante", "aleatorio", "rpg", "tps", "bombing", "clashing"];
const CAPAS = new Set(ORDEM);
/** Enquanto a imagem do cartão não existir em assets/cards/, mostra este ícone. */
const ICONE = { bombing: "💣", clashing: "🃏" };
const posicao = (id) => (ORDEM.includes(id) ? ORDEM.indexOf(id) : ORDEM.length);

/** @param {string[]} [somente]  lista fixa de modos (ranqueada); ignora `modo` */
export function seletorVariante(modo, selecionada = CONFIG.VARIANTE_PADRAO, somente = null) {
  const variantes = listarVariantes()
    .filter((variante) => (somente ? somente.includes(variante.id) : !variante.modos || variante.modos.includes(modo)))
    .sort((a, b) => posicao(a.id) - posicao(b.id));
  if (!variantes.some((variante) => variante.id === selecionada)) {
    selecionada = variantes.find((variante) => variante.id === CONFIG.VARIANTE_PADRAO)?.id ?? variantes[0]?.id;
  }
  const cartoes = variantes.map(({ id, nome }) => {
    const capa = CAPAS.has(id)
      ? `<img src="assets/cards/modo-${id}.webp" width="800" height="400" alt="" draggable="false"
          onerror="this.outerHTML='<span class=&quot;variante-sem-capa&quot;>${ICONE[id] || "♟"}</span>'">`
      : `<span class="variante-sem-capa">${ICONE[id] || "♟"}</span>`;
    return `<label class="variante-opcao">
      <input type="radio" name="variante" value="${id}" ${id === selecionada ? "checked" : ""}>
      <span class="variante-cartao">${capa}<span class="variante-nome">${nome}</span></span>
    </label>`;
  }).join("");

  return `<fieldset class="seletor-variantes">
    <legend>Modo de jogo</legend>
    <div class="variantes-carrossel">
      <button type="button" class="variantes-seta anterior" aria-label="Modo anterior" tabindex="-1">‹</button>
      <div class="variantes-trilho">${cartoes}</div>
      <button type="button" class="variantes-seta proxima" aria-label="Próximo modo" tabindex="-1">›</button>
    </div>
  </fieldset>`;
}

/** Liga o carrossel depois que o HTML entrou na página (chamar no aoAbrir do modal). */
export function ativarSeletorVariante(raiz) {
  const trilho = raiz.querySelector(".variantes-trilho");
  if (!trilho) return;
  const anterior = raiz.querySelector(".variantes-seta.anterior");
  const proxima = raiz.querySelector(".variantes-seta.proxima");

  const centralizar = (opcao, suave) => {
    if (!opcao) return;
    const alvo = opcao.offsetLeft - (trilho.clientWidth - opcao.offsetWidth) / 2;
    trilho.scrollTo({ left: alvo, behavior: suave ? "smooth" : "auto" });
  };
  const atualizarSetas = () => {
    const max = trilho.scrollWidth - trilho.clientWidth - 2;
    anterior.disabled = trilho.scrollLeft <= 2;
    proxima.disabled = trilho.scrollLeft >= max;
  };
  const passo = () => (trilho.querySelector(".variante-opcao")?.offsetWidth ?? 200) + 10;

  anterior.addEventListener("click", () => trilho.scrollBy({ left: -passo(), behavior: "smooth" }));
  proxima.addEventListener("click", () => trilho.scrollBy({ left: passo(), behavior: "smooth" }));
  trilho.addEventListener("scroll", atualizarSetas, { passive: true });
  trilho.addEventListener("change", (e) => centralizar(e.target.closest(".variante-opcao"), true));

  // Arrastar com o mouse (no toque o navegador já rola sozinho).
  let arrasto = null;
  trilho.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    arrasto = { x: e.clientX, inicio: trilho.scrollLeft, moveu: false };
  });
  trilho.addEventListener("pointermove", (e) => {
    if (!arrasto) return;
    const dx = e.clientX - arrasto.x;
    if (!arrasto.moveu && Math.abs(dx) > 6) {
      arrasto.moveu = true;
      trilho.classList.add("arrastando");
      trilho.setPointerCapture(e.pointerId);
    }
    if (arrasto.moveu) trilho.scrollLeft = arrasto.inicio - dx;
  });
  const soltar = () => {
    if (!arrasto) return;
    const moveu = arrasto.moveu;
    arrasto = null;
    trilho.classList.remove("arrastando");
    // Depois de arrastar, o clique que vem em seguida não deve trocar o modo.
    if (!moveu) return;
    const bloquear = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    trilho.addEventListener("click", bloquear, { capture: true, once: true });
    setTimeout(() => trilho.removeEventListener("click", bloquear, { capture: true }), 0);
  };
  trilho.addEventListener("pointerup", soltar);
  trilho.addEventListener("pointercancel", soltar);

  // Abre já mostrando o modo escolhido.
  requestAnimationFrame(() => {
    centralizar(trilho.querySelector("input:checked")?.closest(".variante-opcao"), false);
    atualizarSetas();
  });
}
