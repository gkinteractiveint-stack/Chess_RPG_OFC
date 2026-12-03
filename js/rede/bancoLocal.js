/**
 * bancoLocal.js — "Firebase de mentirinha" para o MODO DEMONSTRAÇÃO.
 *
 * Guarda a árvore inteira em localStorage. Abas do mesmo navegador enxergam as
 * mesmas salas: o evento "storage" avisa as outras abas de cada mudança.
 * Toda escrita passa por navigator.locks (Web Locks), então duas abas nunca
 * sobrescrevem a escrita uma da outra — inclusive a transação da Etapa 4.
 *
 * Limitação óbvia: só funciona entre abas do MESMO navegador/computador.
 * Para jogar com outra pessoa, configure o Firebase (veja docs/FIREBASE.md).
 */

const CHAVE = "xadrez.bancoLocal";
const TRAVA = "xadrez.bancoLocal.trava";

/* -------------------------------------------------- utilitários de árvore */
const partes = (c) => String(c).split("/").filter(Boolean);
const clonar = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

function obter(arvore, c) {
  let no = arvore;
  for (const p of partes(c)) {
    if (no == null || typeof no !== "object") return null;
    no = no[p];
  }
  return no === undefined ? null : no;
}

/** Grava (ou remove, se v == null) e limpa nós que ficaram vazios — como o Firebase. */
function definir(arvore, c, v) {
  const ps = partes(c);
  if (!ps.length) return v ?? {};
  const pilha = [];
  let no = arvore;
  for (let i = 0; i < ps.length - 1; i++) {
    if (no[ps[i]] == null || typeof no[ps[i]] !== "object") no[ps[i]] = {};
    pilha.push([no, ps[i]]);
    no = no[ps[i]];
  }
  const ultima = ps[ps.length - 1];
  if (v == null) delete no[ultima]; else no[ultima] = clonar(v);
  for (let i = pilha.length - 1; i >= 0; i--) {
    const [pai, k] = pilha[i];
    if (pai[k] && typeof pai[k] === "object" && !Object.keys(pai[k]).length) delete pai[k];
  }
  return arvore;
}

let contador = 0;
/** Chave ordenável pelo tempo (como as do push() do Firebase). */
function novaChave() {
  contador = (contador + 1) % 1296;
  return Date.now().toString(36).padStart(9, "0") + contador.toString(36).padStart(2, "0") +
    Math.random().toString(36).slice(2, 6);
}

/* -------------------------------------------------- implementação */
export class BancoLocal {
  constructor() {
    this.tipo = "local";
    this.ouvintes = new Set();    // { caminho, cb, ultimo }
    this.ouvintesFilhos = new Set(); // { caminho, cb, vistos:Set }
    this.desconexao = new Map();  // caminho → {acao, valor}
  }

  async iniciar() {
    window.addEventListener("storage", (e) => { if (e.key === CHAVE) this.notificar(); });
    // Ao fechar a aba, executa os "onDisconnect" registrados (síncrono, sem trava).
    window.addEventListener("pagehide", () => {
      if (!this.desconexao.size) return;
      const arv = this.carregar();
      for (const [c, op] of this.desconexao) this.aplicarOp(arv, c, op);
      this.salvar(arv);
    });
    // Faxina: salas abandonadas há mais de 2 minutos (aba que travou, etc.).
    await this.mutar((arv) => {
      const agora = Date.now();
      for (const no of ["rooms", "lobby"]) {
        for (const [id, s] of Object.entries(arv[no] || {})) {
          if (!s?.ultimoSinal || agora - s.ultimoSinal > 120000) definir(arv, `${no}/${id}`, null);
        }
      }
    });
  }

  agora() { return Date.now(); }

  carregar() {
    try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { return {}; }
  }

  salvar(arv) {
    try { localStorage.setItem(CHAVE, JSON.stringify(arv)); } catch (e) { console.warn("bancoLocal cheio?", e); }
  }

  /** Executa fn(arvore) com exclusividade entre abas e notifica os ouvintes. */
  async mutar(fn) {
    const executar = () => {
      const arv = this.carregar();
      const r = fn(arv);
      this.salvar(arv);
      return r;
    };
    const r = navigator.locks ? await navigator.locks.request(TRAVA, executar) : executar();
    queueMicrotask(() => this.notificar()); // o "storage" não dispara na própria aba
    return r;
  }

  aplicarOp(arv, c, { acao, valor }) {
    if (acao === "remover") definir(arv, c, null);
    else if (acao === "gravar") definir(arv, c, valor);
    else for (const [k, v] of Object.entries(valor || {})) definir(arv, `${c}/${k}`, v);
  }

  async ler(c) { return clonar(obter(this.carregar(), c)); }
  gravar(c, v) { return this.mutar((a) => { definir(a, c, v); }); }
  remover(c) { return this.mutar((a) => { definir(a, c, null); }); }
  atualizar(c, v) { return this.mutar((a) => this.aplicarOp(a, c, { acao: "atualizar", valor: v })); }

  async empurrar(c, v) {
    const k = novaChave();
    await this.mutar((a) => { definir(a, `${c}/${k}`, v); });
    return k;
  }

  ouvir(c, cb) {
    const o = { caminho: c, cb, ultimo: undefined };
    this.ouvintes.add(o);
    queueMicrotask(() => this.entregar(o, this.carregar()));
    return () => this.ouvintes.delete(o);
  }

  ouvirFilhos(c, cb) {
    const o = { caminho: c, cb, vistos: new Set() };
    this.ouvintesFilhos.add(o);
    queueMicrotask(() => this.entregarFilhos(o, this.carregar()));
    return () => this.ouvintesFilhos.delete(o);
  }

  entregar(o, arv) {
    if (!this.ouvintes.has(o)) return;
    const v = obter(arv, o.caminho);
    const json = JSON.stringify(v);
    if (json === o.ultimo) return;
    o.ultimo = json;
    o.cb(clonar(v));
  }

  entregarFilhos(o, arv) {
    if (!this.ouvintesFilhos.has(o)) return;
    const filhos = obter(arv, o.caminho) || {};
    const chaves = Object.keys(filhos).sort();
    // Filho que sumiu pode reaparecer depois (ex.: cliente que reconecta pelo relay).
    for (const k of o.vistos) if (!(k in filhos)) o.vistos.delete(k);
    for (const k of chaves) {
      if (o.vistos.has(k)) continue;
      o.vistos.add(k);
      o.cb(k, clonar(filhos[k]));
    }
  }

  notificar() {
    const arv = this.carregar();
    for (const o of this.ouvintes) this.entregar(o, arv);
    for (const o of this.ouvintesFilhos) this.entregarFilhos(o, arv);
  }

  async aoDesconectar(c, op) { this.desconexao.set(c, op); }
  async cancelarAoDesconectar(c) { this.desconexao.delete(c); }

  async transacao(c, fn) {
    return this.mutar((arv) => {
      const atual = clonar(obter(arv, c));
      const novo = fn(atual);
      if (novo === undefined) return { confirmada: false, valor: atual };
      definir(arv, c, novo);
      return { confirmada: true, valor: clonar(novo) };
    });
  }
}
