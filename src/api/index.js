// Camada de dados das telas. Dois modos, mesma interface:
//  - "servidor": chama /api/rpc/* (servidor Node → Power Automate → SharePoint)
//  - "demonstração": roda o motor de regras no próprio navegador (localStorage)
// O modo é detectado sozinho: se /api/config responder, usa o servidor.

import { createEngine, emptyState } from "../../shared/engine.js";

const USER_KEY = "rv.devUser";
const DEMO_KEY = "rv.mock.v1";
const DEFAULT_UPN = "ana.diretora@empresa.com";

let config = { mode: "demo", canSwitchUser: true, storage: "navegador" };
let engine = null;

export const getConfig = () => config;
export function currentUser() {
  try {
    return localStorage.getItem(USER_KEY) || config.user || DEFAULT_UPN;
  } catch {
    return config.user || DEFAULT_UPN;
  }
}
export function setCurrentUser(upn) {
  try {
    localStorage.setItem(USER_KEY, upn);
  } catch {
    /* sem localStorage */
  }
}

function startDemo() {
  let saved = null;
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s?.version === 1) saved = { extraUsers: [], ...s };
    }
  } catch {
    /* ignora */
  }
  engine = createEngine({
    state: saved || emptyState(),
    persist: (_prev, next) => {
      globalThis.__rvClockOffsetDays = next.clockOffsetDays || 0;
      try {
        localStorage.setItem(DEMO_KEY, JSON.stringify(next));
      } catch {
        /* cheio */
      }
    },
  });
  if (!saved) {
    engine.setState(engine.seedState());
    localStorage.setItem(DEMO_KEY, JSON.stringify(engine.getState()));
  }
  globalThis.__rvClockOffsetDays = engine.getState().clockOffsetDays || 0;
}

export async function init() {
  try {
    const r = await fetch("/api/config", { headers: { Accept: "application/json" } });
    const ct = r.headers.get("content-type") || "";
    if (r.ok && ct.includes("application/json")) {
      config = { ...(await r.json()), mode: "servidor" };
      if (!config.canSwitchUser) setCurrentUser(config.user);
      return config;
    }
  } catch {
    /* sem servidor */
  }
  config = { mode: "demo", canSwitchUser: true, storage: "navegador" };
  startDemo();
  return config;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function rpc(method, ...args) {
  if (config.mode === "demo") {
    await new Promise((r) => setTimeout(r, 40)); // simula a rede
    if (method === "users") return engine.api.users();
    return engine.api[method](currentUser(), ...args);
  }
  const headers = { "Content-Type": "application/json" };
  if (config.canSwitchUser) headers["X-Usuario"] = currentUser();
  const r = await fetch(`/api/rpc/${method}`, { method: "POST", headers, body: JSON.stringify({ args }) });
  const txt = await r.text();
  const json = txt ? JSON.parse(txt) : null;
  if (!r.ok) throw new HttpError(r.status, json?.error || `Erro HTTP ${r.status}`);
  return json;
}

export const api = {
  me: () => rpc("me"),
  users: () => rpc("users"),
  searchPeople: (q) => rpc("searchPeople", q),
  ensureUser: (entraId) => rpc("ensureUser", entraId),
  kpis: () => rpc("kpis"),
  plans: (f) => rpc("plans", f),
  actions: (f) => rpc("actions", f),
  dashboard: (areaId) => rpc("dashboard", areaId),
  plan: (id) => rpc("plan", id),
  createPlan: (body) => rpc("createPlan", body),
  transition: (id, to, reason) => rpc("transition", id, to, reason),
  addRootCause: (id, body) => rpc("addRootCause", id, body),
  addAction: (id, body) => rpc("addAction", id, body),
  setCriterion: (id, body) => rpc("setCriterion", id, body),
  verifyEffectiveness: (id, body) => rpc("verifyEffectiveness", id, body),
  audit: (id) => rpc("audit", id),
  startAction: (id) => rpc("startAction", id),
  completeAction: (id, evidence) => rpc("completeAction", id, evidence),
  cancelAction: (id, reason) => rpc("cancelAction", id, reason),
};

// Ferramentas da barra de testes (só existem no modo demonstração).
export const testTools = () =>
  config.mode !== "demo"
    ? null
    : {
        simulatedToday: () => engine.tools.simulatedToday(),
        clockOffset: () => engine.tools.clockOffset(),
        advanceClock: (d) => engine.tools.advanceClock(d),
        verifyChain: () => engine.tools.verifyChain(currentUser()),
        tamperAudit: () => engine.tools.tamperAudit(),
        reset: () => engine.tools.reset(),
      };
