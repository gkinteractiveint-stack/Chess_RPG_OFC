/**
 * botGenerico.js — Bot "de emergência" para variantes SEM motor próprio.
 * Só usa a interface Regras (pecas, jogadasLegais, aplicar, resultado), então
 * funciona para qualquer variante que você criar. Joga 1 lance à frente:
 * prefere dar mate, depois capturar a peça mais valiosa, senão joga ao acaso.
 */
const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export async function jogadaGenerica(regras, estado) {
  const vez = regras.vezDe(estado);
  const pecas = regras.pecas(estado);
  let melhor = null, melhorNota = -Infinity;
  for (const [casa, p] of Object.entries(pecas)) {
    if (p.cor !== vez) continue;
    for (const l of regras.jogadasLegais(estado, casa)) {
      const jogada = { de: l.de, para: l.para, ...(l.promocao ? { promocao: l.opcoesPromocao?.[0] } : {}) };
      const r = regras.aplicar(estado, jogada);
      if (r.erro) continue;
      const fim = regras.resultado(r.estado);
      let nota = Math.random();
      if (fim?.vencedor === vez) nota += 1000;
      else if (fim) nota -= 5;
      if (l.captura) nota += (VALOR[pecas[l.para]?.tipo] ?? 1) * 10;
      if (nota > melhorNota) { melhorNota = nota; melhor = jogada; }
    }
  }
  return melhor;
}

/** Usa o motor da variante se existir; senão, o genérico. */
export function pedirJogadaBot(regras, estado, nivel, cor = null) {
  return typeof regras.jogadaBot === "function"
    ? regras.jogadaBot(estado, nivel, cor)
    : jogadaGenerica(regras, estado);
}

export function niveisDoBot(regras) {
  return regras.niveisBot?.length ? regras.niveisBot : [{ id: "padrao", nome: "Padrão" }];
}
