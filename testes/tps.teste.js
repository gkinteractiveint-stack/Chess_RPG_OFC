/**
 * Testes das regras do Chess TPS (o tiroteio 3D é só tela; aqui vale o que
 * ele devolve): captura → decisão de confronto → duelo → resultado no tabuleiro.
 * Rodar: node testes/tps.teste.js
 */
import assert from "node:assert/strict";
import { obterRegras, listarVariantes } from "../js/regras/index.js";

const T = obterRegras("tps");
assert.deepEqual(listarVariantes().find((v) => v.id === "tps").modos, ["bot", "online"], "contra o bot e online (não no mesmo aparelho)");
assert.equal(T.batalha, undefined, "não usa a batalha por turnos");

function jogar(s, de, para) {
  const r = T.aplicar(s, { de, para });
  assert.ok(!r.erro, r.erro);
  return r;
}
// 1.e4 d5 2.exd5 → pretas (defensor) têm 1 contra-ataque
let s = T.estadoInicial();
s = jogar(s, "e2", "e4").estado;
s = jogar(s, "d7", "d5").estado;
let r = jogar(s, "e4", "d5");
assert.ok(r.lance.pendente);
s = r.estado;
const confronto = s;
let p = T.pendencia(s);
assert.equal(p.tipo, "confronto");
assert.equal(p.equipes.atacantes.length, 1, "tiroteio é 1×1");
assert.equal(p.equipes.defensores.length, 1);

// aceitar o confronto abre o duelo
r = T.responder(s, { confrontar: true }, "pretas");
s = r.estado;
p = T.pendencia(s);
assert.equal(p.tipo, "duelo");
assert.equal(T.duelo(s).a.tipo, "p");
assert.equal(T.duelo(s).b.casa, "d5");
assert.equal(s.contra.pretas, 0, "gastou o contra-ataque");
assert.equal(T.resultado(s), null);
assert.ok(T.responder(s, { hpAtacante: 10, hpDefensor: 5 }, p.cor).erro, "os dois vivos: não acabou");

// defensor vence: o peão atacante morre, o de d5 fica com a vida que sobrou
const def = T.responder(s, { hpAtacante: 0, hpDefensor: 17 }, p.cor);
assert.ok(def.lance.batalha && !def.lance.batalha.capturou);
assert.equal(T.pecas(def.estado).e4, undefined);
assert.equal(T.pecas(def.estado).d5.hp, 17);
assert.equal(T.vezDe(def.estado), "pretas");
assert.match(T.historico(def.estado).at(-1), /⚔✖/);

// atacante vence: toma a casa
const atk = T.responder(s, { hpAtacante: 22, hpDefensor: 0 }, p.cor);
assert.ok(atk.lance.batalha.capturou);
assert.equal(T.pecas(atk.estado).d5.cor, "brancas");
assert.equal(T.pecas(atk.estado).d5.hp, 22);

// não dá para "curar" no tiroteio: vida acima da que tinha é cortada
const cura = T.responder(s, { hpAtacante: 999, hpDefensor: 0 }, p.cor);
assert.equal(T.pecas(cura.estado).d5.hp, 40);

// recusar o confronto: captura normal, sem tiroteio
const rec = T.responder(confronto, { confrontar: false }, "pretas");
assert.equal(T.pendencia(rec.estado), null);
assert.equal(T.pecas(rec.estado).d5.cor, "brancas");
assert.equal(rec.estado.contra.pretas, 1, "não gastou contra-ataque");
console.log("✔ testes do Chess TPS passaram");
