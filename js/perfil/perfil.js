/**
 * perfil.js — Dados do jogador salvos no aparelho (localStorage):
 * moedas, itens comprados/equipados, estatísticas e histórico recente.
 *
 *   obterPerfil()                  cópia somente-leitura do perfil
 *   registrarPartida(dados)        soma estatísticas e paga as moedas → recompensa
 *   comprar(id) / equipar(id)      lojinha
 *   aplicarVisual()                pinta tabuleiro, peças e arena com o que está equipado
 *   aoMudarPerfil(fn)              avisa a interface (moedas no topo etc.)
 *
 * Tudo passa por salvar(); se o navegador bloquear o armazenamento (modo
 * privado), o jogo segue funcionando só na memória.
 * A cópia na nuvem (conta Google) fica em nuvem.js: ela recebe cada salvamento
 * por definirSincronizador() e devolve o perfil da conta com substituirPerfil().
 */
import { ITEM, ITENS, PADRAO, RECOMPENSAS } from "./catalogo.js";

const CHAVE = "xadrez.perfil";
const MAX_HISTORICO = 20;
const ouvintes = new Set();

/**
 * @param {boolean} [boasVindas=true]  false ao sair da conta: o presente de
 *   boas-vindas já foi dado neste aparelho (senão sair/entrar viraria moeda grátis).
 */
function novoPerfil(boasVindas = true) {
  const bonus = boasVindas ? RECOMPENSAS.INICIAIS : 0;
  return {
    v: 1,
    criadoEm: Date.now(),
    atualizadoEm: 0,  // relógio do último salvamento: decide quem é mais novo (aparelho × nuvem)
    contaUid: "",     // conta Google dona deste perfil ("" = visitante, só neste aparelho)
    bonusInicial: bonus,
    moedas: bonus,
    moedasGanhas: bonus,
    possui: ITENS.filter((i) => i.preco === 0).map((i) => i.id),
    equipado: { ...PADRAO },
    stats: {
      partidas: 0, vitorias: 0, derrotas: 0, empates: 0,
      seqAtual: 0, seqMelhor: 0,
      bot: {}, // nível → { v, d, e }
      online: { v: 0, d: 0, e: 0 },
      batalhasV: 0, batalhasD: 0, reisDerrubados: 0, xequeMates: 0,
    },
    ultimaVitoriaDia: "",
    historico: [], // { data, modo, nivel?, resultado, adversario, motivo, moedas }
    chaves: [],    // partidas online já pagas (não paga duas vezes a mesma)
  };
}

/** O banco da nuvem guarda listas como objetos {0:..,1:..} e apaga as vazias. */
const lista = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []);

/**
 * Completa um perfil lido (do aparelho ou da nuvem) com os valores padrão:
 * campos novos de versões futuras ganham valor inicial. null se não for perfil.
 */
export function normalizarPerfil(bruto) {
  if (bruto?.v !== 1) return null;
  const p = novoPerfil();
  const st = bruto.stats || {};
  return {
    ...p, ...bruto,
    // perfis de antes deste campo ganharam as boas-vindas
    bonusInicial: bruto.bonusInicial ?? RECOMPENSAS.INICIAIS,
    stats: { ...p.stats, ...st, bot: { ...(st.bot || {}) }, online: { ...p.stats.online, ...(st.online || {}) } },
    equipado: { ...p.equipado, ...(bruto.equipado || {}) },
    possui: [...new Set([...p.possui, ...lista(bruto.possui)])],
    historico: lista(bruto.historico),
    chaves: lista(bruto.chaves),
  };
}

let perfil = carregar();

function carregar() {
  try {
    const p = normalizarPerfil(JSON.parse(localStorage.getItem(CHAVE) || "null"));
    if (p) return p;
  } catch { /* corrompido ou bloqueado: começa do zero */ }
  return novoPerfil();
}

let relogio = () => Date.now();
let sincronizar = null;

/** nuvem.js: relógio do servidor (aparelhos com hora errada não "ganham" a briga). */
export function definirRelogio(fn) { relogio = fn; }
/** nuvem.js: recebe uma cópia do perfil a cada salvamento. */
export function definirSincronizador(fn) { sincronizar = fn; }

