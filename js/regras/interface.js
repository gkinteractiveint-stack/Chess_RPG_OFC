/**
 * interface.js — Contrato que TODA variante de xadrez precisa cumprir.
 *
 * Regra de ouro do projeto: só os arquivos dentro de js/regras/ conhecem a
 * biblioteca de regras (chess.js). Rede, UI, fila e relógio falam apenas com
 * este contrato. Para criar sua variante, copie classico.js, implemente os
 * métodos abaixo e registre-a em js/regras/index.js.
 *
 * Convenções (genéricas, independentes de chess.js):
 *   Cor    : "brancas" | "pretas"
 *   Casa   : string algébrica, ex. "e4" (coluna a.., linha 1..)
 *   Peca   : { cor: Cor, tipo: string }  — tipo "p","n","b","r","q","k" no clássico;
 *            variantes podem inventar tipos novos (a UI desenha um fallback).
 *   Jogada : { de: Casa, para: Casa, promocao?: string }
 *   Estado : objeto OPACO e IMUTÁVEL. Ninguém fora da variante lê seus campos;
 *            use os métodos. aplicar() devolve um estado NOVO.
 *
 * Métodos obrigatórios (os do enunciado):
 *   info                                  → { id, nome, colunas, linhas }
 *   estadoInicial()                       → Estado
 *   jogadasLegais(estado, casa)           → JogadaLegal[]  (vazio se não houver)
 *        JogadaLegal = { de, para, captura: bool, promocao: bool, opcoesPromocao?: string[] }
 *   aplicar(estado, jogada)               → { estado, lance } | { erro: string }
 *        lance = { de, para, promocao?, san, captura: bool }
 *   resultado(estado)                     → null | { tipo, vencedor: Cor|null }
 *        tipo ∈ "xequeMate" | "afogamento" | "repeticao" | "cinquentaLances" | "materialInsuficiente"
 *        (tempo, abandono, desistência e acordo são decididos FORA das regras,
 *         pelo motor da partida, porque não dependem do tabuleiro)
 *   serializar(estado)                    → string (vai pela rede)
 *   desserializar(texto)                  → Estado
 *
 * Métodos extras (necessários para desenhar e arbitrar sem conhecer a variante):
 *   pecas(estado)                         → { [casa]: Peca }
 *   vezDe(estado)                         → Cor
 *   casaEmXeque(estado)                   → Casa do rei em xeque, ou null
 *   historico(estado)                     → string[] (notação de cada lance)
 *   temMaterialParaMate(estado, cor)      → bool (usado quando o tempo acaba:
 *                                           se o adversário não pode dar mate, é empate)
 *
 * Métodos OPCIONAIS (bot):
 *   niveisBot                             → [{ id, nome }] níveis de dificuldade oferecidos
 *   jogadaBot(estado, nivel)              → Promise<Jogada | null>
 *   Se a variante não tiver motor próprio, o jogo usa o bot genérico
 *   (js/jogo/botGenerico.js), que só usa os métodos obrigatórios acima.
 */

export const METODOS_OBRIGATORIOS = [
  "estadoInicial", "jogadasLegais", "aplicar", "resultado",
  "serializar", "desserializar", "pecas", "vezDe", "casaEmXeque",
  "historico", "temMaterialParaMate",
];

/**
 * Confere em tempo de execução se um objeto cumpre o contrato.
 * Falha cedo (ao registrar) em vez de quebrar no meio de uma partida.
 */
export function validarRegras(regras) {
  if (!regras || !regras.info || !regras.info.id) {
    throw new Error("Regras inválidas: falta info.id");
  }
  for (const m of METODOS_OBRIGATORIOS) {
    if (typeof regras[m] !== "function") {
      throw new Error(`Regras "${regras.info.id}" não implementam ${m}()`);
    }
  }
  return regras;
}

/** Utilitário: troca a cor. */
export const corOposta = (cor) => (cor === "brancas" ? "pretas" : "brancas");
