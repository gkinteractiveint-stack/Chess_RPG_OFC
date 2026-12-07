/**
 * toast.js — Avisos flutuantes (entrou na fila, sua vez, host mudou, desconexões...).
 * tipo: "info" | "sucesso" | "alerta" | "erro"
 *
 * Para não bombardear a tela (ao entrar numa sala chegam vários de uma vez):
 *   • grupo: um aviso novo do mesmo grupo SUBSTITUI o anterior (ex.: "sala":
 *     entrou → sentou → partida começou aparece como um só, atualizando);
 *   • o mesmo texto que já está na tela não repete;
 *   • no máximo MAXIMO avisos ao mesmo tempo: o mais velho sai.
 */
const ICONES = { info: "ℹ️", sucesso: "✅", alerta: "⚠️", erro: "⛔" };
const MAXIMO = () => (matchMedia("(max-width: 900px)").matches ? 2 : 3);

function caixaToasts() {
  let caixa = document.getElementById("toasts");
  if (!caixa) {
    caixa = document.createElement("div");
    caixa.id = "toasts";
    document.body.appendChild(caixa);
  }
  return caixa;
}

function fechar(t) {
  if (t.classList.contains("saindo")) return;
  clearTimeout(t._timer);
  t.classList.add("saindo");
  t.addEventListener("animationend", () => t.remove(), { once: true });
  setTimeout(() => t.remove(), 400); // garante a saída mesmo sem animação (modo leve)
}

export function toast(texto, tipo = "info", ms = 3200, grupo = null) {
  const caixa = caixaToasts();
  const vivos = [...caixa.querySelectorAll(".toast:not(.saindo)")];
  const preencher = (t) => {
    t.className = `toast toast-${tipo}`;
    t.innerHTML = `<span class="toast-icone">${ICONES[tipo] || ""}</span><span></span>`;
    t.lastChild.textContent = texto; // textContent: nunca injeta HTML vindo da rede
    clearTimeout(t._timer);
    t._timer = setTimeout(() => fechar(t), ms);
  };

  // mesmo grupo (ou mesmo texto) já na tela: atualiza aquele em vez de empilhar
  const igual = vivos.find((t) => (grupo && t.dataset.grupo === grupo) || t.lastChild.textContent === texto);
  if (igual) {
    preencher(igual);
    igual.classList.add("trocou");
    igual.addEventListener("animationend", () => igual.classList.remove("trocou"), { once: true });
    return;
  }

  while (vivos.length >= MAXIMO()) fechar(vivos.shift());

  const t = document.createElement("div");
  t.setAttribute("role", "status");
  if (grupo) t.dataset.grupo = grupo;
  preencher(t);
  t.addEventListener("click", () => fechar(t));
  caixa.appendChild(t);
}
