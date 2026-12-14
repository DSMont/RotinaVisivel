import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/index.js";
import PeoplePicker from "./PeoplePicker.jsx";
import {
  STATUS, PLAN_TYPE, ORIGIN, AREA_TYPE, ISHIKAWA, ACTION_STATUS,
  fmtDate, fmtDateTime, fmtMoney, daysFromToday, todayStr,
} from "../labels.js";

const PDCA = [
  { key: "P", label: "Planejar", statuses: ["NOVO", "ANALISE"] },
  { key: "D", label: "Executar", statuses: ["EM_EXECUCAO"] },
  { key: "C", label: "Verificar eficácia", statuses: ["AGUARDANDO_EFICACIA"] },
  { key: "A", label: "Padronizar", statuses: ["CONCLUIDO_EFICAZ"] },
];

function PdcaSteps({ status }) {
  const idx = PDCA.findIndex((s) => s.statuses.includes(status));
  return (
    <ol className="pdca">
      {PDCA.map((s, i) => (
        <li key={s.key} className={status === "CANCELADO" ? "cancelled" : i < idx || status === "CONCLUIDO_EFICAZ" ? "done" : i === idx ? "active" : ""}>
          <b>{s.key}</b>
          <span>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

function ActionRow({ a, plan, me, highlighted, onDone, setError }) {
  const [evidence, setEvidence] = useState("");
  const [mode, setMode] = useState(null); // "concluir" | "cancelar"
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const rowRef = useRef(null);
  const open = ["PENDENTE", "EM_ANDAMENTO"].includes(a.status);
  const canAct = plan.status === "EM_EXECUCAO" && open && (a.responsible_id === me.id || plan.permissions.manage);
  const canCancel = open && plan.permissions.manage;
  const late = open && a.due_date < todayStr();

  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlighted]);

  const run = async (fn) => {
    setBusy(true);
    try {
      setError(null);
      await fn();
      setMode(null);
      onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <tr ref={rowRef} className={`${late ? "late" : ""} ${highlighted ? "highlight" : ""}`}>
        <td><span className={`chip action-${a.status}`}>{ACTION_STATUS[a.status]}</span></td>
        <td>
          <b>{a.what_text}</b>
          {a.why_text && <small>Por quê: {a.why_text}</small>}
          {a.how_text && <small>Como: {a.how_text}</small>}
        </td>
        <td>{a.responsible_name}</td>
        <td className="nowrap">
          {fmtDate(a.due_date)}
          {late && <small className="danger">atrasada</small>}
        </td>
        <td>{a.where_text || "—"}</td>
        <td className="nowrap">{fmtMoney(a.how_much)}</td>
        <td className="row-actions"><div>
          {canAct && a.status === "PENDENTE" && (
            <button className="btn sm" disabled={busy} onClick={() => run(() => api.startAction(a.id))}>Iniciar</button>
          )}
          {canAct && (
            <button className="btn sm primary" onClick={() => setMode((m) => (m === "concluir" ? null : "concluir"))}>Concluir</button>
          )}
          {canCancel && (
            <button className="btn-ghost sm danger" title="Cancelar ação" onClick={() => setMode((m) => (m === "cancelar" ? null : "cancelar"))}>Cancelar</button>
          )}
          {a.status === "CONCLUIDA" && (
            <small title={a.completion_evidence}>✔ {fmtDateTime(a.completed_at)} · {a.completed_by_name}</small>
          )}
        </div></td>
      </tr>
      {a.status !== "PENDENTE" && a.status !== "EM_ANDAMENTO" && a.completion_evidence && (
        <tr className="evidence-row">
          <td />
          <td colSpan={6}>
            <small><b>{a.status === "CONCLUIDA" ? "Evidência de execução:" : "Motivo:"}</b> {a.completion_evidence}</small>
          </td>
        </tr>
      )}
      {mode === "concluir" && canAct && (
        <tr className="evidence-row">
          <td />
          <td colSpan={6}>
            <div className="inline-form">
              <input autoFocus value={evidence} placeholder="Evidência objetiva de execução (OS, foto, documento, registro…)" onChange={(e) => setEvidence(e.target.value)} />
              <button className="btn primary sm" disabled={busy || evidence.trim().length < 10} onClick={() => run(() => api.completeAction(a.id, evidence))}>
                {busy ? "Salvando…" : "Registrar conclusão"}
              </button>
            </div>
            <small className="muted">Concluir a ação não encerra o plano: a eficácia é verificada depois.</small>
          </td>
        </tr>
      )}
      {mode === "cancelar" && canCancel && (
        <tr className="evidence-row">
          <td />
          <td colSpan={6}>
            <div className="inline-form">
              <input autoFocus value={reason} placeholder="Motivo do cancelamento da ação (obrigatório)" onChange={(e) => setReason(e.target.value)} />
              <button className="btn danger sm" disabled={busy || !reason.trim()} onClick={() => run(() => api.cancelAction(a.id, reason))}>Confirmar cancelamento</button>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function EffectivenessPanel({ plan, users, onDone, setError }) {
  const v = plan.current_verification;
  const [form, setForm] = useState({ measuredValue: "", evidence: "", standardization: "", result: "EFICAZ" });
  const [crit, setCrit] = useState(null);
  const done = plan.actions.filter((a) => a.pdca_cycle === plan.pdca_cycle && a.status === "CONCLUIDA").length;
  const total = plan.actions.filter((a) => a.pdca_cycle === plan.pdca_cycle && a.status !== "CANCELADA").length;
  const measured = form.measuredValue === "" ? null : Number(form.measuredValue);
  const met = v && measured !== null ? (v.higher_is_better ? measured >= v.target_value : measured <= v.target_value) : null;
  const windowOpen = v?.scheduled_date && todayStr() < v.scheduled_date;

  const verify = async () => {
    try {
      setError(null);
      await api.verifyEffectiveness(plan.id, { ...form, measuredValue: Number(form.measuredValue) });
      onDone();
    } catch (e) {
      setError(e.message);
    }
  };
  const saveCriterion = async () => {
    try {
      setError(null);
      await api.setCriterion(plan.id, { ...crit, verifierId: Number(crit.verifierId), windowDays: Number(crit.windowDays) });
      setCrit(null);
      onDone();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <section className="panel effectiveness">
      <h3>Conclusão das ações × Verificação de eficácia</h3>
      <div className="two-gates">
        <div className={`gate ${total > 0 && done === total ? "ok" : ""}`}>
          <small>1 · CONCLUSÃO DAS AÇÕES (D)</small>
          <strong>{done}/{total}</strong>
          <span>{total > 0 && done === total ? "Todas concluídas com evidência" : "Ações em aberto"}</span>
        </div>
        <div className="gate-arrow">→</div>
        <div className={`gate ${v?.result === "EFICAZ" ? "ok" : v?.result === "INEFICAZ" ? "nok" : ""}`}>
          <small>2 · VERIFICAÇÃO DE EFICÁCIA (C)</small>
          <strong>{v ? v.result : "SEM CRITÉRIO"}</strong>
          <span>{v?.scheduled_date ? `Julgamento a partir de ${fmtDate(v.scheduled_date)}` : "A janela começa quando a última ação for concluída"}</span>
        </div>
      </div>

      {v && (
        <dl className="kv">
          <dt>Critério</dt><dd>{v.criterion}</dd>
          <dt>Indicador</dt><dd>{v.indicator}</dd>
          <dt>Linha de base → meta</dt>
          <dd>{v.baseline_value} → <b>{v.target_value}</b> ({v.higher_is_better ? "maior é melhor" : "menor é melhor"})</dd>
          <dt>Janela de observação</dt><dd>{v.observation_window_days} dias</dd>
          <dt>Verificador</dt><dd>{v.verifier_name}</dd>
        </dl>
      )}

      {["NOVO", "ANALISE"].includes(plan.status) && plan.permissions.manage &&
        (crit ? (
          <div className="grid-2 sub-form">
            <label className="span-2">Critério<input value={crit.criterion} onChange={(e) => setCrit({ ...crit, criterion: e.target.value })} /></label>
            <label>Indicador<input value={crit.indicator} onChange={(e) => setCrit({ ...crit, indicator: e.target.value })} /></label>
            <PeoplePicker label="Verificador" users={users} value={crit.verifierId} exclude={[plan.owner_id]} onChange={(x) => setCrit({ ...crit, verifierId: x })} />
            <label>Linha de base<input type="number" step="any" value={crit.baselineValue} onChange={(e) => setCrit({ ...crit, baselineValue: e.target.value })} /></label>
            <label>Meta<input type="number" step="any" value={crit.targetValue} onChange={(e) => setCrit({ ...crit, targetValue: e.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={crit.higherIsBetter} onChange={(e) => setCrit({ ...crit, higherIsBetter: e.target.checked })} /> Maior é melhor</label>
            <label>Janela (dias)<input type="number" min={0} max={365} value={crit.windowDays} onChange={(e) => setCrit({ ...crit, windowDays: e.target.value })} /></label>
            <div className="span-2">
              <button className="btn primary sm" onClick={saveCriterion}>Salvar critério</button>{" "}
              <button className="btn-ghost sm" onClick={() => setCrit(null)}>Cancelar</button>
            </div>
          </div>
        ) : (
          <button
            className="btn sm"
            onClick={() =>
              setCrit({
                criterion: v?.criterion || "",
                indicator: v?.indicator || "",
                baselineValue: v?.baseline_value ?? "",
                targetValue: v?.target_value ?? "",
                higherIsBetter: !!v?.higher_is_better,
                windowDays: v?.observation_window_days ?? 30,
                verifierId: v?.verifier_id ?? "",
              })
            }
          >
            {v ? "Ajustar critério de eficácia" : "Definir critério de eficácia"}
          </button>
        ))}

      {plan.status === "AGUARDANDO_EFICACIA" &&
        (plan.permissions.verify ? (
          <div className="verify-form">
            {windowOpen && (
              <p className="warn">Janela de observação em andamento até {fmtDate(v.scheduled_date)}. O sistema bloqueia o julgamento antes dessa data.</p>
            )}
            <div className="grid-2">
              <label>
                Valor medido do indicador
                <input type="number" step="any" value={form.measuredValue} onChange={(e) => setForm({ ...form, measuredValue: e.target.value })} />
                {met !== null && <small className={met ? "ok" : "danger"}>{met ? "✔ meta atingida" : "✘ meta não atingida"}</small>}
              </label>
              <label>
                Resultado
                <select value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })}>
                  <option value="EFICAZ" disabled={met === false}>Eficaz: concluir e padronizar</option>
                  <option value="INEFICAZ">Ineficaz: reabrir em novo ciclo PDCA</option>
                </select>
              </label>
              <label className="span-2">
                Evidência da verificação
                <textarea rows={2} value={form.evidence} onChange={(e) => setForm({ ...form, evidence: e.target.value })} placeholder="Relatório do indicador, período avaliado, amostras…" />
              </label>
              {form.result === "EFICAZ" && (
                <label className="span-2">
                  Padronização (Act / SDCA)
                  <textarea rows={2} value={form.standardization} onChange={(e) => setForm({ ...form, standardization: e.target.value })} placeholder="Padrão criado/revisado, treinamento realizado, item incluído na rotina…" />
                </label>
              )}
            </div>
            <button
              className="btn primary"
              disabled={form.measuredValue === "" || !form.evidence.trim() || (form.result === "EFICAZ" && !form.standardization.trim())}
              onClick={verify}
            >
              Registrar verificação de eficácia
            </button>
          </div>
        ) : (
          <p className="muted">Aguardando a verificação por {v?.verifier_name}. O responsável pelo plano não pode verificar a própria eficácia.</p>
        ))}

      {plan.verifications
        .filter((h) => h.result !== "PENDENTE")
        .map((h) => (
          <div key={h.id} className={`history ${h.result === "EFICAZ" ? "ok" : "nok"}`}>
            <b>Ciclo {h.pdca_cycle}: {h.result}</b>. Medido {h.measured_value} vs. meta {h.target_value}, por {h.verifier_name} em {fmtDateTime(h.verified_at)}
            <small>Evidência: {h.verification_evidence}</small>
            {h.standardization && <small>Padronização: {h.standardization}</small>}
          </div>
        ))}
    </section>
  );
}

/**
 * Painel lateral do plano.
 * - Esc fecha; ← / → (ou os botões) navegam para o plano anterior/seguinte da lista.
 * - focusActionId: rola e destaca a ação clicada na visão "Ações".
 */
export default function PlanDrawer({ planId, focusActionId, me, users, onClose, onChanged, onPrev, onNext, position }) {
  const [plan, setPlan] = useState(null);
  const [tab, setTab] = useState("plano");
  const [auditRows, setAuditRows] = useState([]);
  const [error, setError] = useState(null);
  const [newAction, setNewAction] = useState(null);
  const [causeForm, setCauseForm] = useState(null);
  const [cancelReason, setCancelReason] = useState(null);
  const ref = useRef(null);

  const load = useCallback(async () => {
    try {
      setPlan(await api.plan(planId));
    } catch (e) {
      setError(e.message);
    }
  }, [planId]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  useEffect(() => {
    if (tab === "auditoria") api.audit(planId).then(setAuditRows).catch((e) => setError(e.message));
  }, [tab, planId, plan]);

  useEffect(() => {
    const onKey = (e) => {
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
      if (e.key === "Escape" && !typing) onClose();
      if (!typing && e.key === "ArrowLeft" && onPrev) onPrev();
      if (!typing && e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  const refresh = async () => {
    await load();
    onChanged();
  };
  const transition = async (to, reason) => {
    if (to === "CANCELADO" && reason === undefined) return setCancelReason("");
    try {
      setError(null);
      setPlan(await api.transition(planId, to, reason));
      setCancelReason(null);
      onChanged();
    } catch (e) {
      setError(e.message);
    }
  };
  const saveAction = async () => {
    try {
      setError(null);
      setPlan(await api.addAction(planId, { ...newAction, responsibleId: Number(newAction.responsibleId) }));
      setNewAction(null);
      onChanged();
    } catch (e) {
      setError(e.message);
    }
  };
  const saveCause = async () => {
    try {
      setError(null);
      setPlan(await api.addRootCause(planId, { statement: causeForm.statement, fiveWhys: causeForm.whys.filter((w) => w.trim()), ishikawa: [] }));
      setCauseForm(null);
      onChanged();
    } catch (e) {
      setError(e.message);
    }
  };

  const nav = (
    <div className="drawer-nav">
      {position && <small className="muted">{position}</small>}
      <button className="btn-icon" onClick={onPrev} disabled={!onPrev} aria-label="Plano anterior" title="Plano anterior (←)">‹</button>
      <button className="btn-icon" onClick={onNext} disabled={!onNext} aria-label="Próximo plano" title="Próximo plano (→)">›</button>
      <button className="btn-icon" onClick={onClose} aria-label="Fechar" title="Fechar (Esc)">✕</button>
    </div>
  );

  if (!plan)
    return (
      <aside className="drawer" ref={ref} tabIndex={-1}>
        <header className="drawer-header"><p className="muted">{error || "Carregando…"}</p>{nav}</header>
      </aside>
    );

  const currentCauses = plan.causes.filter((c) => c.pdca_cycle === plan.pdca_cycle);
  const TRANSITION_LABEL = { ANALISE: "Voltar para análise", EM_EXECUCAO: "Iniciar execução", CANCELADO: "Cancelar plano" };

  return (
    <aside className="drawer" aria-label={`Plano ${plan.code}`} ref={ref} tabIndex={-1}>
      <header className="drawer-header">
        <div>
          <small>{plan.code} · {AREA_TYPE[plan.area_type]} · {plan.area_name}</small>
          <h2>{plan.title}</h2>
          <div className="chips">
            <span className={`chip status-${plan.status}`}>{STATUS[plan.status].label}</span>
            <span className={`badge prio-${plan.priority}`}>Prioridade {plan.priority} · GUT {plan.gut_score}</span>
            <span className="chip">Ciclo PDCA {plan.pdca_cycle}</span>
            {plan.escalation_level > 1 && <span className="chip esc">Escalado N{plan.escalation_level}</span>}
            {plan.external_ref && <span className="chip">Ref.: {plan.external_ref}</span>}
          </div>
        </div>
        {nav}
      </header>

      <PdcaSteps status={plan.status} />

      {plan.permissions.manage && plan.allowed_transitions.length > 0 && (
        <div className="toolbar">
          {plan.allowed_transitions
            .filter((t) => t !== "CANCELADO" || plan.permissions.cancel)
            .map((t) => (
              <button
                key={t}
                className={`btn sm ${t === "CANCELADO" ? "danger" : t === "EM_EXECUCAO" ? "primary" : ""}`}
                disabled={t === "EM_EXECUCAO" && plan.readiness_missing.length > 0}
                onClick={() => transition(t)}
              >
                {TRANSITION_LABEL[t]}
              </button>
            ))}
          {plan.readiness_missing.length > 0 && <small className="warn">Para executar falta: {plan.readiness_missing.join(", ")}</small>}
        </div>
      )}
      {cancelReason !== null && (
        <div className="toolbar inline-form">
          <input autoFocus value={cancelReason} placeholder="Motivo do cancelamento (obrigatório)" onChange={(e) => setCancelReason(e.target.value)} />
          <button className="btn sm danger" disabled={!cancelReason.trim()} onClick={() => transition("CANCELADO", cancelReason)}>Confirmar cancelamento</button>
          <button className="btn-ghost sm" onClick={() => setCancelReason(null)}>Voltar</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      <nav className="tabs">
        {["plano", "auditoria"].map((t) => (
          <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{t === "plano" ? "Plano" : "Trilha de auditoria"}</button>
        ))}
      </nav>

      {tab === "plano" && (
        <div className="drawer-body">
          <section className="panel">
            <dl className="kv">
              <dt>Tipo / origem</dt><dd>{PLAN_TYPE[plan.plan_type]} · {ORIGIN[plan.origin]}</dd>
              <dt>Fenômeno</dt><dd className="pre">{plan.description}</dd>
              <dt>Indicador</dt><dd>{plan.kpi_name ? `${plan.kpi_name} (${plan.kpi_unit})` : "—"}</dd>
              <dt>Responsável</dt><dd>{plan.owner_name}</dd>
              <dt>Patrocinador</dt><dd>{plan.sponsor_name || "—"}</dd>
              <dt>Prazo</dt><dd>{fmtDate(plan.due_date)}</dd>
              {plan.cancel_reason && (<><dt>Motivo do cancelamento</dt><dd>{plan.cancel_reason}</dd></>)}
            </dl>
          </section>

          {(plan.plan_type === "PROBLEMA" || plan.causes.length > 0) && (
            <section className="panel">
              <h3>Análise de causa {plan.pdca_cycle > 1 && <small>(ciclo vigente: {plan.pdca_cycle})</small>}</h3>
              {plan.causes.map((c) => (
                <div key={c.id} className={`cause ${c.pdca_cycle !== plan.pdca_cycle ? "old" : ""}`}>
                  <b>Ciclo {c.pdca_cycle}: {c.root_cause_statement}</b>
                  {c.five_whys.length > 0 && (
                    <ol className="whys">{c.five_whys.map((w) => <li key={w.seq}>{w.answer}</li>)}</ol>
                  )}
                  {c.ishikawa.length > 0 && (
                    <ul className="fish-list">
                      {c.ishikawa.map((f, i) => (
                        <li key={i} className={f.is_probable ? "probable" : ""}><b>{ISHIKAWA[f.category]}:</b> {f.description}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              {["NOVO", "ANALISE"].includes(plan.status) && plan.permissions.manage && currentCauses.length === 0 &&
                (causeForm ? (
                  <div className="sub-form">
                    {causeForm.whys.map((w, i) => (
                      <label key={i} className="why">
                        <span>Por quê {i + 1}?</span>
                        <input value={w} onChange={(e) => setCauseForm({ ...causeForm, whys: causeForm.whys.map((x, j) => (j === i ? e.target.value : x)) })} />
                      </label>
                    ))}
                    <label>Causa raiz<textarea rows={2} value={causeForm.statement} onChange={(e) => setCauseForm({ ...causeForm, statement: e.target.value })} /></label>
                    <button className="btn primary sm" disabled={!causeForm.statement.trim() || causeForm.whys.filter((w) => w.trim()).length < 1} onClick={saveCause}>Salvar análise</button>
                  </div>
                ) : (
                  <button className="btn sm" onClick={() => setCauseForm({ statement: "", whys: ["", "", "", "", ""] })}>
                    Registrar análise do ciclo {plan.pdca_cycle} (5 Porquês)
                  </button>
                ))}
            </section>
          )}

          <section className="panel">
            <h3>Ações 5W2H</h3>
            <div className="table-scroll">
              <table className="table compact">
                <thead>
                  <tr><th>Status</th><th>O quê</th><th>Quem</th><th>Quando</th><th>Onde</th><th>Quanto</th><th /></tr>
                </thead>
                <tbody>
                  {plan.actions.length === 0 && (<tr><td colSpan={7} className="muted">Nenhuma ação cadastrada.</td></tr>)}
                  {plan.actions.map((a) =>
                    a.pdca_cycle === plan.pdca_cycle ? (
                      <ActionRow key={a.id} a={a} plan={plan} me={me} highlighted={a.id === focusActionId} onDone={refresh} setError={setError} />
                    ) : (
                      <tr key={a.id} className="old">
                        <td><span className="chip">Ciclo {a.pdca_cycle}</span></td>
                        <td colSpan={6}>{a.what_text}: {ACTION_STATUS[a.status]}</td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
            {["NOVO", "ANALISE", "EM_EXECUCAO"].includes(plan.status) && plan.permissions.manage &&
              (newAction ? (
                <div className="grid-3 sub-form">
                  <label className="span-3">O quê<input value={newAction.what} onChange={(e) => setNewAction({ ...newAction, what: e.target.value })} /></label>
                  <PeoplePicker label="Quem" users={users} value={newAction.responsibleId} onChange={(v) => setNewAction({ ...newAction, responsibleId: v })} />
                  <label>Quando<input type="date" min={todayStr()} max={plan.due_date} value={newAction.dueDate} onChange={(e) => setNewAction({ ...newAction, dueDate: e.target.value })} /></label>
                  <label>Como<input value={newAction.how} onChange={(e) => setNewAction({ ...newAction, how: e.target.value })} /></label>
                  <label>Onde<input value={newAction.where} onChange={(e) => setNewAction({ ...newAction, where: e.target.value })} /></label>
                  <label>Quanto (R$)<input type="number" min={0} step="0.01" value={newAction.howMuch} onChange={(e) => setNewAction({ ...newAction, howMuch: e.target.value })} /></label>
                  <div className="span-3">
                    <button className="btn primary sm" disabled={!newAction.what.trim() || !newAction.responsibleId} onClick={saveAction}>Salvar ação</button>{" "}
                    <button className="btn-ghost sm" onClick={() => setNewAction(null)}>Cancelar</button>
                  </div>
                </div>
              ) : (
                <button
                  className="btn sm"
                  onClick={() =>
                    setNewAction({ what: "", responsibleId: "", dueDate: plan.due_date < daysFromToday(14) ? plan.due_date : daysFromToday(14), how: "", where: "", howMuch: "" })
                  }
                >
                  + Nova ação
                </button>
              ))}
          </section>

          <EffectivenessPanel plan={plan} users={users} onDone={refresh} setError={setError} />
        </div>
      )}

      {tab === "auditoria" && (
        <div className="drawer-body">
          <p className="muted">Registros imutáveis (append-only) encadeados por hash SHA-256.</p>
          <ol className="audit">
            {auditRows.map((r) => (
              <li key={r.id}>
                <b>{r.action.replaceAll("_", " ")}</b> · {r.entity} #{r.entity_id}
                <small>{fmtDateTime(r.occurred_at)} · {r.actor_upn}</small>
                <code title={r.hash}>{r.hash.slice(0, 16)}…</code>
              </li>
            ))}
          </ol>
        </div>
      )}
    </aside>
  );
}
