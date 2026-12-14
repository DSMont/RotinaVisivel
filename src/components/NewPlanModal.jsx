import { useEffect, useState } from "react";
import { api } from "../api/index.js";
import Field from "./Field.jsx";
import ActionFields, { acaoVazia, acaoParaApi, acaoCompleta } from "./ActionFields.jsx";
import { daysFromToday } from "../labels.js";

const STEPS = ["Plano", "Ações"];
const vazio = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);

// Novo plano = novas linhas na lista "Plano de Ações - ITM", todas com o mesmo código de rastreio.
export default function NewPlanModal({ schema, me, onClose, onCreated }) {
  const [step, setStep] = useState(0);
  const [campos, setCampos] = useState(() => {
    const ini = {};
    const sol = schema.plano.find((f) => f.papel === "solicitante");
    if (sol && me) ini.solicitante = sol.tipo === "pessoa" ? me : me.nome;
    return ini;
  });
  const [extras, setExtras] = useState({});
  const [acoes, setAcoes] = useState([acaoVazia(daysFromToday(14))]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const obrigatorioPlano = (f) => f.obrigatorio || f.papel === "problema";
  const faltamPlano = [
    ...schema.plano.filter((f) => obrigatorioPlano(f) && vazio(campos[f.papel])).map((f) => f.titulo),
    ...schema.extras.filter((f) => vazio(extras[f.interno])).map((f) => f.titulo),
  ];
  const acoesOk = acoes.length > 0 && acoes.every((a) => acaoCompleta(schema, a));

  const salvar = async () => {
    setBusy(true);
    setError(null);
    try {
      const c = { ...campos };
      for (const f of schema.plano) if (f.tipo === "pessoa" && c[f.papel]) c[f.papel] = c[f.papel].id;
      const plan = await api.createPlan({ campos: c, extras, acoes: acoes.map(acaoParaApi) });
      onCreated(plan);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="np-title">
        <header className="modal-header">
          <h2 id="np-title">Novo plano de ação <small className="muted">· código {schema.proximoCodigo}</small></h2>
          <button className="btn-icon" onClick={onClose} aria-label="Fechar">✕</button>
        </header>
        <ol className="stepper">
          {STEPS.map((s, i) => (
            <li key={s} className={i === step ? "active" : i < step ? "done" : ""}><span>{i + 1}</span>{s}</li>
          ))}
        </ol>
        <div className="modal-body">
          {step === 0 && (
            <>
              <p className="muted">Estes campos vão para cada ação do plano na lista "Plano de Ações - ITM" (é assim que o 8D também grava).</p>
              <div className="grid-2">
                {schema.plano.map((f) => (
                  <Field
                    key={f.papel}
                    f={f}
                    className={["problema"].includes(f.papel) ? "span-2" : ""}
                    required={obrigatorioPlano(f)}
                    value={campos[f.papel]}
                    onChange={(v) => setCampos({ ...campos, [f.papel]: v })}
                  />
                ))}
                {schema.extras.map((f) => (
                  <Field key={f.interno} f={f} value={extras[f.interno]} onChange={(v) => setExtras({ ...extras, [f.interno]: v })} />
                ))}
              </div>
            </>
          )}
          {step === 1 && (
            <>
              {acoes.map((a, i) => (
                <div key={i} className="sub-form action-card">
                  <div className="action-card-head">
                    <b>Ação {i + 1}</b>
                    {acoes.length > 1 && <button className="btn-ghost sm danger" onClick={() => setAcoes(acoes.filter((_, j) => j !== i))}>Remover</button>}
                  </div>
                  <ActionFields schema={schema} value={a} onChange={(v) => setAcoes(acoes.map((x, j) => (j === i ? v : x)))} />
                </div>
              ))}
              <button className="btn sm" onClick={() => setAcoes([...acoes, acaoVazia(acoes[acoes.length - 1]?.prazo || daysFromToday(14))])}>+ Outra ação</button>
              <p className="muted">A eficácia é verificada depois que todas as ações forem concluídas.</p>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer className="modal-footer">
          <small className="warn">{step === 0 && faltamPlano.length ? `Falta: ${faltamPlano.join(", ")}` : step === 1 && !acoesOk ? "Preencha descrição, responsável e prazo de cada ação" : ""}</small>
          <div>
            {step > 0 && <button className="btn" onClick={() => setStep(step - 1)} disabled={busy}>Voltar</button>}{" "}
            {step === 0 ? (
              <button className="btn primary" disabled={faltamPlano.length > 0} onClick={() => setStep(1)}>Próximo</button>
            ) : (
              <button className="btn primary" disabled={!acoesOk || busy} onClick={salvar}>{busy ? "Gravando na lista…" : `Criar plano com ${acoes.length} ação(ões)`}</button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
