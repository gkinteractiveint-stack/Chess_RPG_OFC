/**
 * modal.js — Janelas modais com animação de entrada "pop".
 * abrirModal() devolve uma Promise que resolve com o valor do botão clicado
 * (ou null se fechar clicando fora / Esc).
 */

/**
 * @param {object} o
 * @param {string} o.titulo
 * @param {string|HTMLElement} o.conteudo  HTML confiável (gerado pelo próprio app) ou elemento
 * @param {{texto:string, valor:any, classe?:string}[]} o.botoes
 * @param {string} [o.classe]  classe extra (ex. "modal-fim")
 * @param {boolean} [o.fechavel=true]
 * @param {(raiz:HTMLElement)=>void} [o.aoAbrir]
 * @param {AbortSignal} [o.cancelar]  fecha o modal "de fora" (resolve com null) — ex.: o prazo da chamada acabou
 */
export function abrirModal({ titulo, conteudo = "", botoes = [], classe = "", fechavel = true, aoAbrir, cancelar }) {
  return new Promise((resolver) => {
    const fundo = document.createElement("div");
    fundo.className = "modal-fundo";
    fundo.innerHTML = `
      <div class="modal ${classe}" role="dialog" aria-modal="true">
        ${titulo ? `<h2 class="modal-titulo"></h2>` : ""}
        <div class="modal-conteudo"></div>
        <div class="modal-botoes"></div>
      </div>`;
    if (titulo) fundo.querySelector(".modal-titulo").textContent = titulo;
    const corpo = fundo.querySelector(".modal-conteudo");
    if (typeof conteudo === "string") corpo.innerHTML = conteudo; else corpo.appendChild(conteudo);

    let fechado = false;
    const fechar = (valor) => {
      if (fechado) return;
      fechado = true;
      document.removeEventListener("keydown", tecla);
      fundo.classList.add("saindo");
      setTimeout(() => fundo.remove(), 220);
      resolver(valor);
    };
    const tecla = (e) => { if (e.key === "Escape" && fechavel) fechar(null); };

    const caixaBotoes = fundo.querySelector(".modal-botoes");
    for (const b of botoes) {
      const el = document.createElement("button");
      el.className = `botao ${b.classe || ""}`;
      el.textContent = b.texto;
      el.addEventListener("click", () => fechar(typeof b.valor === "function" ? b.valor(fundo) : b.valor));
      caixaBotoes.appendChild(el);
    }
    fundo.addEventListener("pointerdown", (e) => { if (e.target === fundo && fechavel) fechar(null); });
    if (cancelar?.aborted) { resolver(null); return; }
    document.addEventListener("keydown", tecla);
    cancelar?.addEventListener("abort", () => fechar(null), { once: true });
    document.body.appendChild(fundo);
    aoAbrir?.(fundo);
    fundo.querySelector(".modal-botoes .botao:last-child")?.focus();
  });
}

/**
 * Tela de espera ("Conectando…") com spinner de peças.
 * @returns {{texto:(t:string)=>void, fechar:()=>void}}
 */
export function mostrarCarregando(texto) {
  const fundo = document.createElement("div");
  fundo.className = "modal-fundo carregando-fundo";
  fundo.innerHTML = `<div class="carregando"><div class="carregando-pecas"><i>♞</i><i>♝</i><i>♜</i></div><p></p></div>`;
  const p = fundo.querySelector("p");
  p.textContent = texto;
  document.body.appendChild(fundo);
  return {
    texto: (t) => { p.textContent = t; },
    fechar: () => { fundo.classList.add("saindo"); setTimeout(() => fundo.remove(), 220); },
  };
}
