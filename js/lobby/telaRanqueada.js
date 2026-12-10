/**
 * telaRanqueada.js — Tela da ranqueada: o seu elo, o modo (só os ranqueados)
 * e "Procurar partida". Procurando: radar com o tempo e Cancelar. Achou: o
 * duelo (você × adversário) aparece e a partida abre sozinha.
 *
 * A sala em si (host/cliente/jogador da mesa) é com o main.js (aoAchar).
 */
import { MODOS_RANQUEADA, eloDe, emblemaElo } from "../perfil/elos.js";
import { ranqueadaAtual, aoMudarPerfil, avatarParaRede, avatarDeRede, emojisDeAvatar } from "../perfil/perfil.js";
import { seletorVariante, ativarSeletorVariante } from "../ui/seletorVariante.js";
import { cartaoElo, abrirElos } from "../ui/ranqueadaUI.js";
import { BuscaRanqueada } from "./buscaRanqueada.js";
import { nomeAleatorio } from "../sala/botsMesa.js";
import { obterBanco } from "../rede/banco.js";
import { meuId } from "../sala/identidade.js";
import { obterRegras } from "../regras/index.js";
import { tocar } from "../ui/som.js";
import { toast } from "../ui/toast.js";

const CHAVE_MODO = "xadrez.modoRanqueada";
const armazenamento = {
  ler(chave, padrao = "") { try { return localStorage.getItem(chave) ?? padrao; } catch { return padrao; } },
  gravar(chave, valor) { try { localStorage.setItem(chave, valor); } catch { /* segue sem salvar */ } },
};
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const relogio = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export class TelaRanqueada {
  /**
   * @param {object} o
   * @param {HTMLElement} o.tela
   * @param {() => string} o.apelido
   * @param {() => void} o.aoVoltar
   * @param {(par: object, ctx: {variante: string, eu: object}) => Promise<boolean>} o.aoAchar
   *        true = a partida abriu; false = deu errado (a busca recomeça)
   */
  constructor({ tela, apelido, aoVoltar, aoAchar }) {
    this.tela = tela;
    this.apelido = apelido;
    this.aoVoltar = aoVoltar;
    this.aoAchar = aoAchar;
    this.busca = null;
    this.timer = null;
    this.aberta = false;
    aoMudarPerfil(() => { if (this.aberta && !this.busca && !this.achou) this.desenharElo(); });
  }

  get variante() {
    return this.tela.querySelector("input[name=variante]:checked")?.value || MODOS_RANQUEADA[0];
  }

  abrir({ procurar = false } = {}) {
    this.aberta = true;
    this.achou = false;
    const salvo = armazenamento.ler(CHAVE_MODO, MODOS_RANQUEADA[0]);
    this.tela.innerHTML = `
      <div class="ranq">
        <div class="ranq-topo">
          <button class="botao secundario ranq-voltar" type="button">← Voltar</button>
          <h1 class="ranq-titulo">🏆 Ranqueada</h1>
        </div>
        <div class="ranq-elo"></div>
        <div class="ranq-escolha">
          ${seletorVariante("ranqueada", MODOS_RANQUEADA.includes(salvo) ? salvo : MODOS_RANQUEADA[0], MODOS_RANQUEADA)}
          <button class="botao primario ranq-procurar" type="button">⚔ Procurar partida</button>
        </div>
        <div class="ranq-busca" hidden></div>
        <button class="ranq-ver-elos" type="button">🏆 Ver todos os elos</button>
      </div>`;
    ativarSeletorVariante(this.tela);
    this.desenharElo();
    this.tela.querySelector(".ranq-voltar").onclick = () => { tocar("pop"); this.fechar(); this.aoVoltar(); };
    this.tela.querySelector(".ranq-procurar").onclick = () => this.procurar();
    this.tela.querySelector(".ranq-ver-elos").onclick = () => { tocar("pop"); abrirElos(ranqueadaAtual().trofeus); };
    this.tela.querySelector(".ranq-escolha").addEventListener("change", () => armazenamento.gravar(CHAVE_MODO, this.variante));
    if (procurar) this.procurar();
  }

  desenharElo() {
    const r = ranqueadaAtual();
    const caixa = this.tela.querySelector(".ranq-elo");
    if (!caixa) return;
    caixa.innerHTML = cartaoElo(r);
  }

  /** Começa (ou recomeça) a procurar. */
  async procurar() {
    if (this.busca) return;
    tocar("pop");
    const variante = this.variante;
    const r = ranqueadaAtual();
    const eu = { id: meuId(), nome: this.apelido(), trofeus: r.trofeus, seq: r.seq, av: null };
    this.estadoBusca(variante, eu);
    eu.av = await avatarPequeno();
    let banco;
    try {
      banco = await obterBanco();
    } catch (e) {
      console.error(e);
      toast(`Sem conexão com o servidor: ${e.message}`, "erro", 5000);
      this.pararBusca();
      return;
    }
    if (!this.busca) return; // cancelou enquanto conectava
    const busca = new BuscaRanqueada({
      banco, eu, variante,
      aoAchar: (par) => this.achar(par, variante, eu),
    });
    this.busca = busca;
    busca.iniciar().catch((e) => {
      console.error(e);
      if (this.busca !== busca) return;
      toast(`Não deu para procurar: ${e.message}`, "erro", 5000);
      this.pararBusca();
    });
  }

  /** Painel "procurando…" (radar, tempo, Cancelar). */
  estadoBusca(variante, eu) {
    this.busca = { cancelar() {}, segundos: 0 }; // marcador até o banco responder
    this.inicioBusca = Date.now();
    const info = eloDe(eu.trofeus);
    const painel = this.tela.querySelector(".ranq-busca");
    this.tela.querySelector(".ranq-escolha").hidden = true;
    this.tela.querySelector(".ranq")?.classList.add("buscando");
    painel.hidden = false;
    painel.innerHTML = `
      <div class="ranq-radar" style="--elo:${info.elo.cor}">
        <span class="radar-onda"></span><span class="radar-onda d2"></span><span class="radar-onda d3"></span>
        <span class="radar-centro">${emblemaElo(eu.trofeus, 72)}</span>
      </div>
      <p class="ranq-procurando">Procurando adversário<span class="pontinhos"></span></p>
      <p class="ranq-tempo">0:00</p>
      <p class="ranq-dica">${esc(obterRegras(variante).info.nome)} · ${info.nome}</p>
      <button class="botao secundario ranq-cancelar" type="button">Cancelar</button>`;
    painel.querySelector(".ranq-cancelar").onclick = () => { tocar("pop"); this.pararBusca(); };
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      const s = Math.floor((Date.now() - this.inicioBusca) / 1000);
      const t = painel.querySelector(".ranq-tempo");
      if (t) t.textContent = relogio(s);
      const d = painel.querySelector(".ranq-dica");
      if (d && s === 7) d.textContent = `${obterRegras(variante).info.nome} · ampliando para ${info.nome} e elos vizinhos`;
    }, 250);
  }

  pararBusca() {
    clearInterval(this.timer);
    this.busca?.cancelar();
    this.busca = null;
    if (!this.aberta) return;
    const painel = this.tela.querySelector(".ranq-busca");
    if (painel) { painel.hidden = true; painel.innerHTML = ""; }
    const escolha = this.tela.querySelector(".ranq-escolha");
    if (escolha) escolha.hidden = false;
    this.tela.querySelector(".ranq")?.classList.remove("buscando", "achou");
    this.desenharElo();
  }

  /** Achou alguém (ou ninguém apareceu e vem alguém da mesa): mostra o duelo e abre a partida. */
  async achar(par, variante, eu) {
    clearInterval(this.timer);
    this.busca = null;
    if (!this.aberta) return;
    if (par.bot) par = { ...par, papel: "host", codigo: null, cor: Math.random() < 0.5 ? "brancas" : "pretas", adv: adversarioDaMesa(eu) };
    this.achou = true;
    tocar("inicio");
    const painel = this.tela.querySelector(".ranq-busca");
    const lado = (p, classe, rotulo) => {
      const i = eloDe(p.trofeus);
      return `<div class="ranq-lado ${classe}" style="--elo:${i.elo.cor};--elo2:${i.elo.cor2}">
        <span class="ranq-lado-tag">${rotulo}</span>
        <span class="ranq-avatar">${avatarDeRede(p.av)}</span>
        <b class="ranq-lado-nome">${esc(p.nome)}</b>
        <span class="ranq-lado-elo">${i.nome}</span>
        <small class="ranq-lado-trofeus">🏆 ${p.trofeus}</small>
      </div>`;
    };
    this.tela.querySelector(".ranq")?.classList.add("achou");
    painel.innerHTML = `
      <p class="ranq-achou">Adversário encontrado!</p>
      <div class="ranq-vs">${lado(eu, "eu", "Você")}<span class="ranq-x"><i>VS</i></span>${lado(par.adv, "ele", "Adversário")}</div>
      <div class="ranq-abrindo"><span class="ranq-girando"></span>Abrindo a partida</div>
      <p class="ranq-modo">${esc(obterRegras(variante).info.nome)} · 10 min para cada</p>`;
    let ok = false;
    try {
      // a tela do duelo fica pelo menos um instante (a conexão anda junto, em paralelo)
      ok = await this.aoAchar(par, { variante, eu, vitrine: new Promise((r) => setTimeout(r, 1600)) });
    } catch (e) {
      console.error(e);
    }
    this.achou = false;
    this.tela.querySelector(".ranq")?.classList.remove("achou");
    if (ok || !this.aberta) return;
    // Não conectou: volta a procurar sozinho (ninguém fica sem partida).
    this.busca = null;
    this.procurar();
  }

  fechar() {
    this.aberta = false;
    clearInterval(this.timer);
    this.busca?.cancelar();
    this.busca = null;
  }
}