function salvar({ daNuvem = false } = {}) {
  if (!daNuvem) perfil.atualizadoEm = Math.max(relogio(), (perfil.atualizadoEm || 0) + 1);
  try { localStorage.setItem(CHAVE, JSON.stringify(perfil)); } catch { /* sem armazenamento */ }
  for (const fn of ouvintes) { try { fn(obterPerfil()); } catch (e) { console.error(e); } }
  if (!daNuvem && sincronizar) { try { sincronizar(obterPerfil()); } catch (e) { console.error(e); } }
}

/**
 * Troca o perfil inteiro (nuvem.js: ao entrar na conta, ao chegar uma versão
 * mais nova de outro aparelho ou ao sair).
 * @param {object} novo
 * @param {{daNuvem?: boolean}} [o]  daNuvem: veio da nuvem, não precisa reenviar
 */
export function substituirPerfil(novo, o = {}) {
  perfil = normalizarPerfil(novo) || novoPerfil(false);
  salvar(o);
  aplicarVisual();
}

/** Perfil zerado de visitante, sem as boas-vindas (usado ao sair da conta). */
export function perfilVisitante() { return novoPerfil(false); }

/**
 * Junta o progresso feito como visitante neste aparelho a uma conta que já
 * existia (criada em outro aparelho). Soma moedas e estatísticas, une itens
 * e histórico. As moedas de boas-vindas do visitante não entram: senão cada
 * aparelho novo daria 50 moedas grátis para a mesma conta.
 */
export function mesclarPerfis(contaBruta, visitanteBruto) {
  const a = normalizarPerfil(contaBruta) || novoPerfil();
  const g = normalizarPerfil(visitanteBruto) || novoPerfil(false);
  const extra = (n) => Math.max(0, n - (g.bonusInicial || 0));
  const sa = a.stats, sg = g.stats;
  const soma = (k) => (sa[k] || 0) + (sg[k] || 0);
  const bot = { ...sa.bot };
  for (const [n, x] of Object.entries(sg.bot)) {
    const y = bot[n] || { v: 0, d: 0, e: 0 };
    bot[n] = { v: y.v + (x.v || 0), d: y.d + (x.d || 0), e: y.e + (x.e || 0) };
  }
  const possuiTudo = [...new Set([...a.possui, ...g.possui])];
  return {
    ...a,
    criadoEm: Math.min(a.criadoEm || Date.now(), g.criadoEm || Date.now()),
    moedas: a.moedas + extra(g.moedas),
    moedasGanhas: a.moedasGanhas + extra(g.moedasGanhas),
    possui: possuiTudo,
    stats: {
      ...sa,
      partidas: soma("partidas"), vitorias: soma("vitorias"), derrotas: soma("derrotas"), empates: soma("empates"),
      batalhasV: soma("batalhasV"), batalhasD: soma("batalhasD"),
      reisDerrubados: soma("reisDerrubados"), xequeMates: soma("xequeMates"),
      seqMelhor: Math.max(sa.seqMelhor, sg.seqMelhor),
      bot,
      online: { v: sa.online.v + sg.online.v, d: sa.online.d + sg.online.d, e: sa.online.e + sg.online.e },
    },
    ultimaVitoriaDia: g.ultimaVitoriaDia === hoje() ? hoje() : a.ultimaVitoriaDia,
    historico: [...a.historico, ...g.historico].sort((x, y) => y.data - x.data).slice(0, MAX_HISTORICO),
    chaves: [...new Set([...a.chaves, ...g.chaves])].slice(-30),
  };
}

/** Cópia profunda: a interface nunca mexe no original. */
export function obterPerfil() { return structuredClone(perfil); }

/** Chama fn(perfil) sempre que algo mudar. Retorna a função para cancelar. */
export function aoMudarPerfil(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }

export function possui(id) { return perfil.possui.includes(id); }
export function equipado(cat) { return ITEM[perfil.equipado[cat]] || ITEM[PADRAO[cat]]; }

/* ------------------------------------------------------------------ loja */

/** @returns {{ok:true}|{erro:string}} */
export function comprar(id) {
  const item = ITEM[id];
  if (!item) return { erro: "Item não existe" };
  if (possui(id)) return { erro: "Você já tem esse item" };
  if (perfil.moedas < item.preco) return { erro: `Faltam ${item.preco - perfil.moedas} moedas` };
  perfil.moedas -= item.preco;
  perfil.possui.push(id);
  perfil.equipado[item.cat] = id; // comprou, já veste
  salvar();
  aplicarVisual();
  return { ok: true };
}

