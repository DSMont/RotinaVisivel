// Núcleo do Rotina Visível sobre a lista "Plano de Ações - ITM" (a mesma do Sistema 8D).
// Não cria lista nem coluna: cada item da lista é uma AÇÃO e o PLANO é o conjunto de ações
// com o mesmo código de rastreio. Status do plano, prazo e eficácia são calculados das ações.
//
// Puro JavaScript: roda no servidor (lendo/gravando pelos fluxos do Power Automate)
// e no navegador (modo demonstração, com uma lista simulada).
//
// store: {
//   listar()                -> [itens da lista]  (todas as páginas)
//   criar(corpo)            -> item criado (ou qualquer coisa; se não vier Id, relê a lista)
//   atualizar(id, corpo)    -> nada
//   opcoes()                -> [campos do /fields] ou null   (Choices, Required, TypeAsString…)
//   pessoas()               -> [{ Id, Title, Email }] ou null
//   garantirPessoa(email)   -> { Id, Title, Email }
// }

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const invalid = (m) => new ApiError(422, m);
const conflict = (m) => new ApiError(409, m);
const notFound = (m) => new ApiError(404, m);

export const LISTA_PADRAO = "27dd0d3c-f828-4210-ac91-03d1c4a56dd0";
// Mesmo mapa do Sistema 8D (CONFIG_8D.mapaAcoes). O resto é descoberto pelo nome da coluna.
export const MAPA_PADRAO = {
  codigo: "C_x00f3_digoderastreio",
  descricao: "Descri_x00e7__x00e3_odaA_x00e7__",
  responsavel: "Assignedto0",
  problema: "Description",
  eficacia: "Eficacia_Acoes",
};

// ---------------------------------------------------------------- utilidades
export const normalizar = (s) =>
  String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const preenchido = (v) => v !== null && v !== undefined && !(typeof v === "string" && !v.trim()) && !(Array.isArray(v) && !v.length);
const decodificarNome = (n) =>
  normalizar(String(n).replace(/_x([0-9a-f]{4})_/gi, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/_/g, " "));

const ehHtml = (v) => typeof v === "string" && /<(div|p|br|span)[\s>/]/i.test(v);
export function htmlParaTexto(h) {
  return String(h)
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
const textoParaHtml = (t) => `<div>${String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>")}</div>`;

function achatar(v) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.map(achatar).filter(preenchido).join("; ") || null;
  if (typeof v === "object") {
    for (const k of ["Value", "DisplayName", "Title", "Url", "Email", "Label"]) if (k in v) return v[k];
    if (Array.isArray(v.results)) return achatar(v.results);
    return null;
  }
  if (ehHtml(v)) return htmlParaTexto(v);
  return v;
}

