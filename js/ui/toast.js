/**
 * toast.js — Avisos flutuantes (entrou na fila, sua vez, host mudou, desconexões...).
 * tipo: "info" | "sucesso" | "alerta" | "erro"
 */
const ICONES = { info: "ℹ️", sucesso: "✅", alerta: "⚠️", erro: "⛔" };

export function toast(texto, tipo = "info", ms = 3200) {
  let caixa = document.getElementById("toasts");
  if (!caixa) {
    caixa = document.createElement("div");
    caixa.id = "toasts";
    document.body.appendChild(caixa);
  }
  const t = document.createElement("div");
  t.className = `toast toast-${tipo}`;
  t.setAttribute("role", "status");
  t.innerHTML = `<span class="toast-icone">${ICONES[tipo] || ""}</span><span></span>`;
  t.lastChild.textContent = texto; // textContent: nunca injeta HTML vindo da rede
  caixa.appendChild(t);
  const fechar = () => { t.classList.add("saindo"); t.addEventListener("animationend", () => t.remove(), { once: true }); };
  t.addEventListener("click", fechar);
  setTimeout(fechar, ms);
}
