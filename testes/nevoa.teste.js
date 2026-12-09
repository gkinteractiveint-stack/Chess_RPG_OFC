/**
 * Testes do Xadrez de Névoa:
 *   • visão de cada lado (posição inicial, peões, peças deslizantes);
 *   • não existe xeque: rei pode ir para casa atacada, roque só pede caminho livre;
 *   • capturar o rei vence; en passant e promoção funcionam;
 *   • centenas de partidas aleatórias sem quebrar; bot honesto nos 3 níveis;
 *   • partida online pelo host com réplicas iguais.
 * Rodar: node testes/nevoa.teste.js
 */
import assert from "node:assert/strict";
import { Nevoa as N, casasVisiveis } from "../js/regras/nevoa.js";
import { historicoNevoa } from "../js/ui/nevoaUI.js";
import { MotorPartida } from "../js/jogo/motorPartida.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";

const COL = "abcdefgh";

function deFen(fen) {
  const [pos, vez, roque, ep] = fen.split(" ");
  const tab = Array(64).fill(null);
  pos.split("/").forEach((linha, k) => {
    let c = 0;
    for (const ch of linha) {
      if (/\d/.test(ch)) { c += +ch; continue; }
      tab[(7 - k) * 8 + c] = (ch === ch.toUpperCase() ? "w" : "b") + ch.toLowerCase();
      c++;
    }
  });
  return Object.freeze({
    ...N.estadoInicial(), tab, vez, roque: !roque || roque === "-" ? "" : roque,
    ep: ep && ep !== "-" ? COL.indexOf(ep[0]) + (+ep[1] - 1) * 8 : null,
  });
}
const todas = (est) => Object.keys(N.pecas(est)).flatMap((c) => N.jogadasLegais(est, c));
const destinos = (est, c) => N.jogadasLegais(est, c).map((j) => j.para).sort();
const jogar = (est, de, para, promocao) => {
  const r = N.aplicar(est, { de, para, promocao });
  assert.ok(!r.erro, `${de}-${para}: ${r.erro}`);
  return r.estado;
};

/* ---------------------------------------------------------- visão */
{
  const ini = N.estadoInicial();
  const vB = casasVisiveis(N.pecas(ini), "brancas");
  assert.equal(vB.size, 32, "brancas veem as fileiras 1 a 4");
  for (const c of vB) assert.ok(+c[1] <= 4, `casa ${c} não devia aparecer`);
  const vP = casasVisiveis(N.pecas(ini), "pretas");
  assert.equal(vP.size, 32);
  for (const c of vP) assert.ok(+c[1] >= 5);
  assert.equal(todas(ini).length, 20, "20 lances de abertura");

  // peão bloqueado enxerga quem bloqueia; bispo vê até a primeira peça
  const e = deFen("4k3/8/8/3q4/3P4/8/8/B3K3 w - -");
  const v = casasVisiveis(N.pecas(e), "brancas");
  assert.ok(v.has("d5"), "peão vê a dama que o bloqueia");
  assert.ok(v.has("c5") && v.has("e5"), "peão vê as diagonais");
  assert.ok(v.has("c3") && !v.has("f6"), "bispo a1 para no próprio peão d4");
  assert.ok(!v.has("e8"), "o rei preto está na névoa");
  // pretas: a dama vê o peão e as linhas dela
  const vp = casasVisiveis(N.pecas(e), "pretas");
  assert.ok(vp.has("d4") && !vp.has("d3"), "a dama para no peão");
  console.log("✔ visão de cada lado");
}