/** Alguém da mesa para jogar quando ninguém aparece: nome de gente, troféus perto dos seus. */
/** Quem vem da mesa usa um avatar da loja (os baratos aparecem mais, como na vida real). */
function avatarAleatorio() {
  const todos = emojisDeAvatar();
  return Math.random() < 0.45 ? todos[0] : todos[Math.floor(Math.random() * todos.length)];
}

/** Meu avatar para o adversário ver: a foto vai reduzida (~64 px) para o ticket ficar leve. */
async function avatarPequeno() {
  const av = avatarParaRede();
  if (!av.f) return av;
  try {
    const img = new Image();
    img.src = av.f;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 72;
    c.getContext("2d").drawImage(img, 0, 0, 72, 72);
    return { f: c.toDataURL("image/jpeg", 0.8) };
  } catch {
    return { e: "🙂" };
  }
}

function adversarioDaMesa(eu) {
  const variacao = Math.round(-70 + Math.random() * 110); // um pouco abaixo, às vezes acima
  const trofeus = Math.max(0, eu.trofeus + variacao);
  return {
    id: `bot-rq-${Math.random().toString(36).slice(2, 8)}`,
    nome: nomeAleatorio([eu.nome]),
    trofeus,
    seq: Math.random() < 0.25 ? 2 + Math.floor(Math.random() * 3) : Math.floor(Math.random() * 2),
    av: { e: avatarAleatorio() },
    mesa: true,
  };
}
