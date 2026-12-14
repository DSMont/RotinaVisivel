// Acesso à lista "Plano de Ações - ITM" só por fluxos do Power Automate (mesmo padrão do Sistema 8D:
// o fluxo apenas repassa a chamada para a API REST do SharePoint). As URLs ficam só em variáveis de ambiente.
//
//   FLUXO_LISTARACOES     (novo) lista TODOS os itens, em páginas: &aPartirDe=<último Id>
//   FLUXO_CRIARACAO       o mesmo do 8D: cria um item (corpo = colunas)
//   FLUXO_ATUALIZARACAO   o mesmo do 8D: atualiza um item (&itemId=<Id>, corpo = colunas alteradas)
//   FLUXO_OPCOES          o mesmo do 8D: colunas da lista (/fields) (&lista=<GUID>)   — opcional, recomendado
//   FLUXO_PESSOAS         o mesmo do 8D: usuários do site                              — opcional
//   FLUXO_GARANTIRPESSOA  o mesmo do 8D: cadastra pessoa pelo e-mail (ensureuser)       — opcional

const TAMANHO_PAGINA = 5000;

function extrairLista(j) {
  if (Array.isArray(j)) return j;
  if (!j || typeof j !== "object") return null;
  for (const k of ["value", "itens", "items", "Itens", "Items", "body", "resultado", "dados"]) {
    if (Array.isArray(j[k])) return j[k];
    if (j[k] && typeof j[k] === "object") {
      const r = extrairLista(j[k]);
      if (r) return r;
    }
  }
  if (j.d) return extrairLista(j.d.results || j.d);
  return null;
}

// O SharePoint às vezes devolve o erro com status 200 dentro do corpo.
function erroNaResposta(j) {
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const e = j["odata.error"] || j.error || (j.body && (j.body["odata.error"] || j.body.error));
  if (e) return (e.message && (e.message.value || e.message)) || e.code || JSON.stringify(e).slice(0, 200);
  const w = j.status !== undefined && typeof j.message === "string" ? j : j.body && j.body.status !== undefined && typeof j.body.message === "string" ? j.body : null;
  if (w && (Number(w.status) >= 400 || /odata\.error/.test(w.message))) {
    const m = /"value"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(w.message);
    return `${m ? m[1] : w.message.split(/\r?\n/)[0]} (status ${w.status})`;
  }
  return null;
}

export class FluxoError extends Error {}

export function createFlowStore(env = process.env, fetchFn = fetch) {
  const url = (op) => env[`FLUXO_${op.toUpperCase()}`] || "";
  const listaId = env.LISTA_ACOES_GUID;

  async function chamar(op, corpo = {}, consulta = {}) {
    const base = url(op);
    if (!base) throw new FluxoError(`Fluxo "${op}" não configurado (variável FLUXO_${op.toUpperCase()}).`);
    const dest = new URL(base);
    for (const [k, v] of Object.entries(consulta)) dest.searchParams.set(k, String(v));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90_000);
    try {
      const r = await fetchFn(dest, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: ctrl.signal });
      const txt = await r.text();
      let json = null;
      try {
        json = txt ? JSON.parse(txt) : null;
      } catch {
        json = null;
      }
      const err = erroNaResposta(json);
      if (!r.ok || err) throw new FluxoError(`Fluxo "${op}": ${err || `HTTP ${r.status}`}`);
      return json;
    } catch (e) {
      if (e.name === "AbortError") throw new FluxoError(`Fluxo "${op}" não respondeu em 90 s`);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    name: "sharepoint",
    configurado: () => !!(url("listarAcoes") && url("criarAcao") && url("atualizarAcao")),
    async listar() {
      const todos = [];
      let aPartirDe = 0;
      for (let pagina = 0; pagina < 100; pagina++) {
        const j = await chamar("listarAcoes", {}, { aPartirDe });
        const lista = extrairLista(j);
        if (!lista) throw new FluxoError('O fluxo "listarAcoes" respondeu, mas não encontrei a lista de itens na resposta.');
        todos.push(...lista);
        if (lista.length < TAMANHO_PAGINA) break;
        aPartirDe = Math.max(...lista.map((it) => Number(it.Id ?? it.ID) || 0));
      }
      return todos;
    },
    criar: (corpo) => chamar("criarAcao", corpo),
    atualizar: (id, corpo) => chamar("atualizarAcao", corpo, { itemId: id }),
    async opcoes() {
      if (!url("opcoes") || !listaId) return null;
      return extrairLista(await chamar("opcoes", { lista: listaId }, { lista: listaId }));
    },
    async pessoas() {
      if (!url("pessoas")) return null;
      return extrairLista(await chamar("pessoas", {}));
    },
    async garantirPessoa(email) {
      if (!url("garantirPessoa")) throw new FluxoError('Fluxo "garantirPessoa" não configurado: escolha alguém que já aparece na lista.');
      return chamar("garantirPessoa", { logonName: `i:0#.f|membership|${email}` });
    },
  };
}
