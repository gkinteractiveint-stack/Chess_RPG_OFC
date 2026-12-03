/**
 * identidade.js — Id do participante.
 *
 * Fica no sessionStorage: sobrevive a um recarregar da página (para a
 * reconexão da Etapa 4 recuperar o assento) e é DIFERENTE em cada aba,
 * o que permite testar várias pessoas abrindo várias abas no mesmo navegador.
 * (Com localStorage, todas as abas teriam o mesmo id.)
 */
function gerar() {
  const v = new Uint8Array(8);
  crypto.getRandomValues(v);
  return "p" + [...v].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 12);
}

export function meuId() {
  try {
    let id = sessionStorage.getItem("xadrez.meuId");
    if (!id) { id = gerar(); sessionStorage.setItem("xadrez.meuId", id); }
    return id;
  } catch {
    return (window.__xadrezId ||= gerar());
  }
}
