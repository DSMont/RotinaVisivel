// Servidor do Rotina Visível (Node, sem dependências).
// - Pede login (Basic) como o servidor do Sistema 8D.
// - Roda o motor de regras e grava no SharePoint pelos fluxos do Power Automate.
// - Serve a página compilada (pasta dist).
//
// Variáveis de ambiente:
//   PORT                     porta (padrão 10000)
//   ACESSO_USUARIO / ACESSO_SENHA   login da página (obrigatório em produção)
//   ARMAZENAMENTO            "sharepoint" (padrão se FLUXO_LISTAR existir) ou "arquivo"
//   FLUXO_LISTAR / FLUXO_CRIAR / FLUXO_ATUALIZAR   URLs dos gatilhos HTTP (só no servidor!)
//   PERMITIR_TROCA_USUARIO   "1" mostra o seletor de usuário na página (homologação)
//   USUARIO_PADRAO           e-mail usado quando não há identidade (padrão: ana.diretora@empresa.com)
//   CARREGAR_EXEMPLOS        "1" grava os dados de exemplo se a lista estiver vazia
//   RECARREGAR_SEGUNDOS      relê o SharePoint se o cache for mais velho que isso (padrão 60)

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { timingSafeEqual, createHash } from "node:crypto";
import { extname, join, normalize as normPath } from "node:path";
import { fileURLToPath } from "node:url";
import { createEngine, emptyState, ApiError } from "../shared/engine.js";
import { createSharePointStorage } from "./storage-sharepoint.mjs";
import { createFileStorage } from "./storage-file.mjs";

const env = process.env;
const PORT = Number(env.PORT || 10000);
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const MAX_BODY = 256 * 1024;
const RELOAD_MS = Number(env.RECARREGAR_SEGUNDOS || 60) * 1000;
const CAN_SWITCH = env.PERMITIR_TROCA_USUARIO === "1";
const DEFAULT_UPN = env.USUARIO_PADRAO || "ana.diretora@empresa.com";

const storage =
  (env.ARMAZENAMENTO || (env.FLUXO_LISTAR ? "sharepoint" : "arquivo")) === "sharepoint" ? createSharePointStorage() : createFileStorage();

// ---------- motor + cache ----------
const engine = createEngine({ state: emptyState() });
let loadedAt = 0;

async function reload() {
  let state = await storage.load();
  if (!state) {
    state = env.CARREGAR_EXEMPLOS === "1" ? engine.seedState() : emptyState();
    await storage.save(state);
    console.log(`[dados] armazenamento vazio: ${env.CARREGAR_EXEMPLOS === "1" ? "exemplos gravados" : "iniciado sem planos"}`);
  }
  state.clockOffsetDays = 0; // relógio simulado só existe no modo demonstração
  engine.setState(state);
  loadedAt = Date.now();
}

// Uma operação por vez: lê (se preciso), executa, grava. Se a gravação falhar, relê.
let queue = Promise.resolve();
function exclusive(fn) {
  const run = queue.then(async () => {
    if (Date.now() - loadedAt > RELOAD_MS) await reload();
    const before = engine.getState();
    try {
      const out = await fn();
      if (engine.getState() !== before) await storage.save(engine.getState());
      return out;
    } catch (err) {
      if (!(err instanceof ApiError)) loadedAt = 0; // força releitura
      // Bloqueios de regra também geram auditoria: tenta gravar.
      if (err instanceof ApiError && engine.getState() !== before) await storage.save(engine.getState()).catch(() => (loadedAt = 0));
      throw err;
    }
  });
  queue = run.catch(() => {});
  return run;
}

// ---------- login e identidade ----------
const sha = (s) => createHash("sha256").update(s).digest();
function authorized(req) {
  if (!env.ACESSO_USUARIO || !env.ACESSO_SENHA) return true; // desenvolvimento local
  const expected = "Basic " + Buffer.from(`${env.ACESSO_USUARIO}:${env.ACESSO_SENHA}`).toString("base64");
  return timingSafeEqual(sha(req.headers.authorization || ""), sha(expected));
}
function identity(req) {
  // Login Microsoft (Azure App Service "Easy Auth") quando existir.
  const sso = req.headers["x-ms-client-principal-name"];
  if (sso) return String(sso).toLowerCase();
  if (CAN_SWITCH && req.headers["x-usuario"]) return String(req.headers["x-usuario"]).toLowerCase();
  return DEFAULT_UPN;
}

// Métodos que a página pode chamar: nome → argumentos aceitos.
const RPC = new Set([
  "me", "users", "searchPeople", "ensureUser", "kpis", "plans", "actions", "dashboard", "plan", "createPlan", "transition",
  "addRootCause", "addAction", "setCriterion", "verifyEffectiveness", "audit", "startAction", "completeAction", "cancelAction",
]);

// ---------- HTTP ----------
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(body));
};
async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new ApiError(413, "Requisição grande demais");
    chunks.push(c);
  }
  const txt = Buffer.concat(chunks).toString("utf8");
  return txt ? JSON.parse(txt) : {};
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json" };
async function serveStatic(req, res, pathname) {
  let file = normPath(join(DIST, decodeURIComponent(pathname)));
  if (!file.startsWith(DIST)) return send(res, 404, { error: "não encontrado" });
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
  } catch {
    file = join(DIST, "index.html"); // rota da página
  }
  try {
    const data = await readFile(file);
    const immutable = file.includes(`${join(DIST, "assets")}`);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache" });
    res.end(data);
  } catch {
    send(res, 404, { error: "Página não compilada: rode npm run build" });
  }
}

createServer(async (req, res) => {
  // Checagem de saúde do Render (sem login e sem dados).
  if (req.url === "/api/health") return send(res, 200, { ok: true });
  if (!authorized(req)) {
    res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Rotina Visivel", charset="UTF-8"' });
    return res.end();
  }
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/api/config") {
      return send(res, 200, { mode: "servidor", storage: storage.name, canSwitchUser: CAN_SWITCH, user: identity(req) });
    }
    if (url.pathname.startsWith("/api/rpc/")) {
      if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
      const method = url.pathname.slice("/api/rpc/".length);
      if (!RPC.has(method)) return send(res, 404, { error: "Operação desconhecida" });
      const { args = [] } = await readBody(req);
      if (!Array.isArray(args)) throw new ApiError(422, "args deve ser uma lista");
      const upn = identity(req);
      const out = await exclusive(async () => (method === "users" ? engine.api.users() : engine.api[method](upn, ...args)));
      return send(res, 200, out ?? null);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Método não permitido" });
    return serveStatic(req, res, url.pathname);
  } catch (err) {
    if (err instanceof ApiError) return send(res, err.status, { error: err.message });
    if (err instanceof SyntaxError) return send(res, 400, { error: "JSON inválido" });
    console.error(err);
    return send(res, 502, { error: "Falha ao falar com o SharePoint/Power Automate. Tente de novo em instantes." });
  }
}).listen(PORT, () => {
  console.log(`Rotina Visível em http://localhost:${PORT} · armazenamento: ${storage.name}${CAN_SWITCH ? " · troca de usuário ligada" : ""}`);
  if (!env.ACESSO_USUARIO) console.warn("ATENÇÃO: sem ACESSO_USUARIO/ACESSO_SENHA a página fica sem login.");
});
