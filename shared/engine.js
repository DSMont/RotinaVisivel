// Motor de regras do Rotina Visível (PDCA, 5W2H, eficácia, auditoria encadeada).
// Puro JavaScript: roda igual no navegador (modo demonstração) e no servidor (modo SharePoint).
//
// O estado inteiro é um objeto simples:
//   { version, clockOffsetDays, extraUsers, seq, plans, causes, actions, verifs, audit, head }
// Cada operação recebe uma cópia do estado, altera e devolve; quem chama decide como gravar.

import { sha256 } from "./sha256.js";
import { AREAS, BASE_USERS, USER_ROLES, KPIS, DIRECTORY, normalize } from "./catalog.js";

const DAY_MS = 864e5;
export const ESCALATE_N2_DAYS = 3;
export const ESCALATE_N3_DAYS = 10;

export const PHASE_BY_STATUS = { NOVO: "P", ANALISE: "P", EM_EXECUCAO: "D", AGUARDANDO_EFICACIA: "C", CONCLUIDO_EFICAZ: "A", CANCELADO: "-" };
const PLAN_TYPES = ["PROBLEMA", "MELHORIA", "OBJETIVO"];
const ORIGINS = ["ANOMALIA", "DESVIO_KPI", "REUNIAO_ROTINA", "AUDITORIA", "RECLAMACAO_CLIENTE", "SISTEMA_8D", "IDEIA_KAIZEN", "DESDOBRAMENTO_META", "SEGURANCA_MEIO_AMBIENTE", "OUTROS"];
const ISHIKAWA = ["MAO_DE_OBRA", "METODO", "MATERIAL", "MAQUINA", "MEDICAO", "MEIO_AMBIENTE"];
export const FINAL_STATUSES = new Set(["CONCLUIDO_EFICAZ", "CANCELADO"]);
const TRANSITIONS = {
  NOVO: ["ANALISE", "CANCELADO"],
  ANALISE: ["EM_EXECUCAO", "CANCELADO"],
  EM_EXECUCAO: ["ANALISE", "AGUARDANDO_EFICACIA", "CANCELADO"],
  AGUARDANDO_EFICACIA: ["CANCELADO"],
};

// ---------- erros com status HTTP ----------
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const invalid = (m) => new ApiError(422, m);
const forbidden = (m = "Acesso negado") => new ApiError(403, m);
const conflict = (m) => new ApiError(409, m);
const notFound = (m = "Registro não encontrado") => new ApiError(404, m);

export function emptyState() {
  return {
    version: 1,
    clockOffsetDays: 0,
    extraUsers: [],
    seq: { plan: 0, cause: 0, action: 0, eff: 0, audit: 0 },
    plans: [],
    causes: [],
    actions: [],
    verifs: [],
    audit: [],
    head: "0".repeat(64),
  };
}

/**
 * Cria uma instância do motor sobre um estado.
 * `persist(prev, next)` é chamado depois de cada alteração bem-sucedida (pode ser síncrono).
 */
