// Camada de dados das telas. Dois modos, mesma interface:
//  - "servidor": chama /api/rpc/* (servidor Node → Power Automate → lista "Plano de Ações - ITM")
//  - "demonstração": roda o mesmo núcleo no navegador, sobre uma lista simulada (localStorage)
// O modo é detectado sozinho: se /api/config responder, usa o servidor.

import { createListaService } from "../../shared/lista.js";
import { createMemoryStore } from "../../shared/lista-demo.js";

const EU_KEY = "rv.eu";
const DEMO_KEY = "rv.lista.v1";

let config = { mode: "demo", storage: "lista simulada no navegador" };
let demo = null;
let demoStore = null;

export const getConfig = () => config;

// Quem está usando (escolhido na página; com login Microsoft vem do servidor).
export function eu() {
  if (config.user) return config.user;
  try {
    return JSON.parse(localStorage.getItem(EU_KEY) || "null");
  } catch {
    return null;
  }
}
export function definirEu(p) {
  try {
    if (p) localStorage.setItem(EU_KEY, JSON.stringify({ id: p.id, nome: p.nome, email: p.email }));
    else localStorage.removeItem(EU_KEY);
  } catch {
    /* sem localStorage */
  }
}

function startDemo() {
  let itens;
  try {
    itens = JSON.parse(localStorage.getItem(DEMO_KEY) || "null") || undefined;
  } catch {
    itens = undefined;
  }
  demoStore = createMemoryStore({
    itens,
    salvar: (d) => {
      try {
        localStorage.setItem(DEMO_KEY, JSON.stringify(d));
      } catch {
        /* cheio */
      }
    },
  });
  demo = createListaService({ store: demoStore, recarregarMs: 0 });
}

export async function init() {
  try {
    const r = await fetch("/api/config", { headers: { Accept: "application/json" } });
    if (r.ok && (r.headers.get("content-type") || "").includes("application/json")) {
      config = { ...(await r.json()), mode: "servidor" };
      return config;
    }
  } catch {
    /* sem servidor */
  }
  config = { mode: "demo", storage: "lista simulada no navegador" };
  startDemo();
  return config;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const NA_DEMO = {
  schema: (q) => demo.api.schema(),
  plans: (q, f) => demo.api.plans(f),
  actions: (q, f) => demo.api.actions(f),
  plan: (q, c) => demo.api.plan(c),
  dashboard: (q, f) => demo.api.dashboard(f),
  people: (q, t) => demo.api.people(t),
  ensurePerson: (q, e) => demo.api.ensurePerson(e),
  createPlan: (q, b) => demo.api.createPlan(q, b),
  addAction: (q, c, b) => demo.api.addAction(q, c, b),
  startAction: (q, id) => demo.api.startAction(q, id),
  completeAction: (q, id, b) => demo.api.completeAction(q, id, b),
  cancelAction: (q, id, b) => demo.api.cancelAction(q, id, b),
  verifyEffectiveness: (q, c, b) => demo.api.verifyEffectiveness(q, c, b),
  reload: () => demo.api.recarregar(),
};

async function rpc(method, ...args) {
  const p = eu();
  if (config.mode === "demo") {
    await new Promise((r) => setTimeout(r, 60)); // simula a rede
    return structuredClone(await NA_DEMO[method]({ email: p?.email || "", nome: p?.nome || null }, ...args));
  }
  const headers = { "Content-Type": "application/json" };
  if (p && !config.sso) {
    headers["X-Usuario-Email"] = p.email || "";
    headers["X-Usuario-Nome"] = encodeURIComponent(p.nome || "");
  }
  const r = await fetch(`/api/rpc/${method}`, { method: "POST", headers, body: JSON.stringify({ args }) });
  const txt = await r.text();
  let json = null;
  try {
    json = txt ? JSON.parse(txt) : null;
  } catch {
    json = null;
  }
  if (!r.ok) throw new HttpError(r.status, json?.error || `Erro HTTP ${r.status}`);
  return json;
}

export const api = {
  schema: () => rpc("schema"),
  plans: (f) => rpc("plans", f),
  actions: (f) => rpc("actions", f),
  plan: (code) => rpc("plan", code),
  dashboard: (f) => rpc("dashboard", f),
  people: (q) => rpc("people", q),
  ensurePerson: (email) => rpc("ensurePerson", email),
  createPlan: (body) => rpc("createPlan", body),
  addAction: (code, body) => rpc("addAction", code, body),
  startAction: (id) => rpc("startAction", id),
  completeAction: (id, evidence) => rpc("completeAction", id, { evidence }),
  cancelAction: (id, reason) => rpc("cancelAction", id, { reason }),
  verifyEffectiveness: (code, body) => rpc("verifyEffectiveness", code, body),
  reload: () => rpc("reload"),
};

// Só na demonstração: volta a lista simulada ao início.
export function resetarDemonstracao() {
  if (!demoStore) return false;
  demoStore.reset();
  startDemo();
  return true;
}
