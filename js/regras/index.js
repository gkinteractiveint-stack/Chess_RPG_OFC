/**
 * index.js — Registro de variantes. O resto do jogo pede regras por id
 * ("classico", e no futuro a sua variante) e nunca importa uma variante direto.
 */
import { validarRegras } from "./interface.js";
import { Classico } from "./classico.js";
import { RPG } from "./rpg.js";
import { TPS } from "./tps.js";
import { Aleatorio } from "./aleatorio.js";
import { Nevoa } from "./nevoa.js";
import { Gigante } from "./gigante.js";
import { Bombing } from "./bombing.js";
import { Clashing } from "./clashing.js";

const VARIANTES = new Map();

export function registrarVariante(regras) {
  validarRegras(regras);
  VARIANTES.set(regras.info.id, regras);
}

export function obterRegras(id) {
  const r = VARIANTES.get(id);
  if (!r) throw new Error(`Variante desconhecida: ${id}`);
  return r;
}

export function listarVariantes() {
  return [...VARIANTES.values()].map((r) => r.info);
}

// Variantes disponíveis. Para adicionar a sua: import + registrarVariante(SuaVariante).
registrarVariante(RPG);      // padrão: xadrez com batalhas por turno
registrarVariante(Classico);
registrarVariante(TPS);      // xadrez com tiroteio 3D nas capturas (contra o bot e online)
registrarVariante(Aleatorio); // clássico + cartas de casualidade que mudam as regras
registrarVariante(Nevoa);     // só vê o que as suas peças alcançam; vence quem capturar o rei
registrarVariante(Gigante);   // 10×10 com Arcebispo, Chanceler e Dragão
registrarVariante(Bombing);   // só os Reis, bombas, paredes e power-ups
registrarVariante(Clashing);  // cartas: invoque peças que lutam sozinhas; o Rei aguenta 3 golpes
