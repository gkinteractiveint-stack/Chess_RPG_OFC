/** Testes rápidos da interface Regras + motor (rode: npm run teste). */
import assert from "node:assert/strict";
import { obterRegras } from "../js/regras/index.js";
import { MotorPartida } from "../js/jogo/motorPartida.js";

const R = obterRegras("classico");
const jogar = (e, ...ls) => ls.reduce((s, l) => { const r = R.aplicar(s, l); assert.ok(!r.erro, `${l.de}${l.para}: ${r.erro}`); return r.estado; }, e);
const J = (s) => ({ de: s.slice(0, 2), para: s.slice(2, 4), promocao: s[4] });

// Estado inicial
let e = R.estadoInicial();
assert.equal(R.vezDe(e), "brancas");
assert.equal(Object.keys(R.pecas(e)).length, 32);
assert.equal(R.jogadasLegais(e, "e2").length, 2);
assert.equal(R.jogadasLegais(e, "e7").length, 0, "não é a vez das pretas");

// Imutabilidade
const e2 = jogar(e, J("e2e4"));
assert.equal(R.vezDe(e), "brancas");
assert.equal(R.vezDe(e2), "pretas");

// Jogada ilegal
assert.ok(R.aplicar(e, J("e2e5")).erro);

// Mate do pastor
let m = jogar(e, ...["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7"].map(J));
assert.deepEqual(R.resultado(m), { tipo: "xequeMate", vencedor: "brancas" });
assert.equal(R.casaEmXeque(m), "e8");

// Serialização preserva histórico (repetição tripla depois de desserializar)
let rep = jogar(e, ...["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"].map(J));
const rep2 = R.desserializar(R.serializar(rep));
assert.deepEqual(R.resultado(rep2), { tipo: "repeticao", vencedor: null });

// Promoção agrupada
const p = R.estadoInicial("8/P6k/8/8/8/8/8/K7 w - - 0 1");
const lp = R.jogadasLegais(p, "a7");
assert.equal(lp.length, 1); assert.ok(lp[0].promocao);
const rp = R.aplicar(p, J("a7a8n"));
assert.equal(R.pecas(rp.estado).a8.tipo, "n");

// Afogamento
const af = R.estadoInicial("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
assert.equal(R.resultado(af).tipo, "afogamento");

// Material para mate
assert.equal(R.temMaterialParaMate(R.estadoInicial("8/8/8/4k3/8/8/8/KB6 w - - 0 1"), "brancas"), false);

// Motor: vez, relógio, desistência, tempo
const mp = new MotorPartida({ regrasId: "classico", tempo: "1+0" });
assert.equal(mp.jogar(J("e7e5"), "pretas", 0).ok, false);
assert.ok(mp.jogar(J("e2e4"), "brancas", 0).ok);
assert.ok(mp.jogar(J("e7e5"), "pretas", 1000).ok);
assert.equal(mp.verificarTempo(1000 + 60001).tipo, "tempo");
const mp2 = MotorPartida.desserializar(JSON.parse(JSON.stringify(mp.serializar())));
assert.equal(mp2.resultado.vencedor, "pretas");
assert.equal(mp2.visao().historico.length, 2);

console.log("✔ todos os testes de regras/motor passaram");

// ---------------- Bot ----------------
import { escolherJogada } from "../js/regras/classicoBusca.js";
const ser = (fen) => R.serializar(R.estadoInicial(fen));
// Mate em 1: Dh5xf7# (posição do mate do pastor, antes do lance)
const pastor = jogar(e, ...["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6"].map(J));
for (const nivel of ["medio", "dificil"]) {
  const r = escolherJogada(R.serializar(pastor), nivel);
  assert.deepEqual(r.jogada, { de: "h5", para: "f7" }, `${nivel} deveria achar o mate`);
}
// Captura de dama solta
const solta = ser("4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1");
assert.deepEqual(escolherJogada(solta, "medio").jogada, { de: "d1", para: "d5" });
// Defesa: pretas devem evitar o mate (não jogar algo que perde na hora)
const t0 = Date.now();
const r1 = escolherJogada(R.serializar(R.estadoInicial()), "dificil");
assert.ok(R.aplicar(R.estadoInicial(), r1.jogada).estado, "lance de abertura legal");
console.log(`  bot difícil na abertura: ${r1.jogada.de}${r1.jogada.para}, prof ${r1.info.profundidade}, ${r1.info.nos} nós, ${Date.now() - t0} ms`);
// Bot vs bot (fácil x médio) até o fim ou 120 lances: só lances legais
let partida = R.estadoInicial();
for (let i = 0; i < 120 && !R.resultado(partida); i++) {
  const r = escolherJogada(R.serializar(partida), i % 2 ? "facil" : "medio");
  const a = R.aplicar(partida, r.jogada);
  assert.ok(!a.erro, "bot jogou lance ilegal");
  partida = a.estado;
}
console.log(`  bot x bot: ${R.historico(partida).length} lances, resultado: ${JSON.stringify(R.resultado(partida))}`);
// Bot genérico (só interface)
import { jogadaGenerica } from "../js/jogo/botGenerico.js";
const gen = await jogadaGenerica(R, R.estadoInicial("4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1"));
assert.deepEqual(gen, { de: "d1", para: "d5" });
console.log("✔ testes do bot passaram");

// Desfazer no motor
const md = new MotorPartida({ regrasId: "classico", tempo: "livre" });
md.jogar(J("e2e4"), "brancas"); md.jogar(J("e7e5"), "pretas"); md.jogar(J("g1f3"), "brancas");
md.desfazer(2);
assert.equal(md.lances.length, 1); assert.equal(md.vezDe, "pretas");
assert.equal(md.visao().historico.join(" "), "e4");
md.desfazer(5);
assert.equal(md.lances.length, 0); assert.equal(md.vezDe, "brancas");
console.log("✔ desfazer ok");
