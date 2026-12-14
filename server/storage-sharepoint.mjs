// Armazenamento em UMA lista do SharePoint, acessada só por fluxos do Power Automate
// (padrão do Sistema 8D: o fluxo só repassa a chamada para a API REST do SharePoint).
//
// Lista "RV_Registros" — colunas (nome interno):
//   Title        Texto (linha única)       chave única, ex.: "plans:12"
//   Tabela       Texto (linha única)       plans | causes | actions | verifs | audit | extraUsers | meta
//   RegistroId   Número                    id do registro dentro da tabela
//   Dados        Várias linhas, texto sem formatação   JSON do registro
//
// Fluxos (variáveis de ambiente com a URL HTTP POST do gatilho):
//   FLUXO_LISTAR     GET  _api/web/lists(guid'{GUID}')/items?$top=5000&$select=Id,Title,Dados&$orderby=Id
//                         &$filter=Id gt @{coalesce(triggerOutputs()?['queries']?['aPartirDe'],'0')}
//   FLUXO_CRIAR      POST _api/web/lists(guid'{GUID}')/items              corpo @{triggerBody()}
//   FLUXO_ATUALIZAR  POST _api/web/lists(guid'{GUID}')/items(@{triggerOutputs()?['queries']?['itemId']})
//                         X-HTTP-Method: MERGE, IF-MATCH: *              corpo @{triggerBody()}

import { emptyState } from "../shared/engine.js";

const TABLES = ["plans", "causes", "actions", "verifs", "audit", "extraUsers"];
const META_KEY = "meta:1";
const metaOf = (s) => ({ version: s.version, clockOffsetDays: s.clockOffsetDays, seq: s.seq, head: s.head });

async function callFlow(op, body = {}, params = {}) {
  const url = process.env[`FLUXO_${op.toUpperCase()}`];
  if (!url) throw new Error(`Variável FLUXO_${op.toUpperCase()} não configurada`);
  const dest = new URL(url);
  for (const [k, v] of Object.entries(params)) dest.searchParams.set(k, String(v));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60_000);
  try {
    const r = await fetch(dest, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const txt = await r.text();
    const json = txt ? JSON.parse(txt) : null;
    // O SharePoint às vezes devolve o erro com status 200 dentro do corpo.
    const err = json && (json.error || json["odata.error"]);
    if (!r.ok || err) throw new Error(`Fluxo ${op}: ${(err && (err.message?.value || err.message)) || `HTTP ${r.status}`}`);
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export function createSharePointStorage() {
  // chave -> { spId, json } do que está gravado na lista
  let index = new Map();

  async function load() {
    const items = [];
    let from = 0;
    for (;;) {
      const page = (await callFlow("listar", {}, { aPartirDe: from }))?.value || [];
      items.push(...page);
      if (page.length < 5000) break;
      from = page[page.length - 1].Id;
    }
    index = new Map();
    const state = emptyState();
    for (const it of items) {
      if (!it.Title || !it.Dados) continue;
      index.set(it.Title, { spId: it.Id, json: it.Dados });
      const [table] = it.Title.split(":");
      const data = JSON.parse(it.Dados);
      if (it.Title === META_KEY) Object.assign(state, data);
      else if (TABLES.includes(table)) state[table].push(data);
    }
    for (const t of TABLES) state[t].sort((a, b) => a.id - b.id);
    return items.length ? state : null;
  }

  // Grava só o que mudou: registros novos (criar) e alterados (atualizar).
  async function save(next) {
    const rows = [[META_KEY, "meta", 1, metaOf(next)]];
    for (const t of TABLES) for (const rec of next[t]) rows.push([`${t}:${rec.id}`, t, rec.id, rec]);
    const changes = [];
    for (const [key, table, id, data] of rows) {
      const json = JSON.stringify(data);
      const cur = index.get(key);
      if (cur && cur.json === json) continue;
      changes.push({ key, table, id, json, spId: cur?.spId });
    }
    // Auditoria por último: se algo falhar no meio, a cadeia não aponta para dados inexistentes.
    changes.sort((a, b) => (a.table === "audit") - (b.table === "audit") || (a.key === META_KEY) - (b.key === META_KEY));
    for (const c of changes) {
      if (c.spId) {
        await callFlow("atualizar", { Dados: c.json }, { itemId: c.spId });
        index.set(c.key, { spId: c.spId, json: c.json });
      } else {
        const created = await callFlow("criar", { Title: c.key, Tabela: c.table, RegistroId: c.id, Dados: c.json });
        index.set(c.key, { spId: created.Id ?? created.ID, json: c.json });
      }
    }
    return changes.length;
  }

  return { name: "sharepoint", load, save };
}
