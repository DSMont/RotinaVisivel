// Servidor do Rotina Visível (Node, sem dependências).
// - Pede login (Basic) como o servidor do Sistema 8D.
// - Lê e grava direto na lista "Plano de Ações - ITM" pelos fluxos do Power Automate.
// - Serve a página compilada (pasta dist).
//
// Variáveis de ambiente: veja .env.example e o README.

import { createServer } from "node:http";
import { readFile, writeFile, stat } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { timingSafeEqual, createHash } from "node:crypto";
import { extname, join, normalize as normPath } from "node:path";
import { fileURLToPath } from "node:url";
import { createListaService, ApiError, LISTA_PADRAO } from "../shared/lista.js";
import { createMemoryStore } from "../shared/lista-demo.js";
import { createFlowStore, FluxoError } from "./fluxos.mjs";

const env = process.env;
const PORT = Number(env.PORT || 10000);
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const MAX_BODY = 256 * 1024;

// ---------- armazenamento ----------
function lojaArquivo() {
  const arquivo = env.ARQUIVO_DADOS || "dados-lista.json";
  const itens = existsSync(arquivo) ? JSON.parse(readFileSync(arquivo, "utf8")) : undefined;
  const store = createMemoryStore({ itens, salvar: (d) => writeFile(arquivo, JSON.stringify(d, null, 1)).catch((e) => console.error(e)) });
  store.name = `simulada em arquivo (${arquivo})`;
  return store;
}
const fluxos = createFlowStore(env);
const modo = env.ARMAZENAMENTO || (fluxos.configurado() ? "sharepoint" : "arquivo");
if (modo === "sharepoint" && !fluxos.configurado()) {
  console.error("Defina FLUXO_LISTARACOES, FLUXO_CRIARACAO e FLUXO_ATUALIZARACAO (ou ARMAZENAMENTO=arquivo).");
  process.exit(1);
}
const store = modo === "sharepoint" ? fluxos : lojaArquivo();

let mapa = {};
try {
  mapa = env.MAPA_ACOES ? JSON.parse(env.MAPA_ACOES) : {};
} catch {
  console.error("MAPA_ACOES não é um JSON válido: ignorado.");
}
const { api } = createListaService({
  store,
  mapa,
  listaId: env.LISTA_ACOES_GUID || LISTA_PADRAO,
  prefixo: env.PREFIXO_CODIGO || "RV",
  recarregarMs: Number(env.RECARREGAR_SEGUNDOS || 60) * 1000,
});

// ---------- login ----------
const sha = (s) => createHash("sha256").update(s).digest();
function authorized(req) {
  if (!env.ACESSO_USUARIO || !env.ACESSO_SENHA) return true; // desenvolvimento local
  const expected = "Basic " + Buffer.from(`${env.ACESSO_USUARIO}:${env.ACESSO_SENHA}`).toString("base64");
  return timingSafeEqual(sha(req.headers.authorization || ""), sha(expected));
}
// Quem está usando: login Microsoft (Easy Auth / servidor interno no futuro) ou a pessoa escolhida na página.
function quem(req) {
  const sso = req.headers["x-ms-client-principal-name"];
  const email = String(sso || req.headers["x-usuario-email"] || "").toLowerCase().slice(0, 200);
  let nome = "";
  try {
    nome = sso ? "" : decodeURIComponent(String(req.headers["x-usuario-nome"] || "")).slice(0, 120);
  } catch {
    nome = "";
  }
  return { email, nome: nome || email || null, sso: !!sso };
}

// Operações que a página pode chamar.
const RPC = {
  schema: () => api.schema(),
  plans: (q, f) => api.plans(f),
  actions: (q, f) => api.actions(f),
  plan: (q, code) => api.plan(code),
  dashboard: (q, f) => api.dashboard(f),
  people: (q, texto) => api.people(texto),
  ensurePerson: (q, email) => api.ensurePerson(email),
  createPlan: (q, body) => api.createPlan(q, body),
  addAction: (q, code, body) => api.addAction(q, code, body),
  startAction: (q, id) => api.startAction(q, id),
  completeAction: (q, id, body) => api.completeAction(q, id, body),
  cancelAction: (q, id, body) => api.cancelAction(q, id, body),
  verifyEffectiveness: (q, code, body) => api.verifyEffectiveness(q, code, body),
  reload: () => api.recarregar().then(() => true),
};

// ---------- HTTP ----------
const SEGURANCA = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "SAMEORIGIN" };
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SEGURANCA, ...headers });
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
    const immutable = file.startsWith(join(DIST, "assets"));
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache", ...SEGURANCA });
    res.end(data);
  } catch {
    send(res, 404, { error: "Página não compilada: rode npm run build" });
  }
}

createServer(async (req, res) => {
  if (req.url === "/api/health") return send(res, 200, { ok: true });
  if (!authorized(req)) {
    res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Rotina Visivel", charset="UTF-8"', ...SEGURANCA });
    return res.end();
  }
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/api/config") {
      const q = quem(req);
      return send(res, 200, { mode: "servidor", storage: store.name, sso: q.sso, user: q.sso ? q : null });
    }
    if (url.pathname.startsWith("/api/rpc/")) {
      if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
      const method = url.pathname.slice("/api/rpc/".length);
      if (!Object.hasOwn(RPC, method)) return send(res, 404, { error: "Operação desconhecida" });
      const { args = [] } = await readBody(req);
      if (!Array.isArray(args)) throw new ApiError(422, "args deve ser uma lista");
      return send(res, 200, (await RPC[method](quem(req), ...args)) ?? null);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Método não permitido" });
    return serveStatic(req, res, url.pathname);
  } catch (err) {
    if (err instanceof ApiError) return send(res, err.status, { error: err.message });
    if (err instanceof SyntaxError) return send(res, 400, { error: "JSON inválido" });
    console.error(err);
    const msg = err instanceof FluxoError ? err.message : "Falha ao falar com o SharePoint/Power Automate.";
    return send(res, 502, { error: `${msg} Tente de novo em instantes.` });
  }
}).listen(PORT, () => {
  console.log(`Rotina Visível em http://localhost:${PORT} · lista: ${store.name}`);
  if (!env.ACESSO_USUARIO) console.warn("ATENÇÃO: sem ACESSO_USUARIO/ACESSO_SENHA a página fica sem login.");
});
