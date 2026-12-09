/**
 * nevoaUI.js — Peças de interface do Xadrez de Névoa: histórico escondido,
 * cortina de "passe o aparelho" (partida local) e janela de regras.
 */
import { abrirModal } from "./modal.js";

const NOME = { brancas: "Brancas", pretas: "Pretas" };

/** Histórico visto por `cor`: os lances do adversário viram "???" (null = mostra tudo). */
export function historicoNevoa(sans, cor) {
  if (!cor) return sans;
  // índice par = lance das brancas; "ninguem" (cortina fechada) esconde tudo
  const doOutro = cor === "brancas" ? 1 : cor === "pretas" ? 0 : -1;
  return sans.map((s, i) => (doOutro < 0 || i % 2 === doOutro ? "???" : s));
}

/**
 * Cobre o tabuleiro até o próximo jogador tocar em "Estou pronto".
 * Devolve { promessa, fechar } — fechar() remove sem resolver (nova partida, sair).
 */
export function mostrarCortina(raiz, cor, icone = "🌫️") {
  raiz.querySelector(".cortina-nevoa")?.remove();
  const el = document.createElement("div");
  el.className = "cortina-nevoa";
  el.innerHTML = `<div>
      <div class="icone-nevoa">${icone}</div>
      <h3>Vez das ${NOME[cor]}</h3>
      <p>Passe o aparelho. Quem acabou de jogar, não olhe!</p>
      <button class="botao primario">👁 Estou pronto</button>
    </div>`;
  raiz.appendChild(el);
  let resolver;
  const promessa = new Promise((r) => { resolver = r; });
  el.querySelector("button").addEventListener("click", (e) => {
    e.stopPropagation();
    el.remove();
    resolver(true);
  });
  el.addEventListener("pointerdown", (e) => e.stopPropagation());
  return { promessa, fechar: () => el.remove() };
}

export function abrirRegrasNevoa() {
  abrirModal({
    titulo: "🌫️ Xadrez de Névoa",
    classe: "modal-regras",
    conteudo: `<div class="regras-rpg">
      <ul>
        <li>As peças andam como no <b>xadrez clássico</b> (roque, en passant e promoção também valem).</li>
        <li>Você só enxerga as casas das suas peças e as casas para onde elas podem ir. Seus peões também veem a casa da frente e as duas diagonais. <b>O resto fica na névoa</b>, e o que está lá dentro é segredo.</li>
        <li><b>Não existe xeque:</b> ninguém avisa que seu rei está ameaçado, e o rei pode até andar para uma casa atacada.</li>
        <li><b>Vence quem capturar o rei</b> adversário.</li>
        <li>Os lances do adversário aparecem como <b>???</b> no histórico.</li>
        <li>Quando a partida acaba, a névoa some e o tabuleiro inteiro aparece.</li>
      </ul>
    </div>`,
    botoes: [{ texto: "Entendi!", valor: true, classe: "primario" }],
  });
}