/* ---------------------------------------------------------- sem xeque */
{
  // rei pode andar para casa atacada
  const e = deFen("4k3/8/8/8/8/8/3r4/4K3 w - -");
  assert.ok(destinos(e, "e1").includes("d1"), "rei pode ir para casa atacada (sem xeque)");
  assert.equal(N.casaEmXeque(e), null);
  // roque mesmo atacado
  const r = deFen("4k3/8/8/8/8/8/4r3/R3K2R w KQ -");
  assert.ok(destinos(r, "e1").includes("g1") && destinos(r, "e1").includes("c1"), "roque só pede caminho livre");
  const depois = jogar(r, "e1", "g1");
  assert.equal(N.pecas(depois).f1?.tipo, "r");
  assert.equal(depois.roque, "");
  // capturar o rei vence
  assert.equal(N.resultado(jogar(deFen("4k3/p7/8/8/8/8/4r3/4K3 w - -"), "e1", "e2")), null, "capturar torre não acaba");
  const ultimo = jogar(jogar(deFen("4k3/8/8/8/8/8/8/4K2R w - -"), "h1", "h8"), "e8", "d8");
  const ganhou = jogar(ultimo, "h8", "d8");
  assert.deepEqual(N.resultado(ganhou), { tipo: "reiCapturado", vencedor: "brancas" });
  assert.ok(N.historico(ganhou).at(-1).endsWith("#"));
  assert.equal(todas(ganhou).length, 0, "depois do fim ninguém joga");
  console.log("✔ sem xeque, roque livre e vitória capturando o rei");
}

/* ---------------------------------------------------------- en passant / promoção */
{
  const e = deFen("4k3/8/8/3pP3/8/8/8/4K3 w - d6");
  assert.ok(destinos(e, "e5").includes("d6"));
  const d = jogar(e, "e5", "d6");
  assert.equal(N.pecas(d).d5, undefined, "en passant tira o peão do lado");
  const p = jogar(deFen("4k3/1P6/8/8/8/8/8/4K3 w - -"), "b7", "b8", "n");
  assert.equal(N.pecas(p).b8.tipo, "n");
  // 50 lances
  assert.deepEqual(N.resultado({ ...deFen("4k3/8/8/8/8/8/8/R3K3 w - -"), meio: 100 }), { tipo: "cinquentaLances", vencedor: null });
  assert.equal(N.resultado(deFen("4k3/8/8/8/8/8/8/4K3 w - -")).tipo, "materialInsuficiente");
  console.log("✔ en passant, promoção e empates");
}

/* ---------------------------------------------------------- histórico na névoa */
assert.deepEqual(historicoNevoa(["e4", "e5", "Nf3"], "brancas"), ["e4", "???", "Nf3"]);
assert.deepEqual(historicoNevoa(["e4", "e5", "Nf3"], "pretas"), ["???", "e5", "???"]);
assert.deepEqual(historicoNevoa(["e4"], null), ["e4"]);
assert.deepEqual(historicoNevoa(["e4", "e5"], "ninguem"), ["???", "???"]);

/* ---------------------------------------------------------- partidas aleatórias */
{
  const fins = {};
  for (let jogo = 0; jogo < 300; jogo++) {
    let est = N.estadoInicial();
    for (let k = 0; k < 400 && !N.resultado(est); k++) {
      const lista = todas(est);
      assert.ok(lista.length, "sem resultado, há lances");
      const j = lista[Math.floor(Math.random() * lista.length)];
      const vez = N.vezDe(est);
      // todo destino de um lance é visível para quem joga
      assert.ok(casasVisiveis(N.pecas(est), vez).has(j.para), "destino na névoa?");
      est = jogar(est, j.de, j.para, j.promocao ? "q" : undefined);
      const reis = Object.values(N.pecas(est)).filter((p) => p.tipo === "k").length;
      assert.ok(reis === 2 || N.resultado(est)?.tipo === "reiCapturado");
    }
    assert.deepEqual(N.desserializar(N.serializar(est)), est);
    const r = N.resultado(est);
    fins[r?.tipo || "limite"] = (fins[r?.tipo || "limite"] || 0) + 1;
  }
  assert.ok(fins.reiCapturado > 100, "em jogo aleatório, quase sempre um rei cai");
  console.log("✔ 300 partidas aleatórias", JSON.stringify(fins));
}

