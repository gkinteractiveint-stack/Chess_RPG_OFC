/** Testes do Xadrez RPG (rode: node testes/rpg.teste.js). */
import assert from "node:assert/strict";
import { obterRegras } from "../js/regras/index.js";
import { MotorPartida } from "../js/jogo/motorPartida.js";

const R = obterRegras("rpg");

/** As fichas de vida têm que bater exatamente com as peças do tabuleiro. */
function conferir(estado) {
  const pecas = R.pecas(estado);
  assert.deepEqual(Object.keys(estado.uni).sort(), Object.keys(pecas).sort(), "uni ≠ tabuleiro");
  for (const p of Object.values(pecas)) assert.ok(p.hp > 0 && p.hp <= p.hpMax, "vida fora do intervalo");
}

function jogarLances(estado, lista) {
  for (const [de, para] of lista) {
    const r = R.aplicar(estado, { de, para });
    assert.ok(!r.erro, r.erro);
    estado = r.estado;
  }
  return estado;
}

/* --------------------------------------------- aceitar a captura (sem confronto) */
{
  let e = jogarLances(R.estadoInicial(), [["e2", "e4"], ["d7", "d5"]]);
  const r = R.aplicar(e, { de: "e4", para: "d5" });
  assert.ok(r.lance.pendente, "pretas têm contra-ataque → decisão pendente");
  e = r.estado;
  assert.equal(R.pendencia(e).tipo, "confronto");
  assert.equal(R.pendencia(e).cor, "pretas");
  assert.deepEqual(R.pendencia(e).equipes.atacantes.map((x) => x.casa)[0], "e4");
  assert.equal(R.jogadasLegais(e, "g8").length, 0, "nada de lances durante a pendência");
  assert.ok(R.responder(e, { confrontar: false }, "brancas").erro, "só o defensor decide");
  const r2 = R.responder(e, { confrontar: false }, "pretas");
  assert.equal(r2.lance.san, "exd5");
  e = r2.estado;
  assert.equal(R.pecas(e).d5.cor, "brancas");
  assert.equal(e.contra.pretas, 1, "recusar não gasta contra-ataque");
  assert.equal(e.inv.brancas, 1);
  assert.equal(R.vezDe(e), "pretas");
  conferir(e);
}

/* --------------------------------------------- confronto até o fim */
{
  let e = jogarLances(R.estadoInicial(), [["e2", "e4"], ["d7", "d5"]]);
  e = R.aplicar(e, { de: "e4", para: "d5" }).estado;
  e = R.responder(e, { confrontar: true }, "pretas").estado;
  assert.equal(e.contra.pretas, 0, "confrontar gasta 1 contra-ataque");
  let p = R.pendencia(e);
  assert.equal(p.tipo, "batalha");
  const b = p.batalha;
  // e4 cercado por d2? não: vizinhos de e4 = d3,e3,f3,d4,f4,d5,e5,f5 → nenhum aliado branco
  assert.equal(b.u.filter((x) => x.cor === "brancas").length, 1, "atacante sozinho");
  // d5 tem c6? não. vizinhos de d5: c6,d6,e6,c5,e5,c4,d4,e4 — vazios → defensor sozinho
  assert.equal(b.u.filter((x) => x.cor === "pretas").length, 1);
  let lance = null, voltas = 0;
  while (R.pendencia(e)) {
    const pp = R.pendencia(e);
    const r = R.responder(e, R.respostaBot(e, pp.cor), pp.cor);
    assert.ok(!r.erro, r.erro);
    e = r.estado; lance = r.lance || lance;
    assert.ok(++voltas < 200, "batalha infinita");
  }
  assert.ok(lance.batalha, "o lance traz o resultado da batalha");
  assert.ok(e.ultima?.fim, "a última batalha fica guardada para a tela");
  assert.match(lance.san, /⚔[✔✖]$/);
  assert.equal(R.vezDe(e), "pretas", "depois da batalha a vez é do adversário");
  conferir(e);
  // Venceu o atacante → ele está em d5; venceu o defensor → ele continua em d5. e4 fica vazio.
  const vencedor = R.pecas(e).d5;
  assert.equal(vencedor.cor, lance.batalha.capturou ? "brancas" : "pretas", "o vencedor está em d5");
  assert.ok(!R.pecas(e).e4, "e4 ficou vazio (o atacante andou ou morreu)");
  assert.ok(vencedor.hp < vencedor.hpMax, "o vencedor guarda o dano");
}