export function createEngine({ state, persist = () => {} }) {
  let S = state;

  // ---------- datas (respeitam o relógio simulado) ----------
  const nowMs = () => Date.now() + (S?.clockOffsetDays || 0) * DAY_MS;
  const ymd = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const today = () => ymd(nowMs());
  const addDays = (date, n) => {
    const [y, m, d] = date.split("-").map(Number);
    return ymd(new Date(y, m - 1, d + n).getTime());
  };
  const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / DAY_MS);
  const nowStamp = () => new Date(nowMs()).toISOString().replace("T", " ").replace("Z", "");
  const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

  // ---------- transação ----------
  function tx(fn) {
    const prev = S;
    const next = structuredClone(S);
    const result = fn(next);
    persist(prev, next);
    S = next;
    return result;
  }

  // ---------- cadastros e acesso ----------
  const allUsers = () => [...BASE_USERS, ...(S?.extraUsers || [])];
  const userById = (id) => allUsers().find((u) => u.id === Number(id));
  const areaById = (id) => AREAS.find((a) => a.id === Number(id));
  function subtree(areaId) {
    const out = [];
    const stack = [Number(areaId)];
    while (stack.length) {
      const id = stack.pop();
      out.push(id);
      AREAS.filter((a) => a.parent_id === id).forEach((a) => stack.push(a.id));
    }
    return out;
  }
  function accessOf(userId) {
    const map = new Map();
    for (const r of USER_ROLES.filter((x) => x.user_id === userId))
      for (const a of subtree(r.area_id)) {
        if (!map.has(a)) map.set(a, new Set());
        map.get(a).add(r.role);
      }
    return map;
  }
  function hasRole(user, areaId, roles = null) {
    const set = user.access.get(Number(areaId));
    if (!set || set.size === 0) return false;
    if (!roles || set.has("ADMIN")) return true;
    return roles.some((r) => set.has(r));
  }
  const isManager = (user, areaId) => hasRole(user, areaId, ["GESTOR"]);
  const isOwner = (user, plan) => plan.owner_id === user.id;
  const isAdmin = (user) => [...user.access.values()].some((s) => s.has("ADMIN"));
  function isInvolved(s, userId, planId) {
    const p = s.plans.find((x) => x.id === planId);
    return !!(
      p &&
      (p.owner_id === userId ||
        p.sponsor_id === userId ||
        s.actions.some((a) => a.plan_id === planId && a.responsible_id === userId) ||
        s.verifs.some((v) => v.plan_id === planId && v.verifier_id === userId))
    );
  }
  function assertCanSee(s, user, plan) {
    if (!(hasRole(user, plan.area_id) || isInvolved(s, user.id, plan.id))) throw forbidden("Sem acesso a esta área");
  }
  function assertCanManage(user, plan) {
    if (!(isOwner(user, plan) || isManager(user, plan.area_id)))
      throw forbidden("Somente o responsável pelo plano ou o gestor da área pode realizar esta operação");
  }

  // ---------- validação ----------
  const text = (v, field, { required = true, max = 5000 } = {}) => {
    const t = typeof v === "string" ? v.trim() : "";
    if (required && !t) throw invalid(`Campo obrigatório: ${field}`);
    if (t.length > max) throw invalid(`Campo ${field} excede ${max} caracteres`);
    return t || null;
  };
  const int = (v, field, min, max) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw invalid(`Campo ${field} deve ser inteiro entre ${min} e ${max}`);
    return n;
  };
  const num = (v, field, { required = true } = {}) => {
    if ((v == null || v === "") && !required) return null;
    const n = Number(v);
    if (!Number.isFinite(n)) throw invalid(`Campo ${field} deve ser numérico`);
    return n;
  };
  const oneOf = (v, list, field) => {
    if (!list.includes(v)) throw invalid(`Campo ${field} inválido`);
    return v;
  };
  const activeUser = (id, field) => {
    const u = userById(id);
    if (!u) throw invalid(`${field}: usuário inexistente ou inativo`);
    return u;
  };

  // ---------- auditoria encadeada ----------
  function canonical(v) {
    if (v == null) return "null";
    if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
    if (typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
    return JSON.stringify(v);
  }
  const hashOf = (rec) => sha256(canonical({ ...rec, hash: undefined, id: undefined }));

  function audit(s, actor, { areaId = null, action, entity, entityId, before = null, after = null }) {
    s.seq.audit += 1;
    const rec = {
      id: s.seq.audit,
      occurred_at: nowStamp(),
      actor_id: actor?.id ?? null,
      actor_upn: actor?.upn ?? "sistema",
      area_id: areaId,
      action,
      entity,
      entity_id: String(entityId),
      before_json: before === null ? null : JSON.parse(JSON.stringify(before)),
      after_json: after === null ? null : JSON.parse(JSON.stringify(after)),
      prev_hash: s.head,
    };
    rec.hash = hashOf(rec);
    s.audit.push(rec);
    s.head = rec.hash;
  }

  function verifyChain() {
    let prev = "0".repeat(64);
    let checked = 0;
    for (const rec of S.audit) {
      if (rec.prev_hash !== prev) return { valid: false, checked, brokenAtId: rec.id, reason: "prev_hash não confere com o registro anterior" };
      if (hashOf(rec) !== rec.hash) return { valid: false, checked, brokenAtId: rec.id, reason: "conteúdo alterado (hash não confere)" };
      prev = rec.hash;
      checked += 1;
    }
    if (S.head !== prev) return { valid: false, checked, reason: "cabeça da cadeia diverge do último registro (possível exclusão)" };
    return { valid: true, checked, lastHash: prev };
  }

  // ---------- projeções ----------
  function planCore(p) {
    const { id, code, area_id, title, plan_type, origin, external_ref, kpi_id, gut_score, priority, status, pdca_cycle, escalation_level, owner_id, sponsor_id, due_date, closed_at, cancel_reason, row_version } = p;
    return { id, code, area_id, title, plan_type, origin, external_ref, kpi_id, gut_score, priority, status, pdca_cycle, escalation_level, owner_id, sponsor_id, due_date, closed_at, cancel_reason, row_version };
  }

  function farolOf(status, due) {
    const t = today();
    if (FINAL_STATUSES.has(status)) return "CINZA";
    if (due < t) return "VERMELHO";
    if (due <= addDays(t, 7)) return "AMARELO";
    return "VERDE";
  }

  function planSummary(s, p) {
    const area = areaById(p.area_id);
    const acts = s.actions.filter((a) => a.plan_id === p.id && a.pdca_cycle === p.pdca_cycle);
    const ver = s.verifs.find((v) => v.plan_id === p.id && v.pdca_cycle === p.pdca_cycle);
    return {
      ...planCore(p),
      area_name: area.name,
      area_type: area.area_type,
      owner_name: userById(p.owner_id).display_name,
      created_at: p.created_at,
      actions_total: acts.filter((a) => a.status !== "CANCELADA").length,
      actions_done: acts.filter((a) => a.status === "CONCLUIDA").length,
      actions_late: acts.filter((a) => ["PENDENTE", "EM_ANDAMENTO"].includes(a.status) && a.due_date < today()).length,
      effectiveness_result: ver?.result ?? null,
      effectiveness_due: ver?.scheduled_date ?? null,
      farol: farolOf(p.status, p.due_date),
      pdca_phase: PHASE_BY_STATUS[p.status],
    };
  }

  function readinessMissing(s, p) {
    const missing = [];
    if (s.actions.filter((a) => a.plan_id === p.id && a.pdca_cycle === p.pdca_cycle && a.status !== "CANCELADA").length === 0)
      missing.push("ao menos uma ação 5W2H");
    if (!s.verifs.some((v) => v.plan_id === p.id && v.pdca_cycle === p.pdca_cycle)) missing.push("critério de eficácia");
    if (p.plan_type === "PROBLEMA" && !s.causes.some((c) => c.plan_id === p.id && c.pdca_cycle === p.pdca_cycle))
      missing.push("análise de causa (5 Porquês/Ishikawa)");
    return missing;
  }

  function planDetail(s, user, planId) {
    const p = s.plans.find((x) => x.id === Number(planId));
    if (!p) throw notFound("Plano não encontrado");
    assertCanSee(s, user, p);
    const area = areaById(p.area_id);
    const kpi = KPIS.find((k) => k.id === p.kpi_id);
    const verifications = s.verifs
      .filter((v) => v.plan_id === p.id)
      .sort((a, b) => a.pdca_cycle - b.pdca_cycle)
      .map((v) => ({ ...v, verifier_name: userById(v.verifier_id).display_name }));
    const current = verifications.find((v) => v.pdca_cycle === p.pdca_cycle) || null;
    const canVerify =
      p.status === "AGUARDANDO_EFICACIA" && current && p.owner_id !== user.id && (current.verifier_id === user.id || isManager(user, p.area_id));
    return structuredClone({
      ...p,
      area_name: area.name,
      area_type: area.area_type,
      owner_name: userById(p.owner_id).display_name,
      owner_upn: userById(p.owner_id).upn,
      sponsor_name: p.sponsor_id ? userById(p.sponsor_id).display_name : null,
      kpi_name: kpi?.name ?? null,
      kpi_unit: kpi?.unit ?? null,
      pdca_phase: PHASE_BY_STATUS[p.status],
      causes: s.causes.filter((c) => c.plan_id === p.id),
      actions: s.actions
        .filter((a) => a.plan_id === p.id)
        .sort((a, b) => a.pdca_cycle - b.pdca_cycle || a.due_date.localeCompare(b.due_date) || a.id - b.id)
        .map((a) => ({
          ...a,
          responsible_name: userById(a.responsible_id).display_name,
          completed_by_name: a.completed_by ? userById(a.completed_by).display_name : null,
        })),
      verifications,
      current_verification: current,
      readiness_missing: ["NOVO", "ANALISE"].includes(p.status) ? readinessMissing(s, p) : [],
      permissions: {
        manage: isOwner(user, p) || isManager(user, p.area_id),
        cancel: isManager(user, p.area_id),
        verify: !!canVerify,
        edit: hasRole(user, p.area_id, ["RESPONSAVEL", "COLABORADOR", "GESTOR"]),
      },
      allowed_transitions: (TRANSITIONS[p.status] || []).filter((t) => t !== "AGUARDANDO_EFICACIA"),
    });
  }

  // ---------- máquina de estados ----------
  function checkTransition(s, p, to, cycle) {
    if (FINAL_STATUSES.has(p.status) && to !== p.status) throw conflict("Plano concluído/cancelado não pode mudar de estado");
    const c = cycle ?? p.pdca_cycle;
    const acts = s.actions.filter((a) => a.plan_id === p.id && a.pdca_cycle === c);
    if (to === "EM_EXECUCAO") {
      if (!acts.some((a) => a.status !== "CANCELADA")) throw conflict("Inclua ao menos uma ação 5W2H antes de iniciar a execução");
      if (!s.verifs.some((v) => v.plan_id === p.id && v.pdca_cycle === c)) throw conflict("Defina o critério de eficácia antes de iniciar a execução");
      if (p.plan_type === "PROBLEMA" && !s.causes.some((x) => x.plan_id === p.id && x.pdca_cycle === c))
        throw conflict("Plano do tipo PROBLEMA exige análise de causa no ciclo vigente");
    }
    if (to === "AGUARDANDO_EFICACIA" && (acts.some((a) => ["PENDENTE", "EM_ANDAMENTO"].includes(a.status)) || !acts.some((a) => a.status === "CONCLUIDA")))
      throw conflict("Todas as ações do ciclo devem estar concluídas com evidência");
    if (to === "CONCLUIDO_EFICAZ") {
      if (p.status !== "AGUARDANDO_EFICACIA") throw conflict("Conclusão só é permitida a partir de AGUARDANDO_EFICACIA");
      if (!s.verifs.some((v) => v.plan_id === p.id && v.pdca_cycle === c && v.result === "EFICAZ"))
        throw conflict("Plano não pode ser concluído sem verificação de eficácia EFICAZ");
    }
  }

  function setStatus(s, actor, p, to, extra = {}, action = "MUDAR_STATUS") {
    checkTransition(s, p, to, extra.pdca_cycle);
    const before = planCore(p);
    Object.assign(p, { status: to, ...extra, row_version: p.row_version + 1 });
    if (to === "CONCLUIDO_EFICAZ") p.closed_at = nowStamp();
    if (to === "AGUARDANDO_EFICACIA") {
      const v = s.verifs.find((x) => x.plan_id === p.id && x.pdca_cycle === p.pdca_cycle);
      if (v) v.scheduled_date = addDays(today(), v.observation_window_days);
    }
    audit(s, actor, { areaId: p.area_id, action, entity: "PLANO", entityId: p.id, before, after: planCore(p) });
  }

  // ---------- inclusões ----------
  function insertCause(s, actor, p, body) {
    const statement = text(body.statement, "rootCause.statement", { max: 2000 });
    const whys = (body.fiveWhys || []).map((w) => (typeof w === "string" ? w.trim() : "")).filter(Boolean);
    const fish = (body.ishikawa || []).filter((f) => f && String(f.description || "").trim());
    if (whys.length === 0 && fish.length === 0) throw invalid("Registre ao menos os 5 Porquês ou uma causa no Ishikawa para sustentar a causa raiz");
    if (whys.length > 7) throw invalid("Máximo de 7 porquês");
    s.seq.cause += 1;
    const cause = {
      id: s.seq.cause,
      plan_id: p.id,
      pdca_cycle: p.pdca_cycle,
      root_cause_statement: statement,
      created_by: actor.id,
      created_at: nowStamp(),
      five_whys: whys.map((answer, i) => ({ seq: i + 1, answer })),
      ishikawa: fish.map((f) => ({
        category: oneOf(f.category, ISHIKAWA, "ishikawa.category"),
        description: String(f.description).trim(),
        is_probable: f.isProbable ? 1 : 0,
      })),
    };
    s.causes.push(cause);
    audit(s, actor, {
      areaId: p.area_id, action: "REGISTRAR_CAUSA", entity: "CAUSA", entityId: cause.id,
      after: { plan_id: p.id, pdca_cycle: p.pdca_cycle, root_cause_statement: statement, five_whys: whys, ishikawa: cause.ishikawa },
    });
    return cause.id;
  }

  function insertAction(s, actor, p, body, rootCauseId) {
    const a = {
      plan_id: p.id,
      pdca_cycle: p.pdca_cycle,
      root_cause_id: rootCauseId ?? null,
      what_text: text(body.what, "ação: O quê", { max: 500 }),
      why_text: text(body.why, "ação: Por quê", { required: false, max: 500 }),
      where_text: text(body.where, "ação: Onde", { required: false, max: 160 }),
      responsible_id: activeUser(body.responsibleId, "ação: Quem").id,
      due_date: body.dueDate,
      how_text: text(body.how, "ação: Como", { required: false, max: 500 }),
      how_much: num(body.howMuch, "ação: Quanto", { required: false }),
      status: "PENDENTE",
      started_at: null,
      completed_at: null,
      completed_by: null,
      completion_evidence: null,
    };
    if (!isDate(a.due_date)) throw invalid("ação: Quando (data) inválida");
    if (a.due_date > p.due_date) throw invalid(`ação "${a.what_text}": prazo maior que o prazo do plano (${p.due_date})`);
    s.seq.action += 1;
    a.id = s.seq.action;
    s.actions.push(a);
    audit(s, actor, { areaId: p.area_id, action: "CRIAR_ACAO", entity: "ACAO", entityId: a.id, after: a });
    return a.id;
  }

  function upsertCriterion(s, actor, p, body) {
    const verifier = activeUser(body.verifierId, "eficácia: verificador");
    if (verifier.id === p.owner_id) throw invalid("O verificador da eficácia não pode ser o responsável pelo plano");
    const data = {
      plan_id: p.id,
      pdca_cycle: p.pdca_cycle,
      criterion: text(body.criterion, "eficácia: critério", { max: 500 }),
      kpi_id: body.kpiId ? Number(body.kpiId) : null,
      indicator: text(body.indicator, "eficácia: indicador", { max: 160 }),
      baseline_value: num(body.baselineValue, "eficácia: linha de base"),
      target_value: num(body.targetValue, "eficácia: meta"),
      higher_is_better: body.higherIsBetter ? 1 : 0,
      observation_window_days: int(body.windowDays ?? 30, "eficácia: janela de observação (dias)", 0, 365),
      verifier_id: verifier.id,
    };
    const improves = data.higher_is_better ? data.target_value > data.baseline_value : data.target_value < data.baseline_value;
    if (p.plan_type !== "OBJETIVO" && !improves) throw invalid("A meta de eficácia deve representar melhoria em relação à linha de base");
    const existing = s.verifs.find((v) => v.plan_id === p.id && v.pdca_cycle === p.pdca_cycle);
    if (existing) {
      if (existing.result !== "PENDENTE") throw conflict("A eficácia deste ciclo já foi julgada");
      if (!["NOVO", "ANALISE"].includes(p.status)) throw conflict("O critério de eficácia só pode ser alterado na fase de planejamento (P)");
      const before = { ...existing };
      Object.assign(existing, data);
      audit(s, actor, { areaId: p.area_id, action: "ALTERAR_CRITERIO_EFICACIA", entity: "EFICACIA", entityId: existing.id, before, after: existing });
      return existing.id;
    }
    s.seq.eff += 1;
    const v = { id: s.seq.eff, ...data, scheduled_date: null, measured_value: null, result: "PENDENTE", verification_evidence: null, standardization: null, verified_at: null };
    s.verifs.push(v);
    audit(s, actor, { areaId: p.area_id, action: "DEFINIR_CRITERIO_EFICACIA", entity: "EFICACIA", entityId: v.id, after: v });
    return v.id;
  }

  const findPlan = (s, id) => {
    const p = s.plans.find((x) => x.id === Number(id));
    if (!p) throw notFound("Plano não encontrado");
    return p;
  };
  const findAction = (s, id) => {
    const a = s.actions.find((x) => x.id === Number(id));
    if (!a) throw notFound("Ação não encontrada");
    return { action: a, plan: findPlan(s, a.plan_id) };
  };

  // ---------- comandos (alteram o estado) ----------
  const cmd = {
    createPlan(s, actor, body) {
      const areaId = Number(body.areaId);
      if (!hasRole(actor, areaId, ["RESPONSAVEL", "COLABORADOR", "GESTOR"])) throw forbidden("Sem permissão para abrir planos nesta área");
      const planType = oneOf(body.planType, PLAN_TYPES, "planType");
      const origin = oneOf(body.origin, ORIGINS, "origin");
      const owner = activeUser(body.ownerId ?? actor.id, "responsável");
      if (!isDate(body.dueDate) || body.dueDate < today()) throw invalid("Prazo do plano inválido ou no passado");
      const g = int(body.gut?.gravity, "GUT: gravidade", 1, 5);
      const u = int(body.gut?.urgency, "GUT: urgência", 1, 5);
      const t = int(body.gut?.trend, "GUT: tendência", 1, 5);
      s.seq.plan += 1;
      const score = g * u * t;
      const p = {
        id: s.seq.plan,
        code: `PA-${today().slice(0, 4)}-${String(s.seq.plan).padStart(6, "0")}`,
        area_id: areaId,
        title: text(body.title, "title", { max: 200 }),
        plan_type: planType,
        origin,
        external_ref: text(body.externalRef, "externalRef", { required: origin === "SISTEMA_8D", max: 60 }),
        kpi_id: body.kpiId ? Number(body.kpiId) : null,
        description: text(body.description, "description"),
        gut_gravity: g,
        gut_urgency: u,
        gut_trend: t,
        gut_score: score,
        priority: score >= 64 ? "A" : score >= 27 ? "B" : "C",
        status: "NOVO",
        pdca_cycle: 1,
        escalation_level: 1,
        escalated_at: null,
        owner_id: owner.id,
        sponsor_id: body.sponsorId
          ? (() => {
              const sp = activeUser(body.sponsorId, "patrocinador");
              if (!hasRole({ access: accessOf(sp.id) }, areaId, ["GESTOR"])) throw invalid("O patrocinador precisa ser gestor da área do plano");
              return sp.id;
            })()
          : null,
        created_by: actor.id,
        due_date: body.dueDate,
        closed_at: null,
        cancel_reason: null,
        row_version: 1,
        created_at: nowStamp(),
      };
      s.plans.push(p);
      audit(s, actor, { areaId, action: "CRIAR_PLANO", entity: "PLANO", entityId: p.id, after: planCore(p) });
      let causeId = null;
      if (body.rootCause && String(body.rootCause.statement || "").trim()) causeId = insertCause(s, actor, p, body.rootCause);
      for (const a of body.actions || []) insertAction(s, actor, p, a, causeId);
      if (body.effectiveness && String(body.effectiveness.criterion || "").trim()) upsertCriterion(s, actor, p, body.effectiveness);
      if (causeId || (body.actions || []).length > 0 || planType !== "PROBLEMA") setStatus(s, actor, p, "ANALISE");
      if (p.status === "ANALISE" && readinessMissing(s, p).length === 0) setStatus(s, actor, p, "EM_EXECUCAO");
      return p.id;
    },

    transition(s, actor, planId, to, reason) {
      const p = findPlan(s, planId);
      assertCanManage(actor, p);
      if (FINAL_STATUSES.has(p.status)) throw conflict("Plano já finalizado");
      if (!(TRANSITIONS[p.status] || []).includes(to))
        throw conflict(`Transição ${p.status} → ${to} não permitida${to === "CONCLUIDO_EFICAZ" ? ": a conclusão exige a verificação de eficácia" : ""}`);
      const extra = {};
      if (to === "CANCELADO") {
        if (!isManager(actor, p.area_id)) throw forbidden("Somente o gestor da área pode cancelar planos");
        extra.cancel_reason = text(reason, "motivo do cancelamento", { max: 500 });
      }
      if (to === "EM_EXECUCAO") {
        const missing = readinessMissing(s, p);
        if (missing.length) throw conflict(`Para iniciar a execução falta: ${missing.join(", ")}`);
      }
      setStatus(s, actor, p, to, extra);
    },

    addRootCause(s, actor, planId, body) {
      const p = findPlan(s, planId);
      assertCanManage(actor, p);
      if (!["NOVO", "ANALISE"].includes(p.status)) throw conflict("A análise de causa é registrada na fase de planejamento (P)");
      insertCause(s, actor, p, body);
      if (p.status === "NOVO") setStatus(s, actor, p, "ANALISE");
    },

    addAction(s, actor, planId, body) {
      const p = findPlan(s, planId);
      assertCanManage(actor, p);
      if (!["NOVO", "ANALISE", "EM_EXECUCAO"].includes(p.status)) throw conflict("Não é possível incluir ações nesta fase");
      const lastCause = s.causes.filter((c) => c.plan_id === p.id && c.pdca_cycle === p.pdca_cycle).pop();
      insertAction(s, actor, p, body, lastCause?.id);
      if (p.status === "NOVO") setStatus(s, actor, p, "ANALISE");
    },

    setCriterion(s, actor, planId, body) {
      const p = findPlan(s, planId);
      assertCanManage(actor, p);
      if (!["NOVO", "ANALISE"].includes(p.status)) throw conflict("O critério de eficácia é definido no planejamento, antes da execução");
      upsertCriterion(s, actor, p, body);
    },

    startAction(s, actor, actionId) {
      const { action: a, plan: p } = findAction(s, actionId);
      if (!(a.responsible_id === actor.id || isOwner(actor, p) || isManager(actor, p.area_id)))
        throw forbidden("Somente o responsável pela ação, o dono do plano ou o gestor");
      if (p.status !== "EM_EXECUCAO") throw conflict("O plano ainda não está em execução (fase D)");
      if (a.status !== "PENDENTE") throw conflict("A ação não está pendente");
      const before = { ...a };
      Object.assign(a, { status: "EM_ANDAMENTO", started_at: nowStamp() });
      audit(s, actor, { areaId: p.area_id, action: "INICIAR_ACAO", entity: "ACAO", entityId: a.id, before, after: a });
      return { id: a.id };
    },

    completeAction(s, actor, actionId, body) {
      const { action: a, plan: p } = findAction(s, actionId);
      if (!(a.responsible_id === actor.id || isOwner(actor, p) || isManager(actor, p.area_id)))
        throw forbidden("Somente o responsável pela ação, o dono do plano ou o gestor");
      if (p.status !== "EM_EXECUCAO") throw conflict("O plano não está em execução (fase D)");
      if (!["PENDENTE", "EM_ANDAMENTO"].includes(a.status)) throw conflict("Ação já finalizada");
      const evidence = text(body.evidence, "evidência de execução", { max: 4000 });
      if (evidence.length < 10) throw invalid("Descreva a evidência objetiva de execução (mín. 10 caracteres)");
      const before = { ...a };
      Object.assign(a, { status: "CONCLUIDA", completed_at: nowStamp(), completed_by: actor.id, completion_evidence: evidence, started_at: a.started_at || nowStamp() });
      audit(s, actor, { areaId: p.area_id, action: "CONCLUIR_ACAO", entity: "ACAO", entityId: a.id, before, after: a });
      const open = s.actions.filter((x) => x.plan_id === p.id && x.pdca_cycle === p.pdca_cycle && ["PENDENTE", "EM_ANDAMENTO"].includes(x.status)).length;
      if (open === 0) setStatus(s, actor, p, "AGUARDANDO_EFICACIA", {}, "ACOES_CONCLUIDAS_AGUARDA_EFICACIA");
      return { id: a.id, planStatus: p.status, openActions: open };
    },

    cancelAction(s, actor, actionId, body) {
      const { action: a, plan: p } = findAction(s, actionId);
      assertCanManage(actor, p);
      if (!["PENDENTE", "EM_ANDAMENTO"].includes(a.status)) throw conflict("Ação já finalizada");
      const reason = text(body.reason, "motivo", { max: 500 });
      const before = { ...a };
      Object.assign(a, { status: "CANCELADA", completion_evidence: `CANCELADA: ${reason}` });
      audit(s, actor, { areaId: p.area_id, action: "CANCELAR_ACAO", entity: "ACAO", entityId: a.id, before, after: a });
      return { id: a.id };
    },

    verifyEffectiveness(s, actor, planId, body) {
      const p = findPlan(s, planId);
      if (p.status !== "AGUARDANDO_EFICACIA") throw conflict("O plano não está aguardando verificação de eficácia");
      if (p.owner_id === actor.id) throw forbidden("O responsável pelo plano não pode verificar a própria eficácia");
      const v = s.verifs.find((x) => x.plan_id === p.id && x.pdca_cycle === p.pdca_cycle);
      if (!v) throw conflict("Critério de eficácia não definido para o ciclo vigente");
      if (!(v.verifier_id === actor.id || isManager(actor, p.area_id))) throw forbidden("Somente o verificador designado ou o gestor da área");
      if (v.scheduled_date && today() < v.scheduled_date)
        throw conflict(`Janela de observação em andamento: a eficácia pode ser julgada a partir de ${v.scheduled_date.split("-").reverse().join("/")}`);
      const result = oneOf(body.result, ["EFICAZ", "INEFICAZ"], "result");
      const measured = num(body.measuredValue, "valor medido");
      const evidence = text(body.evidence, "evidência da verificação", { max: 4000 });
      const met = v.higher_is_better ? measured >= v.target_value : measured <= v.target_value;
      if (result === "EFICAZ" && !met) throw conflict(`Valor medido (${measured}) não atinge a meta (${v.target_value}): o plano não pode ser considerado eficaz`);
      const standardization = result === "EFICAZ" ? text(body.standardization, "padronização (o que foi padronizado/treinado)", { max: 4000 }) : null;
      const before = { ...v };
      Object.assign(v, { measured_value: measured, result, verification_evidence: evidence, standardization, verified_at: nowStamp(), verifier_id: actor.id });
      audit(s, actor, { areaId: p.area_id, action: "VERIFICAR_EFICACIA", entity: "EFICACIA", entityId: v.id, before, after: { ...v, plan_id: p.id, target_met: met } });
      if (result === "EFICAZ") {
        setStatus(s, actor, p, "CONCLUIDO_EFICAZ", {}, "CONCLUIR_PLANO_EFICAZ");
        return { result, status: "CONCLUIDO_EFICAZ" };
      }
      // Ineficaz: reabre em novo ciclo PDCA, herdando o critério com a nova linha de base.
      const cycle = p.pdca_cycle + 1;
      setStatus(s, actor, p, "ANALISE", { pdca_cycle: cycle }, "REABRIR_CICLO_INEFICAZ");
      s.seq.eff += 1;
      const nv = {
        id: s.seq.eff, plan_id: p.id, pdca_cycle: cycle, criterion: v.criterion, kpi_id: v.kpi_id, indicator: v.indicator,
        baseline_value: measured, target_value: v.target_value, higher_is_better: v.higher_is_better,
        observation_window_days: v.observation_window_days, verifier_id: actor.id, scheduled_date: null, measured_value: null,
        result: "PENDENTE", verification_evidence: null, standardization: null, verified_at: null,
      };
      s.verifs.push(nv);
      audit(s, actor, { areaId: p.area_id, action: "DEFINIR_CRITERIO_EFICACIA", entity: "EFICACIA", entityId: nv.id, after: nv });
      return { result, status: "ANALISE", pdcaCycle: cycle };
    },

    // Sobe o nível de escalada de planos atrasados (N2 após 3 dias, N3 após 10).
    escalate(s) {
      const t = today();
      const changed = [];
      for (const p of s.plans) {
        if (FINAL_STATUSES.has(p.status) || p.due_date >= t) continue;
        const late = daysBetween(p.due_date, t);
        const level = late >= ESCALATE_N3_DAYS ? 3 : late >= ESCALATE_N2_DAYS ? 2 : 1;
        if (level <= p.escalation_level) continue;
        const before = { id: p.id, escalation_level: p.escalation_level };
        Object.assign(p, { escalation_level: level, escalated_at: nowStamp() });
        audit(s, { id: null, upn: "sistema.escalada" }, {
          areaId: p.area_id, action: "ESCALAR_PLANO", entity: "PLANO", entityId: p.id, before, after: { id: p.id, escalation_level: level, dias_atraso: late },
        });
        changed.push(p.code);
      }
      return changed;
    },
  };

  // ---------- sessão do usuário ----------
  function sessionFor(upn) {
    const u = allUsers().find((x) => x.upn === upn);
    if (!u) throw new ApiError(403, "Usuário não cadastrado ou inativo");
    return { id: u.id, upn: u.upn, displayName: u.display_name, access: accessOf(u.id) };
  }

  // Alteração com registro de tentativas bloqueadas na trilha.
  function mutate(upn, path, fn) {
    const me = sessionFor(upn);
    try {
      return tx((s) => fn(s, me));
    } catch (err) {
      if (err instanceof ApiError && [401, 403, 409].includes(err.status))
        tx((s) =>
          audit(s, me, {
            action: err.status === 409 ? "REGRA_BLOQUEOU" : "ACESSO_NEGADO",
            entity: "HTTP",
            entityId: path.slice(0, 40),
            after: { path, status: err.status, motivo: err.message },
          })
        );
      throw err;
    }
  }
  // Leitura: antes aplica a escalada automática.
  function read(upn, fn) {
    if (S.plans.some((p) => !FINAL_STATUSES.has(p.status) && p.due_date < today())) {
      const probe = structuredClone(S);
      if (cmd.escalate(probe).length) tx((s) => cmd.escalate(s));
    }
    return structuredClone(fn(S, sessionFor(upn)));
  }
  const areaIdsOf = (me) => [...me.access.keys()];

  function visiblePlans(s, me, areaId) {
    const mine = new Set(areaIdsOf(me));
    const only = areaId ? new Set(subtree(areaId)) : null;
    return s.plans.filter((p) => mine.has(p.area_id) || isInvolved(s, me.id, p.id)).filter((p) => !only || only.has(p.area_id));
  }

  // ---------- API pública (mesmos nomes usados pelas telas) ----------
  const api = {
    me: (upn) =>
      read(upn, (s, me) => ({
        id: me.id,
        upn: me.upn,
        displayName: me.displayName,
        areas: AREAS.filter((a) => me.access.has(a.id)).map((a) => ({ ...a, roles: [...me.access.get(a.id)] })),
        isAdmin: isAdmin(me),
        rules: { enforceObservationWindow: true },
      })),

    users: () => structuredClone(allUsers()),

    searchPeople(upn, { q = "", role, areaId } = {}) {
      sessionFor(upn);
      const term = normalize(String(q).trim());
      const match = (name, mail) => !term || normalize(name).includes(term) || mail.includes(term);
      let local = allUsers().filter((u) => match(u.display_name, u.upn));
      if (role === "GESTOR" && areaId) {
        const chain = [];
        let a = areaById(areaId);
        while (a) {
          chain.push(a.id);
          a = areaById(a.parent_id);
        }
        const managers = new Set(USER_ROLES.filter((r) => ["GESTOR", "ADMIN"].includes(r.role) && chain.includes(r.area_id)).map((r) => r.user_id));
        local = local.filter((u) => managers.has(u.id));
      }
      const results = local.slice(0, 15).map((u) => ({
        localId: u.id, entraId: u.entra_oid || null, displayName: u.display_name, upn: u.upn,
        jobTitle: u.job_title || null, department: u.department || null, source: "LOCAL",
      }));
      if (role !== "GESTOR" && term.length >= 2) {
        const known = new Set(allUsers().map((u) => u.upn));
        DIRECTORY.filter((d) => !known.has(d.upn) && match(d.displayName, d.upn))
          .slice(0, 15)
          .forEach((d) => results.push({ localId: null, ...d, source: "MS365" }));
      }
      return { source: "ms365", results: results.slice(0, 20) };
    },

    ensureUser(upn, entraId) {
      const d = DIRECTORY.find((x) => x.entraId === entraId);
      if (!d) throw invalid("Identificador do Entra ID inválido");
      const existing = allUsers().find((u) => u.entra_oid === entraId || u.upn === d.upn);
      if (existing) return structuredClone(existing);
      return mutate(upn, "POST /api/directory/users", (s, me) => {
        const u = {
          id: 100 + s.extraUsers.length + 1, upn: d.upn, display_name: d.displayName, entra_oid: d.entraId,
          job_title: d.jobTitle, department: d.department, source: "DIRETORIO",
        };
        s.extraUsers.push(u);
        audit(s, me, { action: "IMPORTAR_USUARIO_MS365", entity: "USUARIO", entityId: u.id, after: u });
        return structuredClone(u);
      });
    },

    kpis: (upn) => read(upn, (s, me) => KPIS.filter((k) => me.access.has(k.area_id)).map((k) => ({ ...k, area_name: areaById(k.area_id).name }))),

    plans: (upn, f = {}) =>
      read(upn, (s, me) => {
        const q = (f.q || "").toLowerCase();
        const order = ["VERMELHO", "AMARELO", "VERDE", "CINZA"];
        return visiblePlans(s, me, f.areaId)
          .map((p) => planSummary(s, p))
          .filter(
            (p) =>
              (!f.status || f.status.split(",").includes(p.status)) &&
              (!f.planType || p.plan_type === f.planType) &&
              (f.mine !== "true" || p.owner_id === me.id) &&
              (!q || [p.title, p.code, p.external_ref].some((x) => String(x || "").toLowerCase().includes(q)))
          )
          .sort((a, b) => order.indexOf(a.farol) - order.indexOf(b.farol) || a.priority.localeCompare(b.priority) || a.due_date.localeCompare(b.due_date));
      }),

    // Todas as ações visíveis, com dados do plano — base da visão "Ações".
    actions: (upn, f = {}) =>
      read(upn, (s, me) => {
        const t = today();
        const plans = new Map(visiblePlans(s, me, f.areaId).map((p) => [p.id, p]));
        const q = (f.q || "").toLowerCase();
        return s.actions
          .filter((a) => plans.has(a.plan_id))
          .map((a) => {
            const p = plans.get(a.plan_id);
            const open = ["PENDENTE", "EM_ANDAMENTO"].includes(a.status);
            return {
              ...a,
              current_cycle: a.pdca_cycle === p.pdca_cycle,
              responsible_name: userById(a.responsible_id).display_name,
              plan_code: p.code,
              plan_title: p.title,
              plan_status: p.status,
              area_name: areaById(p.area_id).name,
              late: open && a.due_date < t,
              farol: !open ? "CINZA" : a.due_date < t ? "VERMELHO" : a.due_date <= addDays(t, 7) ? "AMARELO" : "VERDE",
            };
          })
          .filter(
            (a) =>
              a.current_cycle &&
              (!f.status || f.status.split(",").includes(a.status)) &&
              (f.mine !== "true" || a.responsible_id === me.id) &&
              (f.late !== "true" || a.late) &&
              (!q || [a.what_text, a.plan_code, a.plan_title, a.responsible_name].some((x) => String(x || "").toLowerCase().includes(q)))
          )
          .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id - b.id);
      }),

    dashboard: (upn, areaId) =>
      read(upn, (s, me) => {
        const list = visiblePlans(s, me, areaId).filter((p) => me.access.has(p.area_id)).map((p) => planSummary(s, p));
        const open = (p) => !FINAL_STATUSES.has(p.status);
        const ids = new Set(list.map((p) => p.id));
        const vs = s.verifs.filter((v) => ids.has(v.plan_id));
        const as = s.actions.filter((a) => ids.has(a.plan_id));
        const done = as.filter((a) => a.status === "CONCLUIDA");
        const ok = vs.filter((v) => v.result === "EFICAZ").length;
        const nok = vs.filter((v) => v.result === "INEFICAZ").length;
        const closed = s.plans.filter((p) => ids.has(p.id) && p.status === "CONCLUIDO_EFICAZ");
        const lead = closed.length
          ? Math.round((closed.reduce((acc, p) => acc + daysBetween(p.created_at.slice(0, 10), p.closed_at.slice(0, 10)), 0) / closed.length) * 10) / 10
          : null;
        const count = (fn) => list.filter(fn).length;
        return {
          totals: {
            total: list.length,
            abertos: count(open),
            atrasados: count((p) => p.farol === "VERMELHO"),
            vencendo: count((p) => p.farol === "AMARELO"),
            aguardando_eficacia: count((p) => p.status === "AGUARDANDO_EFICACIA"),
            concluidos_eficazes: count((p) => p.status === "CONCLUIDO_EFICAZ"),
            escalados_n3: count((p) => p.escalation_level === 3 && open(p)),
            prioridade_a: count((p) => p.priority === "A" && open(p)),
          },
          byStatus: Object.keys(PHASE_BY_STATUS).map((st) => ({ status: st, qtd: count((p) => p.status === st), fase: PHASE_BY_STATUS[st] })).filter((x) => x.qtd),
          byAreaType: ["FABRICA", "APOIO", "ADMINISTRATIVO", "UNIDADE"]
            .map((t) => ({
              area_type: t,
              total: count((p) => p.area_type === t),
              atrasados: count((p) => p.area_type === t && p.farol === "VERMELHO"),
              eficazes: count((p) => p.area_type === t && p.status === "CONCLUIDO_EFICAZ"),
            }))
            .filter((x) => x.total),
          effectiveness: {
            eficazes: ok,
            ineficazes: nok,
            verificacoes_vencidas: vs.filter((v) => v.result === "PENDENTE" && v.scheduled_date && v.scheduled_date <= today()).length,
            taxa_eficacia: ok + nok ? Math.round((ok / (ok + nok)) * 1000) / 10 : null,
          },
          actions: {
            total: as.length,
            concluidas: done.length,
            atrasadas: as.filter((a) => ["PENDENTE", "EM_ANDAMENTO"].includes(a.status) && a.due_date < today()).length,
            pct_no_prazo: done.length ? Math.round((done.filter((a) => a.completed_at.slice(0, 10) <= a.due_date).length / done.length) * 1000) / 10 : null,
          },
          leadTimeDias: lead,
        };
      }),

    plan: (upn, id) => read(upn, (s, me) => planDetail(s, me, id)),

    createPlan(upn, body) {
      const id = mutate(upn, "POST /api/plans", (s, me) => cmd.createPlan(s, me, body));
      return read(upn, (s, me) => planDetail(s, me, id));
    },
    transition(upn, id, to, reason) {
      mutate(upn, `POST /api/plans/${id}/transition`, (s, me) => cmd.transition(s, me, id, to, reason));
      return read(upn, (s, me) => planDetail(s, me, id));
    },
    addRootCause(upn, id, body) {
      mutate(upn, `POST /api/plans/${id}/root-causes`, (s, me) => cmd.addRootCause(s, me, id, body));
      return read(upn, (s, me) => planDetail(s, me, id));
    },
    addAction(upn, id, body) {
      mutate(upn, `POST /api/plans/${id}/actions`, (s, me) => cmd.addAction(s, me, id, body));
      return read(upn, (s, me) => planDetail(s, me, id));
    },
    setCriterion(upn, id, body) {
      mutate(upn, `PUT /api/plans/${id}/effectiveness-criterion`, (s, me) => cmd.setCriterion(s, me, id, body));
      return read(upn, (s, me) => planDetail(s, me, id));
    },
    verifyEffectiveness(upn, id, body) {
      const result = mutate(upn, `POST /api/plans/${id}/effectiveness-verification`, (s, me) => cmd.verifyEffectiveness(s, me, id, body));
      return { result, plan: read(upn, (s, me) => planDetail(s, me, id)) };
    },
    audit: (upn, id) =>
      read(upn, (s, me) => {
        planDetail(s, me, id);
        const pid = Number(id);
        return s.audit
          .filter((r) => (r.entity === "PLANO" && r.entity_id === String(pid)) || r.after_json?.plan_id === pid || r.before_json?.plan_id === pid)
          .map(({ id, occurred_at, actor_upn, action, entity, entity_id, hash }) => ({ id, occurred_at, actor_upn, action, entity, entity_id, hash }));
      }),
    startAction: (upn, id) => mutate(upn, `POST /api/actions/${id}/start`, (s, me) => cmd.startAction(s, me, id)),
    completeAction: (upn, id, evidence) => mutate(upn, `POST /api/actions/${id}/complete`, (s, me) => cmd.completeAction(s, me, id, { evidence })),
    cancelAction: (upn, id, reason) => mutate(upn, `POST /api/actions/${id}/cancel`, (s, me) => cmd.cancelAction(s, me, id, { reason })),
  };

  // ---------- ferramentas de teste (só no modo demonstração) ----------
  const tools = {
    simulatedToday: () => today(),
    clockOffset: () => S.clockOffsetDays,
    advanceClock(days) {
      tx((s) => {
        s.clockOffsetDays += days;
      });
      return today();
    },
    verifyChain(upn) {
      if (!isAdmin(sessionFor(upn))) throw forbidden("Requer papel ADMIN");
      return verifyChain();
    },
    tamperAudit() {
      const rec = S.audit[Math.min(2, S.audit.length - 1)];
      if (!rec) return null;
      rec.actor_upn = "invasor@externo.com"; // altera por fora, sem refazer o hash
      persist(S, S);
      return rec.id;
    },
    reset() {
      S = seedState();
      persist(null, S);
      return today();
    },
  };

  // ---------- dados de exemplo ----------
  function seedState() {
    const saved = S;
    S = emptyState();
    const d = (n) => addDays(today(), n);
    const as = (id) => ({ ...userById(id), access: accessOf(id) });
    const [, bruno, carla, diego, eva] = [1, 2, 3, 4, 5].map(as);
    const ana = as(1);
    const s = structuredClone(S);
    const V = cmd;

    const p1 = V.createPlan(s, bruno, {
      areaId: 2, title: "Refugo elevado na prensa P-12", planType: "PROBLEMA", origin: "DESVIO_KPI", kpiId: 1,
      description: "Refugo subiu de 1,4% para 3,2% no turno B", gut: { gravity: 4, urgency: 4, trend: 4 }, dueDate: d(30), sponsorId: 1,
      rootCause: {
        statement: "Desgaste da matriz sem plano de troca preventiva",
        fiveWhys: ["Peças com rebarba", "Matriz desgastada", "Troca só corretiva", "Sem contador de golpes"],
        ishikawa: [{ category: "MAQUINA", description: "Matriz com 450 mil golpes", isProbable: true }],
      },
      actions: [
        { what: "Instalar contador de golpes na P-12", responsibleId: 2, dueDate: d(10), howMuch: 3500 },
        { what: "Incluir troca preventiva da matriz no plano de manutenção", responsibleId: 3, dueDate: d(15) },
      ],
      effectiveness: { criterion: "Refugo ≤ 1,5% por 4 semanas", kpiId: 1, indicator: "Índice de refugo (%)", baselineValue: 3.2, targetValue: 1.5, windowDays: 0, verifierId: 5 },
    });
    const a1 = s.actions.filter((a) => a.plan_id === p1);
    V.completeAction(s, bruno, a1[0].id, { evidence: "Contador instalado, OS 4471, foto anexada" });
    V.completeAction(s, carla, a1[1].id, { evidence: "Plano de manutenção PM-P12 rev.4 publicado" });
    V.verifyEffectiveness(s, eva, p1, { result: "INEFICAZ", measuredValue: 2.4, evidence: "Refugo 2,4% nas 4 semanas" });
    V.addRootCause(s, bruno, p1, { statement: "Lubrificação insuficiente da matriz", fiveWhys: ["Atrito alto", "Bico entupido", "Sem inspeção do bico"] });
    V.addAction(s, bruno, p1, { what: "Incluir inspeção do bico no checklist TPM", responsibleId: 2, dueDate: d(12) });
    V.transition(s, bruno, p1, "EM_EXECUCAO");
    V.completeAction(s, bruno, s.actions.find((a) => a.plan_id === p1 && a.pdca_cycle === 2).id, { evidence: "Checklist TPM rev.7 com item 14 incluído" });
    V.verifyEffectiveness(s, eva, p1, { result: "EFICAZ", measuredValue: 1.2, evidence: "Refugo 1,2% nas 4 semanas", standardization: "Checklist TPM rev.7 + treinamento do turno B" });

    const p2 = V.createPlan(s, bruno, {
      areaId: 2, title: "Rebarba em suporte 4471 após troca de bobina", planType: "PROBLEMA", origin: "SISTEMA_8D", externalRef: "8D-2026-0042", kpiId: 1,
      description: "Ação vinda do 8D do cliente: rebarba acima de 0,3 mm em 2% das peças do lote 3312", gut: { gravity: 5, urgency: 5, trend: 3 }, dueDate: d(25),
      rootCause: {
        statement: "Folga de faca fora do padrão após setup",
        fiveWhys: ["Rebarba", "Folga de faca alta", "Setup sem verificação", "Checklist sem item de folga"],
        ishikawa: [
          { category: "METODO", description: "Setup sem checklist de folga", isProbable: true },
          { category: "MEDICAO", description: "Calibrador de folga indisponível" },
        ],
      },
      actions: [
        { what: "Incluir verificação de folga no checklist de setup", responsibleId: 2, dueDate: d(10) },
        { what: "Adquirir calibrador de folga por linha", responsibleId: 3, dueDate: d(15), howMuch: 1800 },
      ],
      effectiveness: { criterion: "Zero rebarba > 0,3 mm em 30 dias", indicator: "% peças com rebarba", baselineValue: 2, targetValue: 0, windowDays: 30, verifierId: 5 },
    });
    const a2 = s.actions.filter((a) => a.plan_id === p2);
    V.completeAction(s, bruno, a2[0].id, { evidence: "Checklist SETUP-EST rev.5 com item 9 (folga de faca)" });
    V.startAction(s, carla, a2[1].id);

    V.createPlan(s, carla, {
      areaId: 4, title: "Paradas recorrentes por vazamento hidráulico na P-07", planType: "PROBLEMA", origin: "DESVIO_KPI", kpiId: 3,
      description: "MTBF caiu de 130 h para 85 h; 6 paradas em novembro", gut: { gravity: 4, urgency: 4, trend: 5 }, dueDate: d(40),
    });

    const p4 = V.createPlan(s, diego, {
      areaId: 6, title: "Reduzir turnover de operadores do 3º turno", planType: "MELHORIA", origin: "DESDOBRAMENTO_META", kpiId: 5,
      description: "Turnover 2,6% vs meta 1,8% (desdobramento da meta corporativa de pessoas)", gut: { gravity: 3, urgency: 3, trend: 4 }, dueDate: d(60),
      actions: [{ what: "Programa de integração de 5 dias", responsibleId: 4, dueDate: d(20) }],
      effectiveness: { criterion: "Turnover ≤ 1,8% por 3 meses", indicator: "Turnover mensal (%)", baselineValue: 2.6, targetValue: 1.8, windowDays: 90, verifierId: 1 },
    });
    V.completeAction(s, diego, s.actions.find((a) => a.plan_id === p4).id, { evidence: "Turma 1 integrada, lista de presença assinada" });

    V.createPlan(s, diego, {
      areaId: 7, title: "Fechamento contábil em 5 dias úteis", planType: "OBJETIVO", origin: "DESDOBRAMENTO_META", kpiId: 6,
      description: "Hoje o fechamento leva 9 dias úteis", gut: { gravity: 2, urgency: 3, trend: 3 }, dueDate: d(90),
      actions: [{ what: "Automatizar conciliação bancária", responsibleId: 4, dueDate: d(45), howMuch: 12000 }],
      effectiveness: { criterion: "Fechamento ≤ 5 dias por 2 meses", indicator: "Dias úteis de fechamento", baselineValue: 9, targetValue: 5, windowDays: 60, verifierId: 1 },
    });

    const p6 = V.createPlan(s, eva, {
      areaId: 5, title: "Erros de separação na expedição (picking)", planType: "PROBLEMA", origin: "RECLAMACAO_CLIENTE", kpiId: 4,
      description: "OTIF 93% vs meta 97%: 11 entregas com item trocado no mês", gut: { gravity: 4, urgency: 3, trend: 3 }, dueDate: d(30), ownerId: 5,
      rootCause: { statement: "Endereçamento com etiquetas semelhantes", fiveWhys: ["Item trocado", "Endereços vizinhos semelhantes", "Sem leitura de código de barras"] },
      actions: [{ what: "Implantar conferência por coletor", responsibleId: 5, dueDate: d(5) }],
      effectiveness: { criterion: "OTIF ≥ 97% por 30 dias", indicator: "OTIF (%)", baselineValue: 93, targetValue: 97, higherIsBetter: true, windowDays: 0, verifierId: 1 },
    });
    V.completeAction(s, eva, s.actions.find((a) => a.plan_id === p6).id, { evidence: "Coletores ativos em 100% das rotas, procedimento PO-LOG-07" });

    const p7 = V.createPlan(s, bruno, {
      areaId: 3, title: "Kaizen: reduzir setup da linha de montagem L2", planType: "MELHORIA", origin: "IDEIA_KAIZEN", kpiId: 2,
      description: "Setup médio de 42 min; proposta SMED do time do turno A", gut: { gravity: 2, urgency: 2, trend: 3 }, dueDate: d(5), ownerId: 2,
    });
    s.plans.find((p) => p.id === p7).due_date = d(-4);
    V.escalate(s);
    void ana;
    S = saved;
    return s;
  }

  return { api, tools, seedState, getState: () => S, setState: (s) => (S = s), today };
}