/* ---------------------------------------------------------- bot */
{
  for (const nivel of ["facil", "medio", "dificil"]) {
    let est = N.estadoInicial();
    for (let k = 0; k < 60 && !N.resultado(est); k++) {
      const t0 = Date.now();
      const j = await N.jogadaBot(est, nivel);
      assert.ok(Date.now() - t0 < 3000, `bot ${nivel} demorou demais`);
      est = jogar(est, j.de, j.para, j.promocao);
    }
  }
  // captura o rei à vista
  const e = deFen("4k3/8/8/8/8/8/8/4K2R w - -");
  const j1 = await N.jogadaBot(jogar(jogar(e, "h1", "h7"), "e8", "e7"), "facil");
  assert.ok(j1, "bot joga");
  const visto = deFen("4k2R/8/8/8/8/8/8/4K3 w - -");
  assert.deepEqual(await N.jogadaBot(visto, "facil"), { de: "h8", para: "e8" }, "bot captura o rei quando vê");
  // pega a dama de graça e foge do perigo visível
  const dama = deFen("4k3/8/8/3q4/8/8/8/3RK3 w - -");
  assert.deepEqual(await N.jogadaBot(dama, "medio"), { de: "d1", para: "d5" }, "bot pega a dama");
  // bot honesto: a mesma escolha com ou sem peças escondidas fora da vista dele
  const a = deFen("4k3/8/8/8/8/8/PPP5/1K6 w - -");
  const b = deFen("r3k2q/8/8/8/8/8/PPP5/1K6 w - -");
  const vb = casasVisiveis(N.pecas(b), "brancas");
  assert.ok(!vb.has("a8") && !vb.has("h8"));
  const orig = Math.random;
  Math.random = () => 0.5;
  assert.deepEqual(await N.jogadaBot(a, "dificil"), await N.jogadaBot(b, "dificil"), "bot não espia a névoa");
  Math.random = orig;

  const motor = new MotorPartida({ regrasId: "nevoa", tempo: "livre" });
  assert.ok(motor.jogar({ de: "e2", para: "e4" }, "brancas").ok);
  assert.equal(motor.visao().xeque, null);
  console.log("✔ bot honesto nos 3 níveis e motor da partida");
}

/* ---------------------------------------------------------- online */
{
  const banco = {
    agora: () => Date.now(), atualizar: async () => {}, gravar: async () => {}, remover: async () => {},
    aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {}, ouvirFilhos: () => () => {},
  };
  const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  globalThis.location ??= { search: "" };
  const host = new HostSala({ banco, salaId: "NEVOA1", meuId: "h", meuNome: "Host",
    config: { nome: "Névoa", variante: "nevoa", tempo: "livre", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica" } });
  const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host" });
  await ch.iniciar();
  const [a, b] = criarParLocal();
  host.novaConexao(a, { id: "a" });
  const ca = new ClienteSala({ transporte: b, meuId: "a", meuNome: "Ana" });
  await ca.iniciar(); await espera();
  ch.sentar("brancas"); await espera();
  ca.sentar(); await espera();
  const est = (c) => N.desserializar(c.estado.partida.tabuleiro);
  let feitos = 0;
  for (let k = 0; k < 30 && !N.resultado(est(ch)); k++) {
    const e = est(ch);
    const c = N.vezDe(e) === "brancas" ? ch : ca;
    c.jogar(await N.jogadaBot(e, "facil")); await espera();
    feitos++;
    assert.equal(ch.estado.partida.lances.length, feitos, "o host aceitou o lance");
  }
  assert.deepEqual(est(ch), est(ca), "as duas réplicas veem o mesmo tabuleiro");
  await host.encerrar();
  console.log(`✔ online: ${feitos} lances pelo host, réplicas iguais`);
}

console.log("\nXadrez de Névoa: tudo certo ✔");
process.exit(0);
