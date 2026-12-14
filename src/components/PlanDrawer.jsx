import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/index.js";
import ActionFields, { acaoVazia, acaoParaApi, acaoCompleta } from "./ActionFields.jsx";
import { STATUS, ACTION_STATUS, fmtDate, daysFromToday } from "../labels.js";

const PDCA = [
  { key: "P", label: "Planejar", statuses: ["SEM_ACOES"] },
  { key: "D", label: "Executar ações", statuses: ["EM_EXECUCAO"] },
  { key: "C", label: "Verificar eficácia", statuses: ["AGUARDANDO_EFICACIA"] },
  { key: "A", label: "Padronizar / replanejar", statuses: ["CONCLUIDO_EFICAZ", "INEFICAZ"] },
];

function PdcaSteps({ status }) {
  const idx = PDCA.findIndex((s) => s.statuses.includes(status));
  return (
    <ol className="pdca">
      {PDCA.map((s, i) => (
        <li key={s.key} className={status === "CANCELADO" ? "cancelled" : i < idx || status === "CONCLUIDO_EFICAZ" ? "done" : i === idx ? (status === "INEFICAZ" ? "active nok" : "active") : ""}>
          <b>{s.key}</b>
          <span>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

function ActionRow({ a, canWrite, highlighted, onDone, setError, onFocus }) {
  const [mode, setMode] = useState(null); // "concluir" | "cancelar" | "historico"
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const rowRef = useRef(null);
  const open = ["PENDENTE", "EM_ANDAMENTO"].includes(a.status);

  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlighted]);

  const run = async (fn) => {
    setBusy(true);
    try {
      setError(null);
      onDone(await fn());
      setMode(null);
      setText("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = (m) => {
    setText("");
    setMode((x) => (x === m ? null : m));
  };

  return (
    <>
      <tr ref={rowRef} className={`${a.late ? "late" : ""} ${highlighted ? "highlight" : ""}`}>
        <td><span className={`chip action-${a.status}`} title={a.status_text || ""}>{ACTION_STATUS[a.status]}</span></td>
        <td>
          {onFocus ? <button className="btn-link strong" onClick={() => onFocus(a.id)}>{a.what_text}</button> : <b>{a.what_text}</b>}
          <small className="muted">{[a.tipo, a.setor, a.linha_impl].filter(Boolean).join(" · ")}</small>
          {a.effectiveness !== null && (
            <small className={a.effectiveness ? "ok" : "danger"}>{a.effectiveness ? "✔ Eficaz" : "✖ Não eficaz"}</small>
          )}
        </td>
        <td>{a.responsible_name || "—"}</td>
        <td className="nowrap">
          {fmtDate(a.due_date)}
          {a.late && <small className="danger">atrasada</small>}
        </td>
        <td className="row-actions"><div>
          {canWrite && a.status === "PENDENTE" && (
            <button className="btn sm" disabled={busy} onClick={() => run(() => api.startAction(a.id))}>Iniciar</button>
          )}
          {canWrite && open && <button className="btn sm primary" onClick={() => toggle("concluir")}>Concluir</button>}
          {canWrite && open && <button className="btn-ghost sm danger" onClick={() => toggle("cancelar")}>Cancelar</button>}
          {a.notes && <button className="btn-ghost sm" onClick={() => toggle("historico")} aria-expanded={mode === "historico"}>Histórico</button>}
        </div></td>
      </tr>
      {mode === "historico" && (
        <tr className="evidence-row">
          <td />
          <td colSpan={4}><small className="pre">{a.notes}</small></td>
        </tr>
      )}
      {(mode === "concluir" || mode === "cancelar") && (
        <tr className="evidence-row">
          <td />
          <td colSpan={4}>
            <div className="inline-form">
              <input
                autoFocus
                value={text}
                placeholder={mode === "concluir" ? "Evidência objetiva de execução (OS, foto, documento, registro…)" : "Motivo do cancelamento (obrigatório)"}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setMode(null))}
              />
              {mode === "concluir" ? (
                <button className="btn primary sm" disabled={busy || text.trim().length < 10} onClick={() => run(() => api.completeAction(a.id, text))}>
                  {busy ? "Gravando…" : "Registrar conclusão"}
                </button>
              ) : (
                <button className="btn danger sm" disabled={busy || !text.trim()} onClick={() => run(() => api.cancelAction(a.id, text))}>
                  {busy ? "Gravando…" : "Confirmar cancelamento"}
                </button>
              )}
            </div>
            <small className="muted">
              {mode === "concluir"
                ? "Fica registrado nas observações da ação. Concluir a ação não encerra o plano: a eficácia é verificada depois."
                : "O motivo fica registrado nas observações da ação."}
            </small>
          </td>
        </tr>
      )}
    </>
  );
}

// Ação em destaque (painel aberto a partir da lista de ações).
function ActionDetail({ a, canWrite, onDone, setError }) {
  const [mode, setMode] = useState(null); // "concluir" | "cancelar"
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const open = ["PENDENTE", "EM_ANDAMENTO"].includes(a.status);
  const run = async (fn) => {
    setBusy(true);
    try {
      setError(null);
      onDone(await fn());
      setMode(null);
      setText("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel action-detail">
      <dl className="kv">
        <dt>Responsável</dt><dd>{a.responsible_name || "—"}{a.responsible_email && <small className="muted"> · {a.responsible_email}</small>}</dd>
        <dt>Prazo</dt><dd className={a.late ? "danger" : ""}>{fmtDate(a.due_date)}{a.late && " · atrasada"}</dd>
        {a.tipo && (<><dt>Tipo</dt><dd>{a.tipo}</dd></>)}
        {a.setor && (<><dt>Setor responsável</dt><dd>{a.setor}</dd></>)}
        {a.linha_impl && (<><dt>Linha / local</dt><dd>{a.linha_impl}</dd></>)}
        {a.conclusion && (<><dt>Conclusão</dt><dd>{/^\d{4}-\d{2}-\d{2}/.test(a.conclusion) ? fmtDate(a.conclusion) : a.conclusion}</dd></>)}
        {a.effectiveness !== null && (<><dt>Eficácia</dt><dd className={a.effectiveness ? "ok" : "danger"}>{a.effectiveness ? "Eficaz" : "Não eficaz"}</dd></>)}
      </dl>
      {canWrite && open && (
        <div className="toolbar">
          {a.status === "PENDENTE" && <button className="btn" disabled={busy} onClick={() => run(() => api.startAction(a.id))}>Iniciar</button>}
          <button className="btn primary" onClick={() => setMode((m) => (m === "concluir" ? null : "concluir"))}>Concluir ação</button>
          <button className="btn-ghost danger" onClick={() => setMode((m) => (m === "cancelar" ? null : "cancelar"))}>Cancelar ação</button>
        </div>
      )}
      {mode && (
        <div className="sub-form">
          <label>
            {mode === "concluir" ? "Evidência objetiva de execução" : "Motivo do cancelamento"}
            <textarea autoFocus rows={2} value={text} placeholder={mode === "concluir" ? "OS, foto, documento, registro…" : "Por que a ação não será feita?"}
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setMode(null))} />
          </label>
          <div>
            {mode === "concluir" ? (
              <button className="btn primary sm" disabled={busy || text.trim().length < 10} onClick={() => run(() => api.completeAction(a.id, text))}>{busy ? "Gravando…" : "Registrar conclusão"}</button>
            ) : (
              <button className="btn danger sm" disabled={busy || !text.trim()} onClick={() => run(() => api.cancelAction(a.id, text))}>{busy ? "Gravando…" : "Confirmar cancelamento"}</button>
            )}{" "}
            <button className="btn-ghost sm" onClick={() => setMode(null)}>Voltar</button>
          </div>
          <small className="muted">Fica registrado nas observações da ação, com data e seu nome.</small>
        </div>
      )}
      <h3>Histórico</h3>
      {a.notes ? <p className="pre history-text">{a.notes}</p> : <p className="muted">Sem observações.</p>}
    </section>
  );
}

function EffectivenessPanel({ plan, canWrite, onDone, setError }) {
  const [form, setForm] = useState({ result: "EFICAZ", evidence: "" });
  const [busy, setBusy] = useState(false);
  const total = plan.actions_total;
  const done = plan.actions_done;
  const result = plan.status === "CONCLUIDO_EFICAZ" ? "EFICAZ" : plan.status === "INEFICAZ" ? "INEFICAZ" : null;

  const verify = async () => {
    setBusy(true);
    try {
      setError(null);
      onDone(await api.verifyEffectiveness(plan.code, form));
      setForm({ result: "EFICAZ", evidence: "" });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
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
        <div className={`gate ${result === "EFICAZ" ? "ok" : result === "INEFICAZ" ? "nok" : ""}`}>
          <small>2 · VERIFICAÇÃO DE EFICÁCIA (C)</small>
          <strong>{result || "PENDENTE"}</strong>
          <span>
            {plan.status === "AGUARDANDO_EFICACIA"
              ? "Meça o resultado e registre"
              : plan.status === "INEFICAZ"
              ? "Inclua novas ações e verifique de novo"
              : plan.status === "CONCLUIDO_EFICAZ"
              ? "Resultado comprovado"
              : "Liberada quando a última ação for concluída"}
          </span>
        </div>
      </div>
      {plan.status === "AGUARDANDO_EFICACIA" && canWrite && (
        <div className="verify-form sub-form">
          <div className="segmented" role="radiogroup" aria-label="Resultado">
            {[["EFICAZ", "Eficaz"], ["INEFICAZ", "Ineficaz"]].map(([k, l]) => (
              <button key={k} role="radio" aria-checked={form.result === k} className={form.result === k ? "active" : ""} onClick={() => setForm({ ...form, result: k })}>{l}</button>
            ))}
          </div>
          <label>
            Evidência do resultado
            <textarea rows={2} value={form.evidence} placeholder="Indicador, período observado, valor medido × meta…" onChange={(e) => setForm({ ...form, evidence: e.target.value })} />
          </label>
          <button className="btn primary sm" disabled={busy || form.evidence.trim().length < 10} onClick={verify}>{busy ? "Gravando…" : "Registrar verificação"}</button>
          <small className="muted">Gravado na coluna de eficácia de cada ação concluída deste plano (como o 8D faz no D6).</small>
        </div>
      )}
    </section>
  );
}

/**
 * Painel lateral do plano (= ações com o mesmo código de rastreio).
 * - Esc fecha; ← / → (ou os botões) navegam pela lista atual.
 * - focusActionId: rola e destaca a ação clicada na visão "Ações".
 */
export default function PlanDrawer({ planId, focusActionId, schema, me, onClose, onChanged, onPrev, onNext, position, onOpenAction }) {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState(null);
  const [newAction, setNewAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const canWrite = !!me;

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
    const onKey = (e) => {
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
      if (typing) return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && onPrev) onPrev();
      if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  const updated = (p) => {
    if (p) setPlan(p);
    onChanged();
  };
  const saveAction = async () => {
    setBusy(true);
    try {
      setError(null);
      updated(await api.addAction(plan.code, acaoParaApi(newAction)));
      setNewAction(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const nav = (
    <div className="drawer-nav">
      {position && <small className="muted">{position}</small>}
      <button className="btn-icon" onClick={onPrev} disabled={!onPrev} aria-label="Anterior" title="Anterior (←)">‹</button>
      <button className="btn-icon" onClick={onNext} disabled={!onNext} aria-label="Próximo" title="Próximo (→)">›</button>
      <button className="btn-icon" onClick={onClose} aria-label="Fechar" title="Fechar (Esc)">✕</button>
    </div>
  );

  if (!plan)
    return (
      <aside className="drawer" ref={ref} tabIndex={-1}>
        <header className="drawer-header"><p className={error ? "error" : "muted"}>{error || "Carregando…"}</p>{nav}</header>
      </aside>
    );

  const canAddAction = canWrite && !["CONCLUIDO_EFICAZ"].includes(plan.status);
  const foco = focusActionId ? plan.actions.find((a) => a.id === focusActionId) : null;
  const outras = foco ? plan.actions.filter((a) => a.id !== foco.id) : plan.actions;

  return (
    <aside className="drawer" aria-label={foco ? `Ação ${foco.id}` : `Plano ${plan.code}`} ref={ref} tabIndex={-1}>
      <header className="drawer-header">
        {foco ? (
          <div>
            <small>Ação #{foco.id} · plano {plan.code}</small>
            <h2>{foco.what_text}</h2>
            <div className="chips">
              <span className={`chip action-${foco.status}`} title={foco.status_text || ""}>{ACTION_STATUS[foco.status]}</span>
              {foco.late && <span className="chip esc">Atrasada</span>}
              {foco.tipo && <span className="chip">{foco.tipo}</span>}
            </div>
          </div>
        ) : (
          <div>
            <small>{[plan.code, plan.planta, plan.setor_origem].filter(Boolean).join(" · ")}</small>
            <h2>{plan.title}</h2>
            <div className="chips">
              <span className={`chip status-${plan.status}`}>{STATUS[plan.status].label}</span>
              {plan.origem && <span className="chip">{plan.origem}</span>}
              {plan.actions_late > 0 && <span className="chip esc">{plan.actions_late} ação(ões) atrasada(s)</span>}
            </div>
          </div>
        )}
        {nav}
      </header>

      {!foco && <PdcaSteps status={plan.status} />}
      {!canWrite && <p className="callout">Escolha quem é você no topo da página para registrar andamento.</p>}
      {plan.status === "INEFICAZ" && canWrite && (
        <p className="callout warn">A eficácia do plano não foi comprovada. Inclua novas ações.</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      <div className="drawer-body">
        {foco && <ActionDetail key={foco.id} a={foco} canWrite={canWrite} onDone={updated} setError={setError} />}
        <section className="panel">
          {foco && (
            <h3>
              Plano {plan.code} <span className={`chip status-${plan.status}`}>{STATUS[plan.status].label}</span>
            </h3>
          )}
          <dl className="kv">
            <dt>Problema / objetivo</dt><dd className="pre">{plan.description}</dd>
            {plan.linha && (<><dt>Linha / local</dt><dd>{plan.linha}</dd></>)}
            {plan.pn && (<><dt>Item / PN</dt><dd>{plan.pn}</dd></>)}
            {plan.solicitante && (<><dt>Solicitante</dt><dd>{plan.solicitante}</dd></>)}
            <dt>Prazo</dt><dd>{fmtDate(plan.due_date)} <small className="muted">(maior prazo das ações em aberto)</small></dd>
          </dl>
        </section>

        <section className="panel">
          <h3>{foco ? `Outras ações do plano (${outras.length})` : "Ações"}</h3>
          <div className="table-scroll">
            <table className="table compact">
              <thead>
                <tr><th>Status</th><th>Ação</th><th>Responsável</th><th>Prazo</th><th /></tr>
              </thead>
              <tbody>
                {outras.length === 0 && (<tr><td colSpan={5} className="muted">Nenhuma outra ação.</td></tr>)}
                {outras.map((a) => (
                  <ActionRow key={a.id} a={a} canWrite={canWrite} highlighted={a.id === focusActionId} onDone={updated} setError={setError} onFocus={onOpenAction} />
                ))}
              </tbody>
            </table>
          </div>
          {canAddAction &&
            (newAction ? (
              <div className="sub-form">
                <ActionFields schema={schema} value={newAction} onChange={setNewAction} />
                <small className="muted">Planta, setor de origem, problema e demais campos do plano são copiados das ações que já existem.</small>
                <div>
                  <button className="btn primary sm" disabled={busy || !acaoCompleta(schema, newAction)} onClick={saveAction}>{busy ? "Gravando…" : "Salvar ação"}</button>{" "}
                  <button className="btn-ghost sm" onClick={() => setNewAction(null)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <button className="btn sm" onClick={() => setNewAction(acaoVazia(daysFromToday(14)))}>+ Nova ação neste plano</button>
            ))}
        </section>

        {(!foco || ["AGUARDANDO_EFICACIA", "INEFICAZ", "CONCLUIDO_EFICAZ"].includes(plan.status)) && (
          <EffectivenessPanel plan={plan} canWrite={canWrite} onDone={updated} setError={setError} />
        )}
      </div>
    </aside>
  );
}
