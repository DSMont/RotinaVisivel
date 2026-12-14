import { useEffect, useMemo, useState } from "react";
import { api } from "../api/index.js";
import PeoplePicker from "./PeoplePicker.jsx";
import { PLAN_TYPE, ORIGIN, ISHIKAWA, daysFromToday, todayStr } from "../labels.js";

const emptyAction = (due) => ({ what: "", why: "", where: "", responsibleId: "", dueDate: due, how: "", howMuch: "" });

// Assistente de criação de plano: Identificação → (Análise de causa) → Ações 5W2H → Eficácia.
export default function NewPlanModal({ me, users, kpis, onClose, onCreated }) {
  const areas = me.areas.filter((a) => a.roles.some((r) => ["ADMIN", "GESTOR", "RESPONSAVEL", "COLABORADOR"].includes(r)));
  const [step, setStep] = useState(0);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [plan, setPlan] = useState({
    areaId: areas.find((a) => a.area_type !== "UNIDADE")?.id ?? areas[0]?.id ?? "",
    title: "",
    planType: "PROBLEMA",
    origin: "ANOMALIA",
    externalRef: "",
    kpiId: "",
    description: "",
    gut: { gravity: 3, urgency: 3, trend: 3 },
    ownerId: me.id,
    sponsorId: "",
    dueDate: daysFromToday(30),
  });
  const [whys, setWhys] = useState(["", "", "", "", ""]);
  const [fish, setFish] = useState([]);
  const [fishDraft, setFishDraft] = useState({ category: "METODO", description: "", isProbable: false });
  const [rootCause, setRootCause] = useState("");
  const [actions, setActions] = useState([emptyAction(daysFromToday(20))]);
  const [eff, setEff] = useState({ criterion: "", kpiId: "", indicator: "", baselineValue: "", targetValue: "", higherIsBetter: false, windowDays: 30, verifierId: "" });

  const isProblem = plan.planType === "PROBLEMA";
  const steps = useMemo(() => ["Identificação", ...(isProblem ? ["Análise de causa"] : []), "Ações 5W2H", "Eficácia"], [isProblem]);
  const current = steps[step];
  const gut = plan.gut.gravity * plan.gut.urgency * plan.gut.trend;
  const prio = gut >= 64 ? "A" : gut >= 27 ? "B" : "C";
  const areaKpis = kpis.filter((k) => Number(k.area_id) === Number(plan.areaId));
  const upd = (p) => setPlan((x) => ({ ...x, ...p }));
  const updAction = (i, p) => setActions((list) => list.map((a, j) => (j === i ? { ...a, ...p } : a)));

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pickEffKpi = (id) => {
    const k = kpis.find((x) => String(x.id) === String(id));
    setEff((e) => ({ ...e, kpiId: id, ...(k ? { indicator: `${k.name} (${k.unit})`, targetValue: k.target_value, higherIsBetter: !!k.higher_is_better } : {}) }));
  };

  function validate() {
    if (current === "Identificação") {
      if (!plan.title.trim() || !plan.description.trim()) return "Informe título e descrição do fenômeno";
      if (plan.origin === "SISTEMA_8D" && !plan.externalRef.trim()) return "Informe o número do 8D de origem";
      if (plan.dueDate < todayStr()) return "O prazo do plano não pode estar no passado";
    }
    if (current === "Análise de causa") {
      const n = whys.filter((w) => w.trim()).length;
      if (!rootCause.trim()) return "Descreva a causa raiz identificada";
      if (n < 3 && fish.length === 0) return "Preencha ao menos 3 porquês ou uma causa no Ishikawa";
    }
    if (current === "Ações 5W2H") {
      if (actions.find((a) => !a.what.trim() || !a.responsibleId || !a.dueDate)) return "Toda ação precisa de O quê, Quem e Quando";
      if (actions.some((a) => a.dueDate > plan.dueDate)) return "O prazo de cada ação deve ser anterior ao prazo do plano";
    }
    if (current === "Eficácia") {
      if (!eff.criterion.trim() || !eff.indicator.trim()) return "Defina o critério e o indicador de eficácia";
      if (eff.baselineValue === "" || eff.targetValue === "") return "Informe a linha de base e a meta";
      if (!eff.verifierId) return "Escolha o verificador da eficácia";
      if (String(eff.verifierId) === String(plan.ownerId)) return "O verificador não pode ser o responsável pelo plano";
    }
    return null;
  }

  function next() {
    const err = validate();
    setError(err);
    if (!err) setStep((s) => Math.min(s + 1, steps.length - 1));
  }

  async function submit() {
    const err = validate();
    if (err) return setError(err);
    setSaving(true);
    setError(null);
    try {
      const body = {
        ...plan,
        areaId: Number(plan.areaId),
        ownerId: Number(plan.ownerId),
        sponsorId: plan.sponsorId ? Number(plan.sponsorId) : null,
        kpiId: plan.kpiId ? Number(plan.kpiId) : null,
        externalRef: plan.externalRef || null,
        rootCause: isProblem ? { statement: rootCause, fiveWhys: whys.filter((w) => w.trim()), ishikawa: fish } : undefined,
        actions: actions.map((a) => ({ ...a, responsibleId: Number(a.responsibleId), howMuch: a.howMuch === "" ? null : Number(a.howMuch) })),
        effectiveness: { ...eff, verifierId: Number(eff.verifierId), kpiId: eff.kpiId ? Number(eff.kpiId) : null, windowDays: Number(eff.windowDays) },
      };
      onCreated(await api.createPlan(body));
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Novo plano de ação">
      <div className="modal">
        <header className="modal-header">
          <h2>Novo plano de ação</h2>
          <button className="btn-icon" onClick={onClose} aria-label="Fechar">✕</button>
        </header>
        <ol className="stepper">
          {steps.map((s, i) => (
            <li key={s} className={i === step ? "active" : i < step ? "done" : ""}>
              <span>{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <div className="modal-body">
          {current === "Identificação" && (
            <div className="grid-2">
              <label className="span-2">
                Título
                <input value={plan.title} maxLength={200} onChange={(e) => upd({ title: e.target.value })} placeholder="Ex.: Refugo elevado na prensa P-12" />
              </label>
              <label>
                Área
                <select value={plan.areaId} onChange={(e) => upd({ areaId: e.target.value, kpiId: "" })}>
                  {areas.map((a) => (<option key={a.id} value={a.id}>{a.name}</option>))}
                </select>
              </label>
              <label>
                Tipo de plano
                <select value={plan.planType} onChange={(e) => { upd({ planType: e.target.value }); setStep(0); }}>
                  {Object.entries(PLAN_TYPE).map(([k, v]) => (<option key={k} value={k}>{v}</option>))}
                </select>
              </label>
              <label>
                Origem
                <select value={plan.origin} onChange={(e) => upd({ origin: e.target.value })}>
                  {Object.entries(ORIGIN).map(([k, v]) => (<option key={k} value={k}>{v}</option>))}
                </select>
              </label>
              <label>
                Referência externa {plan.origin === "SISTEMA_8D" && <b>(nº do 8D)</b>}
                <input value={plan.externalRef} maxLength={60} onChange={(e) => upd({ externalRef: e.target.value })} placeholder="Ex.: 8D-2026-0042" />
              </label>
              <label>
                Indicador impactado (KPI)
                <select value={plan.kpiId} onChange={(e) => upd({ kpiId: e.target.value })}>
                  <option value="">— nenhum —</option>
                  {areaKpis.map((k) => (<option key={k.id} value={k.id}>{k.name} ({k.unit})</option>))}
                </select>
              </label>
              <label>
                Prazo do plano
                <input type="date" min={todayStr()} value={plan.dueDate} onChange={(e) => upd({ dueDate: e.target.value })} />
              </label>
              <PeoplePicker label="Responsável" users={users} value={plan.ownerId} onChange={(v) => upd({ ownerId: v })} />
              <PeoplePicker label="Patrocinador (gestor)" users={users} value={plan.sponsorId} optional role="GESTOR" areaId={plan.areaId} onChange={(v) => upd({ sponsorId: v })} />
              <label className="span-2">
                Descrição do fenômeno (o quê, onde, quando, quanto)
                <textarea rows={3} value={plan.description} onChange={(e) => upd({ description: e.target.value })} />
              </label>
              <fieldset className="span-2 gut">
                <legend>
                  Priorização GUT: <b>{gut}</b> <span className={`badge prio-${prio}`}>Prioridade {prio}</span>
                </legend>
                {[["gravity", "Gravidade"], ["urgency", "Urgência"], ["trend", "Tendência"]].map(([k, l]) => (
                  <label key={k}>
                    {l}: {plan.gut[k]}
                    <input type="range" min={1} max={5} value={plan.gut[k]} onChange={(e) => upd({ gut: { ...plan.gut, [k]: Number(e.target.value) } })} />
                  </label>
                ))}
              </fieldset>
            </div>
          )}

          {current === "Análise de causa" && (
            <div className="rca">
              <section>
                <h3>5 Porquês</h3>
                {whys.map((w, i) => (
                  <label key={i} className="why">
                    <span>Por quê {i + 1}?</span>
                    <input value={w} maxLength={500} onChange={(e) => setWhys((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
                  </label>
                ))}
                {whys.length < 7 && (
                  <button type="button" className="btn-link" onClick={() => setWhys((l) => [...l, ""])}>+ mais um porquê</button>
                )}
              </section>
              <section>
                <h3>Ishikawa (6M)</h3>
                <div className="fish-grid">
                  {Object.entries(ISHIKAWA).map(([k, v]) => (
                    <div key={k} className="fish-cat">
                      <b>{v}</b>
                      <ul>
                        {fish.map((f, i) =>
                          f.category === k ? (
                            <li key={i} className={f.isProbable ? "probable" : ""}>
                              {f.description}
                              <button type="button" className="btn-icon" aria-label="remover" onClick={() => setFish((l) => l.filter((_, j) => j !== i))}>✕</button>
                            </li>
                          ) : null
                        )}
                      </ul>
                    </div>
                  ))}
                </div>
                <div className="inline-form">
                  <select value={fishDraft.category} onChange={(e) => setFishDraft({ ...fishDraft, category: e.target.value })}>
                    {Object.entries(ISHIKAWA).map(([k, v]) => (<option key={k} value={k}>{v}</option>))}
                  </select>
                  <input value={fishDraft.description} placeholder="Causa potencial" onChange={(e) => setFishDraft({ ...fishDraft, description: e.target.value })} />
                  <label className="check">
                    <input type="checkbox" checked={fishDraft.isProbable} onChange={(e) => setFishDraft({ ...fishDraft, isProbable: e.target.checked })} /> provável
                  </label>
                  <button
                    type="button"
                    className="btn"
                    disabled={!fishDraft.description.trim()}
                    onClick={() => { setFish((l) => [...l, fishDraft]); setFishDraft({ ...fishDraft, description: "", isProbable: false }); }}
                  >
                    Adicionar
                  </button>
                </div>
              </section>
              <label className="span-2">
                Causa raiz identificada
                <textarea rows={2} value={rootCause} onChange={(e) => setRootCause(e.target.value)} placeholder="Síntese da causa que, eliminada, impede a recorrência" />
              </label>
            </div>
          )}

          {current === "Ações 5W2H" && (
            <div className="actions-editor">
              {actions.map((a, i) => (
                <fieldset key={i} className="action-card">
                  <legend>Ação {i + 1}</legend>
                  <div className="grid-3">
                    <label className="span-3">O quê *<input value={a.what} onChange={(e) => updAction(i, { what: e.target.value })} /></label>
                    <label>Por quê<input value={a.why} onChange={(e) => updAction(i, { why: e.target.value })} /></label>
                    <label>Onde<input value={a.where} onChange={(e) => updAction(i, { where: e.target.value })} /></label>
                    <PeoplePicker label="Quem *" users={users} value={a.responsibleId} onChange={(v) => updAction(i, { responsibleId: v })} />
                    <label>Quando *<input type="date" min={todayStr()} max={plan.dueDate} value={a.dueDate} onChange={(e) => updAction(i, { dueDate: e.target.value })} /></label>
                    <label>Como<input value={a.how} onChange={(e) => updAction(i, { how: e.target.value })} /></label>
                    <label>Quanto (R$)<input type="number" min={0} step="0.01" value={a.howMuch} onChange={(e) => updAction(i, { howMuch: e.target.value })} /></label>
                  </div>
                  {actions.length > 1 && (
                    <button type="button" className="btn-link danger" onClick={() => setActions((l) => l.filter((_, j) => j !== i))}>Remover ação</button>
                  )}
                </fieldset>
              ))}
              <button type="button" className="btn" onClick={() => setActions((l) => [...l, emptyAction(plan.dueDate < daysFromToday(20) ? plan.dueDate : daysFromToday(20))])}>
                + Adicionar ação
              </button>
            </div>
          )}

          {current === "Eficácia" && (
            <div className="grid-2">
              <p className="span-2 callout">
                <b>Conclusão das ações ≠ eficácia do plano.</b> Concluídas as ações, o plano fica em <i>Aguardando eficácia</i> durante a janela de
                observação. Depois disso, o verificador (que não pode ser o responsável) mede o indicador e julga o resultado. Se for ineficaz, o plano
                volta para a análise num novo ciclo PDCA.
              </p>
              <label className="span-2">
                Critério de eficácia
                <input value={eff.criterion} maxLength={500} onChange={(e) => setEff({ ...eff, criterion: e.target.value })} placeholder="Ex.: Refugo ≤ 1,5% por 4 semanas consecutivas" />
              </label>
              <label>
                KPI (opcional)
                <select value={eff.kpiId} onChange={(e) => pickEffKpi(e.target.value)}>
                  <option value="">— indicador livre —</option>
                  {kpis.map((k) => (<option key={k.id} value={k.id}>{k.area_name}: {k.name}</option>))}
                </select>
              </label>
              <label>Indicador<input value={eff.indicator} maxLength={160} onChange={(e) => setEff({ ...eff, indicator: e.target.value })} /></label>
              <label>Linha de base (situação atual)<input type="number" step="any" value={eff.baselineValue} onChange={(e) => setEff({ ...eff, baselineValue: e.target.value })} /></label>
              <label>Meta<input type="number" step="any" value={eff.targetValue} onChange={(e) => setEff({ ...eff, targetValue: e.target.value })} /></label>
              <label className="check">
                <input type="checkbox" checked={eff.higherIsBetter} onChange={(e) => setEff({ ...eff, higherIsBetter: e.target.checked })} /> Quanto maior, melhor
              </label>
              <label>Janela de observação (dias)<input type="number" min={0} max={365} value={eff.windowDays} onChange={(e) => setEff({ ...eff, windowDays: e.target.value })} /></label>
              <div className="span-2">
                <PeoplePicker label="Verificador da eficácia (não pode ser o responsável)" users={users} value={eff.verifierId} exclude={[plan.ownerId]} onChange={(v) => setEff({ ...eff, verifierId: v })} />
              </div>
            </div>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer className="modal-footer">
          <button className="btn-ghost" onClick={step === 0 ? onClose : () => { setError(null); setStep((s) => s - 1); }}>
            {step === 0 ? "Cancelar" : "Voltar"}
          </button>
          {step < steps.length - 1 ? (
            <button className="btn primary" onClick={next}>Avançar</button>
          ) : (
            <button className="btn primary" disabled={saving} onClick={submit}>{saving ? "Salvando…" : "Criar plano"}</button>
          )}
        </footer>
      </div>
    </div>
  );
}