export function equipar(id) {
  const item = ITEM[id];
  if (!item || !possui(id)) return { erro: "Você ainda não tem esse item" };
  perfil.equipado[item.cat] = id;
  salvar();
  aplicarVisual();
  return { ok: true };
}

/* ------------------------------------------------------------------ partidas */

/**
 * Conta as batalhas RPG que "minha cor" venceu/perdeu, lendo o histórico
 * (lances com ⚔✔ = atacante ganhou, ⚔✖ = defesa segurou). Os lances
 * alternam cores a partir das brancas. Como lê o histórico FINAL, desfazer
 * lances contra o bot não deixa "farmar" batalhas.
 */
export function contarBatalhas(historico, minhaCor) {
  let v = 0, d = 0;
  (historico || []).forEach((san, i) => {
    if (typeof san !== "string" || !san.includes("⚔")) return;
    const atacante = i % 2 === 0 ? "brancas" : "pretas";
    const venceu = san.includes("✔") ? atacante : atacante === "brancas" ? "pretas" : "brancas";
    if (venceu === minhaCor) v++; else d++;
  });
  return { v, d };
}

const hoje = () => new Date().toLocaleDateString("pt-BR");

/**
 * Registra o fim de uma partida que vale para o perfil (contra o bot ou online).
 * @param {object} o
 * @param {"bot"|"online"} o.modo
 * @param {"vitoria"|"derrota"|"empate"} o.resultado
 * @param {string} [o.nivel]        nível do bot
 * @param {string} [o.adversario]
 * @param {string} [o.motivo]       "por xeque-mate"...
 * @param {string} [o.tipoFim]      tipo do resultado (xequeMate, regicidio...)
 * @param {number} o.lances         quantos lances a partida teve
 * @param {{v:number,d:number}} [o.batalhas]
 * @param {string} [o.chave]        identificador único (online): não paga duas vezes
 * @returns {{total:number, linhas:{texto:string, valor:number}[], saldo:number}|null}
 */
export function registrarPartida(o) {
  if (o.chave) {
    if (perfil.chaves.includes(o.chave)) return null;
    perfil.chaves = [...perfil.chaves, o.chave].slice(-30);
  }
  const R = RECOMPENSAS, s = perfil.stats;
  const linhas = [];
  const vitoria = o.resultado === "vitoria", empate = o.resultado === "empate";
  const base = o.modo === "bot" ? (R.BOT[o.nivel] ?? R.BOT.medio) : R.ONLINE_VITORIA;
  const valeu = o.lances >= R.LANCES_MINIMOS || vitoria;

  // --- estatísticas
  s.partidas++;
  if (vitoria) { s.vitorias++; s.seqAtual++; s.seqMelhor = Math.max(s.seqMelhor, s.seqAtual); }
  else if (empate) { s.empates++; s.seqAtual = 0; }
  else { s.derrotas++; s.seqAtual = 0; }
  const chaveRes = vitoria ? "v" : empate ? "e" : "d";
  if (o.modo === "bot") {
    s.bot[o.nivel] ||= { v: 0, d: 0, e: 0 };
    s.bot[o.nivel][chaveRes]++;
  } else s.online[chaveRes]++;
  const bat = o.batalhas || { v: 0, d: 0 };
  s.batalhasV += bat.v;
  s.batalhasD += bat.d;
  const derrubouRei = vitoria && o.tipoFim === "regicidio";
  if (derrubouRei) s.reisDerrubados++;
  if (vitoria && o.tipoFim === "xequeMate") s.xequeMates++;

  // --- moedas
  const rotulo = o.modo === "bot" ? `contra o bot (${o.nomeNivel || o.nivel})` : "online";
  if (vitoria) linhas.push({ texto: `Vitória ${rotulo}`, valor: base });
  else if (empate && valeu) linhas.push({ texto: `Empate ${rotulo}`, valor: Math.round(base * R.EMPATE_FRACAO) });
  else if (valeu) linhas.push({ texto: "Participação", valor: R.DERROTA });
  if (bat.v && valeu) linhas.push({ texto: `Batalhas vencidas × ${bat.v}`, valor: bat.v * R.BATALHA_VENCIDA });
  if (derrubouRei) linhas.push({ texto: "Rei derrubado em batalha", valor: R.REI_DERRUBADO });
  if (vitoria && perfil.ultimaVitoriaDia !== hoje()) {
    perfil.ultimaVitoriaDia = hoje();
    linhas.push({ texto: "Primeira vitória do dia", valor: R.PRIMEIRA_VITORIA_DIA });
  }
  if (vitoria && s.seqAtual >= 3) linhas.push({ texto: `Sequência de ${s.seqAtual} vitórias`, valor: R.SEQUENCIA });

  const total = linhas.reduce((a, l) => a + l.valor, 0);
  perfil.moedas += total;
  perfil.moedasGanhas += total;
  perfil.historico = [{
    data: Date.now(), modo: o.modo, nivel: o.nivel, resultado: o.resultado,
    adversario: o.adversario || "", motivo: o.motivo || "", moedas: total,
  }, ...perfil.historico].slice(0, MAX_HISTORICO);
  salvar();
  return { total, linhas, saldo: perfil.moedas };
}

