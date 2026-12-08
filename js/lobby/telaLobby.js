/**
 * telaLobby.js — Interface do lobby: lista de salas públicas em tempo real,
 * "Criar sala" e "Entrar por código".
 *
 * Cada sala aparece como:
 *   Sala do João · Clássico · 10+0 · Jogando · Fila 3/5 · 👁 4   [Entrar na fila] [Sentar] [Assistir]
 */
import { CONFIG } from "../config.js";
import { obterBanco, modoRede } from "../rede/banco.js";
import { ouvirSalasPublicas, normalizarCodigo } from "./lobby.js";
import { listarVariantes } from "../regras/index.js";
import { abrirModal } from "../ui/modal.js";
import { toast } from "../ui/toast.js";
import { tocar } from "../ui/som.js";
import { moedasAtuais } from "../perfil/perfil.js";
import { mesasAgora } from "../sala/botsMesa.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export class TelaLobby {
  /**
   * @param {object} o
   * @param {HTMLElement} o.tela
   * @param {() => string} o.apelido
   * @param {(codigo:string, intencao:"sentar"|"fila"|"assistir"|"auto") => void} o.aoEntrar
   * @param {(config:object) => void} o.aoCriar
   * @param {() => void} o.aoVoltar
   * @param {(slot:string) => void} o.aoJogarBot   sentar numa das mesas com bot esperando
   */
  constructor({ tela, apelido, aoEntrar, aoCriar, aoVoltar, aoJogarBot }) {
    this.tela = tela;
    this.apelido = apelido;
    this.aoEntrar = aoEntrar;
    this.aoCriar = aoCriar;
    this.aoJogarBot = aoJogarBot;
    $("#btn-criar", tela).onclick = () => this.criarSala();
    $("#btn-codigo", tela).onclick = () => this.entrarPorCodigo();
    $("#btn-lobby-voltar", tela).onclick = () => aoVoltar();
    $("#lista-salas", tela).addEventListener("click", (e) => {
      const b = e.target.closest("button[data-acao]");
      if (!b || b.disabled) return;
      tocar("pop");
      if (b.dataset.acao === "bot") this.aoJogarBot(b.dataset.slot);
      else this.aoEntrar(b.dataset.codigo, b.dataset.acao);
    });
  }

  async abrir() {
    const lista = $("#lista-salas", this.tela);
    lista.innerHTML = `<li class="sala-vazia carregando-lista">Conectando ao lobby…</li>`;
    const modo = modoRede();
    $("#lobby-aviso", this.tela).innerHTML = modo === "local" ? `
      <div class="aviso-demo"><strong>Modo demonstração:</strong> o Firebase ainda não está configurado em
      <code>js/config.js</code>, então as salas existem só neste navegador. Abra <strong>outra aba</strong>
      neste mesmo endereço para jogar contra você mesmo. Para jogar com outras pessoas, siga
      <code>docs/FIREBASE.md</code>.</div>` : "";
    try {
      this.banco = await obterBanco();
    } catch (e) {
      console.error(e);
      lista.innerHTML = `<li class="sala-vazia">😵 Não foi possível conectar ao lobby.<br><small>${esc(e.message)}</small></li>`;
      return;
    }
    this.parar?.();
    this.parar = ouvirSalasPublicas(this.banco, (salas) => this.desenhar(salas));
    // as mesas esperando trocam de gente com o tempo: redesenha de vez em quando
    clearInterval(this.relogio);
    this.relogio = setInterval(() => { if (this.ultimas) this.desenhar(this.ultimas); }, 30000);
  }

  fechar() {
    this.parar?.();
    this.parar = null;
    clearInterval(this.relogio);
    this.relogio = null;
  }

  desenhar(salas) {
    this.ultimas = salas;
    const lista = $("#lista-salas", this.tela);
    const variantes = Object.fromEntries(listarVariantes().map((v) => [v.id, v.nome]));
    const anteriores = new Set([...lista.querySelectorAll("[data-sala]")].map((li) => li.dataset.sala));
    // salas criadas por gente sempre em cima; as mesas dos bots (já abertas ou esperando) por último
    const ordem = [...salas.filter((s) => !s.bot), ...salas.filter((s) => s.bot)];
    lista.innerHTML = ordem.map((s) => {
      const jogando = s.status === "jogando";
      const fila = s.fila || 0;
      const vagas = s.vagasFila ?? CONFIG.VAGAS_FILA;
      // Com gente na fila, sentar direto seria furar a fila: só "Entrar na fila".
      const livre = (s.jogadores || 0) < 2 && fila === 0;
      const filaCheia = fila >= vagas;
      const aposta = Number(s.aposta) || 0;
      const semFichas = aposta > 0 && moedasAtuais() < aposta;
      return `
      <li class="sala ${anteriores.has(s.codigo) ? "" : "nova"}" data-sala="${esc(s.codigo)}">
        <div class="sala-info">
          <div class="sala-linha">
            <strong class="sala-nome">${esc(s.nome)}</strong><span class="ponto">·</span>
            <span>${esc(variantes[s.variante] || s.variante)}</span><span class="ponto">·</span>
            <span>${esc(s.tempo === "livre" ? "∞" : s.tempo)}</span><span class="ponto">·</span>
            <span class="estado-sala ${jogando ? "jogando" : "aguardando"}">${jogando ? "Jogando" : "Aguardando"}</span><span class="ponto">·</span>
            <span class="${filaCheia ? "fila-cheia" : ""}">Fila ${fila}/${vagas}</span><span class="ponto">·</span>
            <span>👁 ${s.espectadores || 0}</span>
            ${aposta ? `<span class="ponto">·</span><span class="selo-aposta" title="Cada jogador aposta ${aposta} fichas; quem vencer leva ${aposta * 2}">🎰 ${aposta} 🪙</span>` : ""}
          </div>
          <div class="sala-sub">👑 ${esc(s.hostName)} · ${s.jogadores || 0}/2 na mesa · código <b>${esc(s.codigo)}</b></div>
        </div>
        <div class="sala-acoes">
          ${semFichas ? `<button class="botao mini secundario" disabled title="Você tem ${moedasAtuais()} fichas">Precisa de 🪙 ${aposta}</button>`
            : livre ? `<button class="botao mini primario" data-acao="sentar" data-codigo="${esc(s.codigo)}">Sentar</button>`
            : `<button class="botao mini ${filaCheia ? "secundario" : "primario"}" data-acao="fila" data-codigo="${esc(s.codigo)}" ${filaCheia ? "disabled" : ""}>${filaCheia ? "Fila cheia" : "🎫 Entrar na fila"}</button>`}
          ${s.permiteEspectadores ? `<button class="botao mini secundario" data-acao="assistir" data-codigo="${esc(s.codigo)}">👁 Assistir</button>` : ""}
        </div>
      </li>`;
    }).join("") + this.htmlMesasBot(salas, variantes, anteriores);
  }

  /** As mesas com alguém esperando (bots) que ainda não viraram sala de verdade. */
  htmlMesasBot(salas, variantes, anteriores) {
    const ocupadas = new Set(salas.map((s) => s.bot).filter(Boolean));
    return mesasAgora().filter((m) => !ocupadas.has(m.slot)).map((m) => `
      <li class="sala sala-espera ${anteriores.has(m.id) ? "" : "nova"}" data-sala="${esc(m.id)}">
        <div class="sala-info">
          <div class="sala-linha">
            <strong class="sala-nome">${esc(m.nomeMesa)}</strong><span class="ponto">·</span>
            <span>${esc(variantes[m.variante] || m.variante)}</span><span class="ponto">·</span>
            <span>${esc(m.tempo)}</span><span class="ponto">·</span>
            <span class="estado-sala aguardando">Aguardando</span><span class="ponto">·</span>
            <span>Fila 0/${CONFIG.VAGAS_FILA}</span>
          </div>
          <div class="sala-sub">👑 ${esc(m.nome)} · 1/2 na mesa · esperando adversário</div>
        </div>
        <div class="sala-acoes">
          <button class="botao mini primario" data-acao="bot" data-slot="${esc(m.slot)}">Sentar</button>
        </div>
      </li>`).join("");
  }

  async criarSala() {
    tocar("pop");
    const apelido = this.apelido();
    const chipsTempo = CONFIG.CONTROLES_TEMPO.map((t) => `
      <label class="chip"><input type="radio" name="tempo" value="${t}" ${t === CONFIG.TEMPO_PADRAO ? "checked" : ""}/>
      <span>${t === "livre" ? "∞ Livre" : t}</span></label>`).join("");
    const saldo = moedasAtuais();
    const chipsAposta = CONFIG.APOSTAS.map((v) => `
      <label class="chip"><input type="radio" name="aposta" value="${v}" ${v === 0 ? "checked" : ""} ${v > saldo ? "disabled" : ""}/>
      <span>${v === 0 ? "Sem aposta" : `🪙 ${v}`}</span></label>`).join("");
    const opcoesVariante = listarVariantes().filter((v) => !v.modos || v.modos.includes("online")).map((v) => `<option value="${esc(v.id)}">${esc(v.nome)}</option>`).join("");
    const cfg = await abrirModal({
      titulo: "Criar sala",
      classe: "modal-config",
      conteudo: `
        <label class="campo"><span>Nome da sala</span><input id="cs-nome" maxlength="30" /></label>
        <div class="campo-duplo" style="margin-top:12px">
          <label class="campo"><span>Variante</span><select id="cs-variante" class="seletor">${opcoesVariante}</select></label>
          <label class="campo"><span>Vagas na fila</span><input id="cs-vagas" type="number" min="1" max="20" value="${CONFIG.VAGAS_FILA}" /></label>
        </div>
        <p class="rotulo">Controle de tempo</p>
        <div class="chips">${chipsTempo}</div>
        <p class="rotulo">🎰 Aposta de fichas <small>(cada jogador · você tem 🪙 ${saldo})</small></p>
        <div class="chips">${chipsAposta}</div>
        <p class="dica-aposta">Quem vencer leva as fichas dos dois. Empate e afogamento devolvem as fichas. Quem sair no meio perde a aposta. Partida com menos de 10 lances (desistiu ou saiu logo) é anulada: as fichas voltam para os dois.</p>
        <label class="interruptor"><input type="checkbox" id="cs-privada" /><i></i><span>Sala privada <small>(só entra quem tiver o código)</small></span></label>
        <label class="interruptor"><input type="checkbox" id="cs-espectadores" ${CONFIG.PERMITE_ESPECTADORES ? "checked" : ""}/><i></i><span>Permitir espectadores</span></label>`,
      aoAbrir: (r) => { r.querySelector("#cs-nome").value = `Sala ${apelido.match(/^[aeiouáéíóú]/i) ? "da" : "do"} ${apelido}`.slice(0, 30); },
      botoes: [
        { texto: "Cancelar", valor: null, classe: "secundario" },
        {
          texto: "Criar e entrar", classe: "primario",
          valor: (r) => ({
            nome: r.querySelector("#cs-nome").value.trim() || `Sala de ${apelido}`,
            variante: r.querySelector("#cs-variante").value || CONFIG.VARIANTE_PADRAO,
            tempo: r.querySelector("input[name=tempo]:checked")?.value || CONFIG.TEMPO_PADRAO,
            privada: r.querySelector("#cs-privada").checked,
            vagasFila: Math.max(1, Math.min(20, parseInt(r.querySelector("#cs-vagas").value, 10) || CONFIG.VAGAS_FILA)),
            permiteEspectadores: r.querySelector("#cs-espectadores").checked,
            rotacao: CONFIG.ROTACAO,
            aposta: Math.min(moedasAtuais(), parseInt(r.querySelector("input[name=aposta]:checked")?.value, 10) || 0),
          }),
        },
      ],
    });
    if (cfg) this.aoCriar(cfg);
  }

  async entrarPorCodigo() {
    tocar("pop");
    const codigo = await abrirModal({
      titulo: "Entrar por código",
      conteudo: `<p>Digite o código de 6 caracteres que o host passou:</p>
        <input id="codigo-sala" class="entrada-codigo" maxlength="6" autocomplete="off" spellcheck="false" placeholder="ABC123" />`,
      aoAbrir: (r) => {
        const i = r.querySelector("#codigo-sala");
        i.addEventListener("input", () => { i.value = normalizarCodigo(i.value); });
        i.addEventListener("keydown", (e) => { if (e.key === "Enter") r.querySelector(".modal-botoes .primario").click(); });
        setTimeout(() => i.focus(), 50);
      },
      botoes: [
        { texto: "Cancelar", valor: null, classe: "secundario" },
        { texto: "Entrar", classe: "primario", valor: (r) => normalizarCodigo(r.querySelector("#codigo-sala").value) },
      ],
    });
    if (codigo === null || codigo === undefined) return;
    if (codigo.length !== 6) { toast("O código tem 6 caracteres", "erro"); return; }
    this.aoEntrar(codigo, "auto");
  }
}