// Datas: o SharePoint grava em UTC; o dia que vale é o de Brasília.
const FUSO = "America/Sao_Paulo";
const fmtDia = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });
export const hojeBrasil = (offsetDias = 0) => fmtDia.format(new Date(Date.now() + offsetDias * 864e5));
const isoParaDia = (v) => {
  if (!preenchido(v)) return null;
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : fmtDia.format(d);
};
const diaParaSharePoint = (dia) => `${dia}T15:00:00Z`; // meio-dia em Brasília: não muda de dia em nenhum fuso do país
const somaDias = (dia, n) => {
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const dataBr = (dia) => (dia ? dia.split("-").reverse().join("/") : "");

// ---------------------------------------------------------------- colunas
const IGNORAR = /^(Id|ID|GUID|Created|Modified|AuthorId|EditorId|Author|Editor|Attachments|FileSystemObjectType|ContentTypeId|ServerRedirected.*|OData_.*|ComplianceAssetId|.*StringId|odata\..*|__metadata)$/;

/** Descobre os nomes internos das colunas (mesmas regras do Sistema 8D) a partir dos itens e/ou dos metadados. */
export function descobrirColunas(itens, campos, manual = {}) {
  const chaves = new Set();
  itens.forEach((it) => it && Object.keys(it).forEach((k) => chaves.add(k)));
  for (const f of campos || []) if (f?.InternalName && !f.Hidden) {
    chaves.add(f.InternalName);
    if (/^User/.test(f.TypeAsString || "")) chaves.add(`${f.InternalName}Id`);
  }
  const nomes = [...chaves].filter((k) => !IGNORAR.test(k) && !/Id$/.test(k));
  const col = { ...MAPA_PADRAO, ...manual };
  for (const [papel, k] of Object.entries(col)) if (k && !chaves.has(k) && !chaves.has(`${k}Id`)) col[papel] = null;
  const usados = () => new Set(Object.values(col).filter(Boolean));
  const achar = (teste) => nomes.find((k) => !usados().has(k) && teste(decodificarNome(k), k));
  col.codigo = col.codigo || achar((d) => /digo/.test(d) && /rastr/.test(d));
  col.descricao = col.descricao || achar((d) => /descricao/.test(d) && /acao|da ?a ?c?$/.test(d)) || achar((d) => /descricao/.test(d) && !/prob/.test(d));
  col.problema = col.problema || achar((d) => /descricao/.test(d) && /prob/.test(d));
  col.tipo = col.tipo || achar((d) => /^tipo/.test(d));
  col.setor = col.setor || achar((d) => /setor/.test(d) && /respons/.test(d));
  col.responsavel = col.responsavel || achar((d, k) => /respons|assigned/.test(d) && !/setor|solicit/.test(d) && chaves.has(`${k}Id`));
  col.solicitante = col.solicitante || achar((d) => /respons/.test(d) && /solicit/.test(d)) || achar((d) => /^solicitante/.test(d));
  col.prazo = col.prazo || achar((d) => /prazo/.test(d));
  col.status = col.status || achar((d) => /^status/.test(d));
  col.conclusao = col.conclusao || achar((d) => /conclus/.test(d) && !/prazo/.test(d));
  col.observacoes = col.observacoes || achar((d) => /observ/.test(d));
  col.eficacia = col.eficacia || achar((d) => /^eficacia/.test(d));
  col.planta = col.planta || achar((d) => /^planta/.test(d));
  col.setorOrigem = col.setorOrigem || achar((d) => /setor/.test(d) && /origem/.test(d));
  col.origemAcao = col.origemAcao || achar((d) => /origem/.test(d) && !/setor/.test(d));
  col.linhaProblema = col.linhaProblema || achar((d) => /(linha|local)/.test(d) && /prob/.test(d));
  col.linhaImpl = col.linhaImpl || achar((d) => /(linha|local)/.test(d) && /(implement|corre)/.test(d));
  col.pn = col.pn || achar((d) => /^item/.test(d) || /\bpn\b/.test(d));
  return col;
}

// Papéis de status da ação, reconhecidos pelo texto da opção da lista.
const STATUS_ACAO = [
  ["CANCELADA", /cancel/],
  ["CONCLUIDA", /conclu|finaliz|fechad|realizad|encerrad|^ok$/],
  ["EM_ANDAMENTO", /andamento|execu|iniciad|progress/],
  ["PENDENTE", /pendent|abert|nao inici|a fazer|novo|nova|atrasad|planejad/],
];
const STATUS_PADRAO = { PENDENTE: "Pendente", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", CANCELADA: "Cancelada" };
export const statusDaAcao = (txt) => {
  const t = normalizar(txt);
  if (!t) return "PENDENTE";
  return (STATUS_ACAO.find(([, re]) => re.test(t)) || ["PENDENTE"])[0];
};
export function lerEficacia(v) {
  if (v === true || v === false) return v;
  const t = normalizar(achatar(v));
  if (!t) return null;
  if (/\bnao\b|ineficaz|nok|reprov/.test(t)) return false;
  if (/eficaz|\bsim\b|\bok\b|aprov|true/.test(t)) return true;
  return null;
}
const ABERTA = new Set(["PENDENTE", "EM_ANDAMENTO"]);

// Papéis que aparecem nos formulários (rótulo usado se o SharePoint não informar o título).
const CAMPOS_PLANO = [
  ["problema", "Descrição do problema / objetivo"],
  ["planta", "Planta"],
  ["setorOrigem", "Setor de origem"],
  ["origemAcao", "Origem da ação"],
  ["linhaProblema", "Linha / local do problema"],
  ["pn", "Item / PN"],
  ["solicitante", "Solicitante"],
];
const CAMPOS_ACAO = [
  ["descricao", "Descrição da ação"],
  ["tipo", "Tipo da ação"],
  ["responsavel", "Responsável"],
  ["prazo", "Prazo"],
  ["setor", "Setor responsável"],
  ["linhaImpl", "Linha / local de implementação"],
];

// ---------------------------------------------------------------- serviço
export function createListaService({ store, mapa = {}, listaId = LISTA_PADRAO, prefixo = "RV", recarregarMs = 60_000, hoje = () => hojeBrasil() }) {
  let itens = [];
  let carregadoEm = 0;
  let campos = null; // metadados (/fields) ou null
  let meta = {}; // InternalName -> campo
  let col = {};
  let tipos = {}; // nome interno -> 'date' | 'multi' | 'bool' | 'html' | 'pessoa' | 'texto'
  let diretorio = new Map(); // id -> { id, nome, email }
  let fila = Promise.resolve();

  // ---------- leitura ----------
  async function carregar(forcar = false) {
    if (!forcar && carregadoEm && Date.now() - carregadoEm < recarregarMs) return;
    const [lista, f, ps] = await Promise.all([
      store.listar(),
      campos ? Promise.resolve(campos) : store.opcoes().catch(() => null),
      diretorio.size ? Promise.resolve(null) : store.pessoas().catch(() => null),
    ]);
    itens = (lista || []).filter((it) => it && typeof it === "object");
    if (f) {
      campos = f;
      meta = Object.fromEntries(f.filter((x) => x?.InternalName).map((x) => [x.InternalName, x]));
    }
    col = descobrirColunas(itens, campos, mapa);
    tipos = deduzirTipos();
    for (const p of ps || []) guardarPessoa({ id: p.Id ?? p.ID ?? p.id, nome: p.Title || p.nome, email: p.Email || p.EMail || p.email });
    for (const it of itens) if (col.responsavel) pessoasDe(it, col.responsavel).forEach(guardarPessoa);
    carregadoEm = Date.now();
  }

  function deduzirTipos() {
    const t = {};
    const amostra = (k) => itens.map((it) => it[k]).filter((v) => v !== null && v !== undefined && v !== "");
    for (const k of Object.values(col).filter(Boolean)) {
      const m = meta[k];
      const ts = m?.TypeAsString || "";
      if (/^User/.test(ts) || itens.some((it) => `${k}Id` in it)) t[k] = "pessoa";
      else if (ts === "DateTime") t[k] = "date";
      else if (ts === "MultiChoice") t[k] = "multi";
      else if (ts === "Boolean") t[k] = "bool";
      else if (ts === "Note" && m.RichText) t[k] = "html";
      else if (ts) t[k] = ts === "Choice" ? "choice" : ts === "Note" ? "textarea" : "texto";
      else {
        const a = amostra(k);
        if (a.some(Array.isArray) || a.some((v) => v && Array.isArray(v.results))) t[k] = "multi";
        else if (a.length && a.every((v) => typeof v === "boolean")) t[k] = "bool";
        else if (a.length && a.every((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v))) t[k] = "date";
        else if (a.some(ehHtml)) t[k] = "html";
        else t[k] = "texto";
      }
    }
    return t;
  }

  function guardarPessoa(p) {
    if (!p || p.id === null || p.id === undefined) return;
    const atual = diretorio.get(String(p.id)) || {};
    diretorio.set(String(p.id), { id: Number(p.id), nome: p.nome || atual.nome || `#${p.id}`, email: p.email || atual.email || "" });
  }
  function pessoasDe(it, nome) {
    const ids = [].concat(it[`${nome}Id`] ?? []).flatMap((x) => (x && Array.isArray(x.results) ? x.results : [x])).filter((x) => x !== null && x !== undefined);
    const objs = it[nome] && typeof it[nome] === "object" ? [].concat(it[nome].results || it[nome]).filter((o) => o && typeof o === "object") : [];
    if (objs.length) return objs.map((o, i) => ({ id: o.Id ?? o.ID ?? ids[i] ?? null, nome: o.Title || o.DisplayName || "", email: o.EMail || o.Email || "" }));
    return ids.map((id) => ({ id, nome: "", email: "" }));
  }

  const valor = (it, papel) => {
    const k = col[papel];
    if (!k) return null;
    if (tipos[k] === "pessoa") {
      const ps = pessoasDe(it, k).map((p) => diretorio.get(String(p.id)) || p);
      return ps.length ? ps.map((p) => p.nome || p.email || `#${p.id}`).join("; ") : achatar(it[k]);
    }
    if (tipos[k] === "date") return isoParaDia(it[k]);
    const v = achatar(it[k]);
    return preenchido(v) ? v : null;
  };

  function paraAcao(it) {
    const t = hoje();
    const resp = col.responsavel && tipos[col.responsavel] === "pessoa" ? pessoasDe(it, col.responsavel).map((p) => diretorio.get(String(p.id)) || p)[0] : null;
    const status = statusDaAcao(valor(it, "status"));
    const due = valor(it, "prazo");
    const aberta = ABERTA.has(status);
    return {
      id: Number(it.Id ?? it.ID),
      plan_id: String(valor(it, "codigo") || "").trim(),
      what_text: valor(it, "descricao") || "(sem descrição)",
      tipo: valor(it, "tipo"),
      setor: valor(it, "setor"),
      linha_impl: valor(it, "linhaImpl"),
      responsible_id: resp?.id ?? null,
      responsible_name: resp ? resp.nome || resp.email : valor(it, "responsavel"),
      responsible_email: resp?.email || "",
      due_date: due,
      status,
      status_text: valor(it, "status"),
      effectiveness: col.eficacia ? lerEficacia(it[col.eficacia]) : null,
      conclusion: valor(it, "conclusao"),
      notes: valor(it, "observacoes"),
      created_at: it.Created || null,
      modified_at: it.Modified || null,
      late: aberta && !!due && due < t,
      farol: !aberta ? "CINZA" : !due ? "VERDE" : due < t ? "VERMELHO" : due <= somaDias(t, 7) ? "AMARELO" : "VERDE",
    };
  }

  // Plano = ações com o mesmo código. Tudo calculado.
  function planos() {
    const grupos = new Map();
    for (const it of itens) {
      const cod = String(valor(it, "codigo") || "").trim();
      if (!cod) continue;
      const chave = normalizar(cod);
      if (!grupos.has(chave)) grupos.set(chave, { code: cod, itens: [] });
      grupos.get(chave).itens.push(it);
    }
    const t = hoje();
    return [...grupos.values()].map(({ code, itens: its }) => {
      const ordenados = [...its].sort((a, b) => (a.Id ?? a.ID) - (b.Id ?? b.ID));
      const acoes = ordenados.map(paraAcao);
      const primeiro = ordenados[0];
      const validas = acoes.filter((a) => a.status !== "CANCELADA");
      const abertas = validas.filter((a) => ABERTA.has(a.status));
      const feitas = validas.filter((a) => a.status === "CONCLUIDA");
      let status;
      let eficacia = null;
      if (!acoes.length) status = "SEM_ACOES";
      else if (!validas.length) status = "CANCELADO";
      else if (abertas.length) status = "EM_EXECUCAO";
      else if (feitas.some((a) => a.effectiveness === null)) status = "AGUARDANDO_EFICACIA";
      else if (feitas.every((a) => a.effectiveness === true)) (status = "CONCLUIDO_EFICAZ"), (eficacia = "EFICAZ");
      else (status = "INEFICAZ"), (eficacia = "INEFICAZ");
      // Prazo do plano: o maior prazo das ações em aberto (ou de todas, se nada estiver aberto).
      const prazos = (abertas.length ? abertas : validas).map((a) => a.due_date).filter(Boolean).sort();
      const due = prazos.length ? prazos[prazos.length - 1] : null;
      const atrasadas = abertas.filter((a) => a.late).length;
      const encerrado = ["CONCLUIDO_EFICAZ", "CANCELADO"].includes(status);
      const titulo = valor(primeiro, "problema") || acoes[0]?.what_text || code;
      return {
        id: code,
        code,
        title: titulo.split("\n")[0].slice(0, 200),
        description: titulo,
        planta: valor(primeiro, "planta"),
        setor_origem: valor(primeiro, "setorOrigem"),
        origem: valor(primeiro, "origemAcao"),
        linha: valor(primeiro, "linhaProblema"),
        pn: valor(primeiro, "pn"),
        solicitante: valor(primeiro, "solicitante"),
        tipos: [...new Set(acoes.map((a) => a.tipo).filter(Boolean))],
        setores: [...new Set(acoes.map((a) => a.setor).filter(Boolean))],
        responsaveis: [...new Set(validas.map((a) => a.responsible_name).filter(Boolean))],
        emails: [...new Set(validas.map((a) => normalizar(a.responsible_email)).filter(Boolean))],
        status,
        effectiveness_result: eficacia,
        due_date: due,
        created_at: primeiro.Created || null,
        actions_total: validas.length,
        actions_done: feitas.length,
        actions_late: atrasadas,
        // Farol só olha as ações em aberto (aguardando eficácia não é atraso).
        farol: encerrado || !abertas.length ? "CINZA" : atrasadas ? "VERMELHO" : due && due <= somaDias(t, 7) ? "AMARELO" : "VERDE",
        actions: acoes,
      };
    });
  }

  const resumo = ({ actions, description, emails, ...p }) => p;
  const contem = (txt, q) => normalizar(txt).includes(normalizar(q));
  const ehMeu = (p, email) => !!email && p.emails.includes(normalizar(email));

  // ---------- escrita ----------
  function exclusivo(fn) {
    const r = fila.then(fn);
    fila = r.catch(() => {});
    return r;
  }
  const choicesDe = (k) => {
    const c = meta[k]?.Choices;
    return Array.isArray(c) ? c : Array.isArray(c?.results) ? c.results : null;
  };
  const sugestoesDe = (k) => {
    const s = new Set();
    for (const it of itens) for (const v of [].concat(it[k]?.results || (it[k] ?? []))) {
      const a = achatar(v);
      if (typeof a === "string" && a.length <= 80 && a.trim()) s.add(a.trim());
    }
    return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
  };

  /** Converte o valor da tela para o formato da coluna. Devolve [nomeNoCorpo, valor]. */
  function paraColuna(k, v) {
    const t = tipos[k];
    if (t === "pessoa") return [`${k}Id`, v === null || v === "" ? null : Number(v)];
    if (t === "date") return [k, preenchido(v) ? diaParaSharePoint(isoParaDia(v)) : null];
    if (t === "bool") return [k, v === true || v === "true" || v === "Sim"];
    if (t === "multi") return [k, (Array.isArray(v) ? v : String(v ?? "").split(";")).map((x) => String(x).trim()).filter(Boolean)];
    if (t === "html") return [k, preenchido(v) ? textoParaHtml(v) : null];
    return [k, preenchido(v) ? String(v).trim() : null];
  }
  const opcaoStatus = (papel) => {
    const ops = col.status ? choicesDe(col.status) || sugestoesDe(col.status) : [];
    return ops.find((o) => statusDaAcao(o) === papel) || STATUS_PADRAO[papel];
  };
  function valorEficacia(eficaz) {
    const k = col.eficacia;
    if (tipos[k] === "bool") return eficaz;
    const ops = choicesDe(k) || sugestoesDe(k);
    const o = ops.find((x) => lerEficacia(x) === eficaz) || (eficaz ? "Eficaz" : "Não eficaz");
    return tipos[k] === "multi" ? [o] : o;
  }
  /** Acrescenta uma linha ao histórico da ação (coluna de observações). */
  function comNota(it, linha, quem) {
    const k = col.observacoes;
    if (!k) return {};
    const anterior = achatar(it[k]) || "";
    const nota = `[${dataBr(hoje())}${quem?.nome ? ` · ${quem.nome}` : ""}] ${linha}`;
    return { [k]: tipos[k] === "html" ? textoParaHtml(anterior ? `${anterior}\n${nota}` : nota) : anterior ? `${anterior}\n${nota}` : nota };
  }

  function exigirColunas(...papeis) {
    const faltam = papeis.filter((p) => !col[p]);
    if (faltam.length) throw conflict(`Não encontrei na lista a(s) coluna(s): ${faltam.join(", ")}. Informe o nome interno em MAPA_ACOES.`);
  }
  function obrigatoriasVazias(corpo) {
    return Object.values(meta)
      .filter((f) => f.Required && !f.ReadOnlyField && !f.Hidden && f.InternalName !== "Title" && !preenchido(f.DefaultValue))
      .filter((f) => !preenchido(corpo[f.InternalName]) && !preenchido(corpo[`${f.InternalName}Id`]))
      .map((f) => f.Title || f.InternalName);
  }

  async function atualizar(it, corpo) {
    await store.atualizar(it.Id ?? it.ID, corpo);
    // Atualiza o cache sem reler a lista inteira.
    for (const [k, v] of Object.entries(corpo)) it[k] = v;
    for (const k of Object.keys(corpo)) if (/Id$/.test(k)) delete it[k.replace(/Id$/, "")];
    it.Modified = new Date().toISOString();
  }
  async function criar(corpo) {
    const r = await store.criar(corpo);
    const novo = r && typeof r === "object" ? r.d || r.body || r : null;
    if (novo && (novo.Id ?? novo.ID) !== undefined) itens.push({ ...corpo, ...novo });
    else await carregar(true);
  }

  function corpoDaAcao(acao, base) {
    exigirColunas("codigo", "descricao");
    const descricao = String(acao.descricao || "").trim();
    if (descricao.length < 5) throw invalid("Descreva a ação (mín. 5 caracteres)");
    if (col.prazo && !/^\d{4}-\d{2}-\d{2}$/.test(String(acao.prazo || ""))) throw invalid(`Informe o prazo da ação "${descricao}"`);
    if (col.prazo && acao.prazo < hoje()) throw invalid(`O prazo da ação "${descricao}" está no passado`);
    const respPessoa = col.responsavel && tipos[col.responsavel] === "pessoa";
    if (col.responsavel && !preenchido(respPessoa ? acao.responsavelId : acao.responsavelNome)) throw invalid(`Informe o responsável pela ação "${descricao}"`);
    const corpo = { ...base };
    const por = (papel, v) => {
      if (!col[papel] || !preenchido(v)) return;
      const [k, x] = paraColuna(col[papel], v);
      corpo[k] = x;
    };
    por("descricao", descricao);
    por("tipo", acao.tipo);
    por("setor", acao.setor);
    por("linhaImpl", acao.linhaImpl);
    por("prazo", acao.prazo);
    por("responsavel", respPessoa ? acao.responsavelId : acao.responsavelNome);
    if (col.status) corpo[col.status] = opcaoStatus("PENDENTE");
    for (const [k, v] of Object.entries(acao.extras || {})) if (preenchido(v)) {
      const [kk, x] = paraColuna(k, v);
      corpo[kk] = x;
    }
    return corpo;
  }

  function acharAcao(id) {
    const it = itens.find((x) => String(x.Id ?? x.ID) === String(id));
    if (!it) throw notFound("Ação não encontrada (a lista pode ter mudado: atualize a página)");
    return it;
  }
  function acharPlano(code) {
    const p = planos().find((x) => normalizar(x.code) === normalizar(code));
    if (!p) throw notFound(`Plano ${code} não encontrado`);
    return p;
  }

  function proximoCodigo() {
    const ano = hoje().slice(0, 4);
    const re = new RegExp(`^${prefixo}-${ano}-(\\d+)$`, "i");
    let max = 0;
    for (const it of itens) {
      const m = re.exec(String(valor(it, "codigo") || "").trim());
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `${prefixo}-${ano}-${String(max + 1).padStart(4, "0")}`;
  }

  // ---------- API ----------
  const api = {
    async schema() {
      await carregar();
      const campo = ([papel, rotulo]) => {
        const k = col[papel];
        if (!k) return null;
        const m = meta[k];
        const ops = choicesDe(k);
        return {
          papel, interno: k, titulo: m?.Title || rotulo, tipo: tipos[k] === "pessoa" ? "pessoa" : ops ? (tipos[k] === "multi" ? "multi" : "choice") : tipos[k] || "texto",
          opcoes: ops, sugestoes: ops ? null : sugestoesDe(k).slice(0, 300), obrigatorio: !!m?.Required,
        };
      };
      const mapeadas = new Set(Object.values(col).filter(Boolean));
      const extras = Object.values(meta)
        .filter((f) => f.Required && !f.ReadOnlyField && !f.Hidden && f.InternalName !== "Title" && !mapeadas.has(f.InternalName) && !preenchido(f.DefaultValue))
        .map((f) => {
          const ops = choicesDe(f.InternalName);
          return { papel: null, interno: f.InternalName, titulo: f.Title, tipo: ops ? "choice" : f.TypeAsString === "DateTime" ? "date" : "texto", opcoes: ops, sugestoes: null, obrigatorio: true };
        });
      return {
        listaId,
        colunas: col,
        plano: CAMPOS_PLANO.map(campo).filter(Boolean),
        acao: CAMPOS_ACAO.map(campo).filter(Boolean),
        extras,
        metadados: !!campos,
        semColuna: ["codigo", "descricao", "status", "prazo", "responsavel", "eficacia", "observacoes"].filter((p) => !col[p]),
        proximoCodigo: proximoCodigo(),
        hoje: hoje(),
      };
    },

    async plans(f = {}) {
      await carregar();
      return planos()
        .filter((p) => !f.status || f.status.split(",").includes(p.status))
        .filter((p) => !f.setor || p.setores.includes(f.setor) || p.setor_origem === f.setor)
        .filter((p) => !f.tipo || p.tipos.includes(f.tipo))
        .filter((p) => !f.late || p.actions_late > 0)
        .filter((p) => !f.mine || ehMeu(p, f.mine))
        .filter((p) => !f.q || [p.code, p.title, p.pn, p.linha, p.origem, ...p.responsaveis].some((x) => contem(x, f.q)))
        .map(resumo);
    },

    async actions(f = {}) {
      await carregar();
      const out = [];
      for (const p of planos())
        for (const a of p.actions) {
          if (f.status && !f.status.split(",").includes(a.status)) continue;
          if (f.setor && a.setor !== f.setor && p.setor_origem !== f.setor) continue;
          if (f.tipo && a.tipo !== f.tipo) continue;
          if (f.late && !a.late) continue;
          if (f.vencendo && !(ABERTA.has(a.status) && !a.late && a.due_date && a.due_date <= somaDias(hoje(), 7))) continue;
          if (f.mine && normalizar(a.responsible_email) !== normalizar(f.mine)) continue;
          if (f.q && ![a.what_text, a.responsible_name, p.code, p.title].some((x) => contem(x, f.q))) continue;
          out.push({ ...a, plan_code: p.code, plan_title: p.title, plan_status: p.status, plan_origem: p.origem, plan_linha: p.linha });
        }
      return out;
    },

    async plan(code) {
      await carregar();
      return acharPlano(code);
    },

    async dashboard(f = {}) {
      await carregar();
      const ps = (await api.plans({ setor: f.setor })).filter(Boolean);
      const acts = await api.actions({ setor: f.setor });
      const t = hoje();
      const abertos = ps.filter((p) => !["CONCLUIDO_EFICAZ", "CANCELADO"].includes(p.status));
      const julgados = ps.filter((p) => p.effectiveness_result);
      const eficazes = julgados.filter((p) => p.effectiveness_result === "EFICAZ").length;
      const acAbertas = acts.filter((a) => ABERTA.has(a.status));
      const porSetor = new Map();
      for (const a of acAbertas) {
        const k = a.setor || "(sem setor)";
        const r = porSetor.get(k) || { setor: k, abertas: 0, atrasadas: 0 };
        r.abertas += 1;
        if (a.late) r.atrasadas += 1;
        porSetor.set(k, r);
      }
      const STATUS = ["SEM_ACOES", "EM_EXECUCAO", "AGUARDANDO_EFICACIA", "INEFICAZ", "CONCLUIDO_EFICAZ", "CANCELADO"];
      return {
        totals: {
          total: ps.length,
          abertos: abertos.length,
          atrasados: abertos.filter((p) => p.farol === "VERMELHO").length,
          vencendo: abertos.filter((p) => p.farol === "AMARELO").length,
          aguardando_eficacia: ps.filter((p) => p.status === "AGUARDANDO_EFICACIA").length,
          ineficazes: ps.filter((p) => p.status === "INEFICAZ").length,
        },
        effectiveness: { eficazes, ineficazes: julgados.length - eficazes, taxa_eficacia: julgados.length ? Math.round((eficazes / julgados.length) * 100) : null },
        actions: {
          abertas: acAbertas.length,
          atrasadas: acAbertas.filter((a) => a.late).length,
          vencendo: acAbertas.filter((a) => !a.late && a.due_date && a.due_date <= somaDias(t, 7)).length,
          pct_no_prazo: acAbertas.length ? Math.round((acAbertas.filter((a) => !a.late).length / acAbertas.length) * 100) : null,
          minhas: f.mine ? acAbertas.filter((a) => normalizar(a.responsible_email) === normalizar(f.mine)).length : null,
          minhas_atrasadas: f.mine ? acAbertas.filter((a) => a.late && normalizar(a.responsible_email) === normalizar(f.mine)).length : null,
          byStatus: ["PENDENTE", "EM_ANDAMENTO", "CONCLUIDA", "CANCELADA"].map((s) => ({ status: s, qtd: acts.filter((a) => a.status === s).length })),
        },
        byStatus: STATUS.map((s) => ({ status: s, qtd: ps.filter((p) => p.status === s).length })),
        bySetor: [...porSetor.values()].sort((a, b) => b.atrasadas - a.atrasadas || b.abertas - a.abertas).slice(0, 12),
        setores: [...new Set([...acts.map((a) => a.setor), ...ps.map((p) => p.setor_origem)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")),
        tipos: [...new Set(acts.map((a) => a.tipo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")),
      };
    },

    async people(q = "") {
      await carregar();
      const t = normalizar(q);
      return [...diretorio.values()]
        .filter((p) => p.nome && !/^#/.test(p.nome))
        .filter((p) => !t || normalizar(p.nome).includes(t) || normalizar(p.email).includes(t))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
        .slice(0, 30);
    },

    async ensurePerson(email) {
      const e = String(email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw invalid(`E-mail inválido: "${email}"`);
      const u = await store.garantirPessoa(e);
      const x = u?.d || u?.body || u;
      if (!x || (x.Id ?? x.ID) === undefined) throw new ApiError(502, `O SharePoint não encontrou o usuário ${e}`);
      const p = { id: Number(x.Id ?? x.ID), nome: x.Title || e, email: x.Email || e };
      guardarPessoa(p);
      return p;
    },

    createPlan: (quem, body) =>
      exclusivo(async () => {
        await carregar(true);
        exigirColunas("codigo", "descricao");
        const acoes = body.acoes || [];
        if (!acoes.length) throw invalid("Inclua ao menos uma ação");
        const problema = String(body.campos?.problema || "").trim();
        if (col.problema && problema.length < 5) throw invalid("Descreva o problema / objetivo do plano");
        const code = String(body.codigo || "").trim() || proximoCodigo();
        if (planos().some((p) => normalizar(p.code) === normalizar(code))) throw conflict(`Já existe um plano com o código ${code}`);
        // Campos do plano se repetem em cada ação (é assim que a lista guarda).
        const base = {};
        const [kc, vc] = paraColuna(col.codigo, code);
        base[kc] = vc;
        for (const [papel] of CAMPOS_PLANO) {
          const v = body.campos?.[papel];
          if (!col[papel] || !preenchido(v)) continue;
          const [k, x] = paraColuna(col[papel], v);
          base[k] = x;
        }
        for (const [k, v] of Object.entries(body.extras || {})) if (preenchido(v)) {
          const [kk, x] = paraColuna(k, v);
          base[kk] = x;
        }
        const corpos = acoes.map((a) => corpoDaAcao(a, base));
        for (const c of corpos) {
          const faltam = obrigatoriasVazias(c);
          if (faltam.length) throw invalid(`Campos obrigatórios da lista sem valor: ${faltam.join(", ")}`);
        }
        for (const c of corpos) await criar({ ...c, ...(col.observacoes ? comNota({}, "Ação criada pelo Rotina Visível", quem) : {}) });
        return acharPlano(code);
      }),

    addAction: (quem, code, acao) =>
      exclusivo(async () => {
        await carregar(true);
        const p = acharPlano(code);
        if (p.status === "CONCLUIDO_EFICAZ") throw conflict("Plano já concluído como eficaz");
        // Copia do plano os campos de origem (planta, setor de origem, problema…), como o 8D faz.
        const modelo = itens.find((it) => String(it.Id ?? it.ID) === String(p.actions[0].id));
        const base = {};
        for (const k of [col.codigo, ...CAMPOS_PLANO.map(([papel]) => col[papel])].filter(Boolean)) {
          if (`${k}Id` in modelo) base[`${k}Id`] = modelo[`${k}Id`];
          else if (preenchido(modelo[k])) base[k] = modelo[k];
        }
        for (const f of Object.values(meta)) if (f.Required && !(f.InternalName in base) && preenchido(modelo[f.InternalName]) && !Object.values(col).includes(f.InternalName))
          base[f.InternalName] = modelo[f.InternalName];
        const corpo = corpoDaAcao(acao, base);
        const faltam = obrigatoriasVazias(corpo);
        if (faltam.length) throw invalid(`Campos obrigatórios da lista sem valor: ${faltam.join(", ")}`);
        await criar({ ...corpo, ...comNota({}, "Ação criada pelo Rotina Visível", quem) });
        return acharPlano(code);
      }),

    startAction: (quem, id) =>
      exclusivo(async () => {
        await carregar();
        exigirColunas("status");
        const it = acharAcao(id);
        const a = paraAcao(it);
        if (a.status !== "PENDENTE") throw conflict("A ação não está pendente");
        await atualizar(it, { [col.status]: opcaoStatus("EM_ANDAMENTO"), ...comNota(it, "Ação iniciada", quem) });
        return acharPlano(a.plan_id);
      }),

    completeAction: (quem, id, body = {}) =>
      exclusivo(async () => {
        await carregar();
        exigirColunas("status");
        const it = acharAcao(id);
        const a = paraAcao(it);
        if (!ABERTA.has(a.status)) throw conflict("Ação já finalizada");
        const ev = String(body.evidence || "").trim();
        if (ev.length < 10) throw invalid("Descreva a evidência objetiva de execução (mín. 10 caracteres)");
        const corpo = { [col.status]: opcaoStatus("CONCLUIDA") };
        if (col.conclusao) {
          if (tipos[col.conclusao] === "date") corpo[col.conclusao] = diaParaSharePoint(hoje());
          else if (!col.observacoes) corpo[col.conclusao] = ev;
        }
        Object.assign(corpo, comNota(it, `Concluída. Evidência: ${ev}`, quem));
        if (!col.observacoes && !(col.conclusao && tipos[col.conclusao] !== "date"))
          throw conflict("Não há coluna de observações/conclusão na lista para guardar a evidência");
        await atualizar(it, corpo);
        return acharPlano(a.plan_id);
      }),

    cancelAction: (quem, id, body = {}) =>
      exclusivo(async () => {
        await carregar();
        exigirColunas("status");
        const it = acharAcao(id);
        const a = paraAcao(it);
        if (!ABERTA.has(a.status)) throw conflict("Ação já finalizada");
        const motivo = String(body.reason || "").trim();
        if (!motivo) throw invalid("Informe o motivo do cancelamento");
        await atualizar(it, { [col.status]: opcaoStatus("CANCELADA"), ...comNota(it, `Cancelada. Motivo: ${motivo}`, quem) });
        return acharPlano(a.plan_id);
      }),

    // Eficácia é do plano, mas a lista guarda por ação: grava em todas as ações concluídas.
    // EFICAZ marca todas como eficazes; INEFICAZ marca as ainda não julgadas e o plano pede novas ações.
    verifyEffectiveness: (quem, code, body = {}) =>
      exclusivo(async () => {
        await carregar(true);
        exigirColunas("eficacia");
        const p = acharPlano(code);
        if (!["AGUARDANDO_EFICACIA", "INEFICAZ", "CONCLUIDO_EFICAZ"].includes(p.status) || p.status === "CONCLUIDO_EFICAZ")
          throw conflict(p.status === "CONCLUIDO_EFICAZ" ? "Plano já concluído como eficaz" : "A eficácia só é verificada depois que todas as ações forem concluídas");
        if (p.status === "INEFICAZ" && body.result === "INEFICAZ") throw conflict("O plano já está como ineficaz: inclua novas ações");
        const eficaz = body.result === "EFICAZ" ? true : body.result === "INEFICAZ" ? false : null;
        if (eficaz === null) throw invalid("Resultado inválido");
        const ev = String(body.evidence || "").trim();
        if (ev.length < 10) throw invalid("Descreva a evidência do resultado (indicador, período, valor medido…)");
        const alvo = p.actions.filter((a) => a.status === "CONCLUIDA" && (eficaz ? a.effectiveness !== true : a.effectiveness === null));
        for (const a of alvo) {
          const it = acharAcao(a.id);
          await atualizar(it, { [col.eficacia]: valorEficacia(eficaz), ...comNota(it, `Eficácia do plano: ${eficaz ? "EFICAZ" : "INEFICAZ"}. ${ev}`, quem) });
        }
        return acharPlano(code);
      }),

    recarregar: () => exclusivo(() => carregar(true)),
  };

  return { api, carregar, colunas: () => col };
}