/* --------------------------------------------- equipes 3×3 e serialização */
{
  // Cavalo branco em c3 captura em d5 com vizinhos dos dois lados.
  let e = jogarLances(R.estadoInicial(), [["b1", "c3"], ["d7", "d5"], ["d2", "d4"], ["e7", "e6"], ["e2", "e4"], ["c7", "c6"]]);
  const r = R.aplicar(e, { de: "e4", para: "d5" });
  const eq = R.pendencia(r.estado).equipes;
  assert.ok(eq.atacantes.length >= 2 && eq.atacantes.length <= 3);
  assert.ok(eq.defensores.length >= 2 && eq.defensores.length <= 3);
  assert.ok(!eq.atacantes.some((x) => x.tipo === "k" && !x.lider), "rei não é ajudante por padrão");
  const copia = R.desserializar(R.serializar(r.estado));
  assert.deepEqual(copia, r.estado);
}

/* --------------------------------------------- contra-ataque a cada 3 investidas */
{
  const e0 = R.estadoInicial();
  // monta posição com muitas capturas possíveis para as brancas
  const s = JSON.parse(R.serializar(e0));
  s.contra = { brancas: 1, pretas: 0 };
  let e = R.desserializar(JSON.stringify(s));
  e = jogarLances(e, [["e2", "e4"], ["d7", "d5"], ["e4", "d5"], ["c7", "c6"], ["d5", "c6"], ["a7", "a6"], ["c6", "b7"]]);
  assert.equal(e.inv.brancas, 3);
  assert.equal(e.contra.brancas, 2, "3 investidas → +1 contra-ataque");
  conferir(e);
}

/* --------------------------------------------- motor: relógio parado na batalha */
{
  const m = new MotorPartida({ regrasId: "rpg", tempo: "1+0" });
  const t0 = 1_000_000;
  m.jogar({ de: "e2", para: "e4" }, "brancas", t0);
  m.jogar({ de: "d7", para: "d5" }, "pretas", t0 + 1000);
  const r = m.jogar({ de: "e4", para: "d5" }, "brancas", t0 + 2000);
  assert.ok(r.pendente);
  assert.equal(m.relogio.rodando, false, "relógio parado durante a decisão");
  assert.equal(m.lances.length, 2, "o lance pendente ainda não conta");
  assert.ok(!m.jogar({ de: "g8", para: "f6" }, "pretas", t0 + 3000).ok);
  m.responder({ confrontar: true }, "pretas", t0 + 60_000);
  let t = t0 + 60_000;
  while (m.pendencia) { const p = m.pendencia; t += 5000; assert.ok(m.responder(m.regras.respostaBot(m.estado, p.cor), p.cor, t).ok); }
  assert.equal(m.lances.length, 3);
  assert.equal(m.relogio.rodando, true, "relógio volta depois da batalha");
  assert.equal(m.verificarTempo(t + 100), null, "o tempo de batalha não conta no relógio");
  // desfazer volta para antes do lance da batalha
  m.desfazer(1, t + 200);
  assert.equal(m.lances.length, 2);
  assert.equal(R.pecas(m.estado).e4?.tipo, "p");
}

/* --------------------------------------------- fuzz: partidas aleatórias */
{
  let regicidios = 0, batalhas = 0;
  for (let jogo = 0; jogo < 120; jogo++) {
    let e = R.estadoInicial();
    for (let lance = 0; lance < 160 && !R.resultado(e); lance++) {
      const p = R.pendencia(e);
      if (p) {
        let resp = R.respostaBot(e, p.cor);
        if (p.tipo === "confronto" && Math.random() < 0.5) resp = { confrontar: true };
        if (p.tipo === "batalha" && Math.random() < 0.3) resp = { tipo: ["atacar", "poder", "defender"][Math.floor(Math.random() * 3)] };
        const r = R.responder(e, resp, p.cor);
        if (r.erro) { assert.match(r.erro, /poder/); continue; }
        if (r.lance?.batalha) batalhas++;
        e = r.estado;
        conferir(e);
        continue;
      }
      const vez = R.vezDe(e);
      const minhas = Object.entries(R.pecas(e)).filter(([, x]) => x.cor === vez);
      const todas = minhas.flatMap(([casa]) => R.jogadasLegais(e, casa));
      if (!todas.length) break;
      const capt = todas.filter((j) => j.captura);
      const pool = capt.length && Math.random() < 0.7 ? capt : todas; // prefere capturas: mais batalhas
      const j = pool[Math.floor(Math.random() * pool.length)];
      const r = R.aplicar(e, { de: j.de, para: j.para, promocao: j.promocao ? "q" : undefined });
      assert.ok(!r.erro, r.erro);
      e = r.estado;
      conferir(e);
    }
    if (R.resultado(e)?.tipo === "regicidio") regicidios++;
    assert.deepEqual(R.desserializar(R.serializar(e)), e);
  }
  assert.ok(batalhas > 20, `poucas batalhas no fuzz (${batalhas})`);
  console.log(`  fuzz: ${batalhas} batalhas, ${regicidios} regicídios`);
}

console.log("✔ testes do Xadrez RPG passaram");
