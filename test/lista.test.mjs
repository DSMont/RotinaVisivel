// node --test : regras do núcleo sobre a lista simulada (mesmos nomes de coluna da lista real).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createListaService, statusDaAcao, lerEficacia, descobrirColunas } from "../shared/lista.js";
import { createMemoryStore, itensDemo, camposDemo } from "../shared/lista-demo.js";

const quem = { nome: "Ana Souza", email: "ana.souza@itm.exemplo" };
const daqui = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const novo = () => {
  const store = createMemoryStore();
  return { store, ...createListaService({ store, recarregarMs: 0 }) };
};

test("descobre as colunas pelo nome, como o 8D", () => {
  const col = descobrirColunas(itensDemo(), camposDemo());
  assert.equal(col.codigo, "C_x00f3_digoderastreio");
  assert.equal(col.responsavel, "Assignedto0");
  assert.equal(col.status, "Status");
  assert.equal(col.setorOrigem, "Setordeorigem");
  assert.equal(col.linhaImpl, "Linhadeimplementa_x00e7__x00e3_o");
});

test("textos de status e de eficácia da lista", () => {
  assert.equal(statusDaAcao("Concluída"), "CONCLUIDA");
  assert.equal(statusDaAcao("Em andamento"), "EM_ANDAMENTO");
  assert.equal(statusDaAcao("Atrasada"), "PENDENTE");
  assert.equal(statusDaAcao(""), "PENDENTE");
  assert.equal(lerEficacia("Não eficaz"), false);
  assert.equal(lerEficacia("Eficaz"), true);
  assert.equal(lerEficacia(null), null);
});

test("plano = ações com o mesmo código; status calculado", async () => {
  const { api } = novo();
  const ps = Object.fromEntries((await api.plans()).map((p) => [p.code, p]));
  assert.equal(ps.RASP53.status, "CONCLUIDO_EFICAZ");
  assert.equal(ps.RASP61.status, "AGUARDANDO_EFICACIA");
  assert.equal(ps.RASP61.farol, "CINZA", "aguardando eficácia não é atraso");
  assert.equal(Object.values(ps).filter((p) => p.status === "EM_EXECUCAO").length, 4);
});

test("ciclo completo: criar, concluir, ineficaz, nova ação, eficaz", async () => {
  const { api, store } = novo();
  let p = await api.createPlan(quem, {
    campos: { problema: "Teste de criação", planta: "Atibaia-SP", setorOrigem: "Qualidade", origemAcao: "Kaizen" },
    acoes: [{ descricao: "Primeira ação do teste", tipo: "Melhoria", prazo: daqui(5), responsavelId: 12 }],
  });
  assert.match(p.code, /^RV-\d{4}-0005$/);
  const item = (await store.listar()).at(-1);
  assert.equal(item.Assignedto0Id, 12, "pessoa vai como <coluna>Id");
  assert.equal(item.Status, "Pendente");
  assert.match(item.Prazo, /T15:00:00Z$/);

  await assert.rejects(api.completeAction(quem, p.actions[0].id, { evidence: "curta" }), /evidência/);
  p = await api.completeAction(quem, p.actions[0].id, { evidence: "Foto e registro no quadro" });
  assert.equal(p.status, "AGUARDANDO_EFICACIA");
  p = await api.verifyEffectiveness(quem, p.code, { result: "INEFICAZ", evidence: "Indicador não melhorou" });
  assert.equal(p.status, "INEFICAZ");
  p = await api.addAction(quem, p.code, { descricao: "Segunda tentativa", tipo: "Corretiva", prazo: daqui(5), responsavelId: 13 });
  assert.equal(p.status, "EM_EXECUCAO");
  const copia = (await store.listar()).at(-1);
  assert.equal(copia.Planta, "Atibaia-SP", "campos do plano copiados da ação existente");
  p = await api.completeAction(quem, p.actions[1].id, { evidence: "Feito conforme registro 123" });
  p = await api.verifyEffectiveness(quem, p.code, { result: "EFICAZ", evidence: "Dentro da meta por 30 dias" });
  assert.equal(p.status, "CONCLUIDO_EFICAZ");
  assert.deepEqual(p.actions.map((a) => a.effectiveness), [true, true]);
  assert.match(p.actions[0].notes, /Ana Souza\] Concluída\. Evidência: Foto/);
});

test("cobra os campos obrigatórios da lista", async () => {
  const { api } = novo();
  await assert.rejects(
    api.createPlan(quem, { campos: { problema: "Sem planta" }, acoes: [{ descricao: "Ação qualquer", tipo: "Melhoria", prazo: daqui(3), responsavelId: 12 }] }),
    /obrigatórios.*Planta/
  );
  await assert.rejects(
    api.createPlan(quem, { campos: { problema: "Prazo vencido", planta: "Atibaia-SP", setorOrigem: "Qualidade", origemAcao: "8D" }, acoes: [{ descricao: "Ação qualquer", tipo: "Melhoria", prazo: daqui(-2), responsavelId: 12 }] }),
    /passado/
  );
});