/* ------------------------------------------------------------------ visual */

/** Gradientes SVG das peças de cada estilo (#g-brancas-<id> etc.). */
function instalarGradientes() {
  const defs = document.querySelector("#defs-pecas defs");
  if (!defs || defs.querySelector("[data-skin]")) return;
  const grad = (id, cores, radial) => radial
    ? `<radialGradient id="${id}" data-skin cx=".35" cy=".35" r=".7">${cores.map((c, i) => `<stop offset="${[0, 0.5, 1][i]}" stop-color="${c}"/>`).join("")}</radialGradient>`
    : `<linearGradient id="${id}" data-skin x1="0" y1="0" x2="1" y2="0.35">${cores.map((c, i) => `<stop offset="${[0, 0.45, 1][i]}" stop-color="${c}"/>`).join("")}</linearGradient>`;
  let html = "";
  for (const it of ITENS.filter((i) => i.cat === "pecas")) {
    html += grad(`g-brancas-${it.id}`, it.brancas) + grad(`g-pretas-${it.id}`, it.pretas)
      + grad(`g-joia-brancas-${it.id}`, it.joiaB, true) + grad(`g-joia-pretas-${it.id}`, it.joiaP, true);
  }
  defs.insertAdjacentHTML("beforeend", html);
}

/**
 * Variáveis CSS de um item (servem tanto para a página inteira quanto para a
 * miniatura na loja: a variável mais próxima vence).
 */
export function varsDoItem(item) {
  if (!item) return {};
  switch (item.cat) {
    case "tabuleiro": return { "--casa-clara": item.clara, "--casa-escura": item.escura };
    case "pecas": return {
      "--pc-brancas": `url(#g-brancas-${item.id})`, "--pc-pretas": `url(#g-pretas-${item.id})`,
      "--pc-joia-brancas": `url(#g-joia-brancas-${item.id})`, "--pc-joia-pretas": `url(#g-joia-pretas-${item.id})`,
    };
    case "arena": return {
      "--ceu-a": item.ceu[0], "--ceu-b": item.ceu[1], "--ceu-c": item.ceu[2], "--ceu-d": item.ceu[3], "--ceu-e": item.ceu[4],
      "--monte": item.monte, "--chao-a": item.chao[0], "--chao-b": item.chao[1],
      "--lua-a": item.lua[0], "--lua-b": item.lua[1], "--lua-c": item.lua[2],
    };
    default: return {};
  }
}

export function estiloDoItem(item) {
  return Object.entries(varsDoItem(item)).map(([k, v]) => `${k}:${v}`).join(";");
}

/** Aplica tabuleiro, peças e arena equipados na página toda. */
export function aplicarVisual() {
  if (typeof document === "undefined") return; // testes no Node
  instalarGradientes();
  const raiz = document.documentElement.style;
  for (const cat of ["tabuleiro", "pecas", "arena"]) {
    for (const [k, v] of Object.entries(varsDoItem(equipado(cat)))) raiz.setProperty(k, v);
  }
}
