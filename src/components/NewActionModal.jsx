import { useEffect, useState } from "react";
import { api } from "../api/index.js";
import ActionFields, { acaoVazia, acaoParaApi, acaoCompleta } from "./ActionFields.jsx";
import { STATUS, daysFromToday } from "../labels.js";

// Nova ação: escolhe o plano (código de rastreio) e preenche a ação.
// Sem plano adequado, abre o cadastro de plano novo.
export default function NewActionModal({ schema, onClose, onCreated, onNewPlan }) {
  const [q, setQ] = useState("");
  const [plans, setPlans] = useState([]);
  const [plan, setPlan] = useState(null);
  const [acao, setAcao] = useState(acaoVazia(daysFromToday(14)));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  useEffect(() => {
    if (plan) return;
    let cancel = false;
    const t = setTimeout(() => {
      api.plans({ q, status: "EM_EXECUCAO,AGUARDANDO_EFICACIA,INEFICAZ,SEM_ACOES" })
        .then((r) => !cancel && setPlans(r.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 12)))
        .catch((e) => !cancel && setError(e.message));
    }, 200);
    return () => {
      cancel = true;
      clearTimeout(t);
    };
  }, [q, plan]);

  const salvar = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await api.addAction(plan.code, acaoParaApi(acao));
      const nova = p.actions.reduce((m, a) => (a.id > m.id ? a : m), p.actions[0]);
      onCreated(p, nova);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="na-title">
        <header className="modal-header">
          <h2 id="na-title">Nova ação</h2>
          <button className="btn-icon" onClick={onClose} aria-label="Fechar">✕</button>
        </header>
        <div className="modal-body">
          {!plan ? (
            <>
              <label>
                Em qual plano (código de rastreio)?
                <input autoFocus className="search" value={q} placeholder="Código, problema, PN ou linha (ex.: RASP53)" onChange={(e) => setQ(e.target.value)} />
              </label>
              <ul className="pick-list">
                {plans.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => setPlan(p)}>
                      <b>{p.code}</b> <span className={`chip status-${p.status}`}>{STATUS[p.status].label}</span>
                      <span>{p.title}</span>
                      <small className="muted">{[p.origem, p.setor_origem, p.linha].filter(Boolean).join(" · ")} · {p.actions_total} ação(ões)</small>
                    </button>
                  </li>
                ))}
                {plans.length === 0 && <li className="muted">Nenhum plano em aberto encontrado.</li>}
              </ul>
              <p className="muted">
                Não é de nenhum plano existente? <button className="btn-link" onClick={onNewPlan}>Abrir um plano novo</button>
              </p>
            </>
          ) : (
            <>
              <p className="callout">
                Plano <b>{plan.code}</b>: {plan.title} <button className="btn-link" onClick={() => setPlan(null)}>trocar</button>
                <br />
                <small>Planta, setor de origem, problema e demais campos do plano são copiados das ações que já existem.</small>
              </p>
              <ActionFields schema={schema} value={acao} onChange={setAcao} />
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer className="modal-footer">
          <small className="warn">{plan && !acaoCompleta(schema, acao) ? "Preencha descrição, responsável e prazo" : ""}</small>
          <div>
            <button className="btn" onClick={onClose} disabled={busy}>Cancelar</button>{" "}
            <button className="btn primary" disabled={!plan || !acaoCompleta(schema, acao) || busy} onClick={salvar}>{busy ? "Gravando na lista…" : "Criar ação"}</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
