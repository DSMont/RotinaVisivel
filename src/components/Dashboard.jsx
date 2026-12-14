import { STATUS, STATUS_ORDER } from "../labels.js";

function Kpi({ label, value, hint, tone, onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={`kpi ${tone || ""} ${onClick ? "clickable" : ""}`} onClick={onClick}>
      <span>{label}</span>
      <strong>{value ?? "—"}</strong>
      {hint && <small>{hint}</small>}
    </Tag>
  );
}

export default function Dashboard({ data, activeStatus, onFilterStatus, onShowLateActions, onFilterSetor }) {
  if (!data) return null;
  const t = data.totals;
  const max = Math.max(1, ...data.byStatus.map((s) => s.qtd));
  const eff = data.effectiveness;
  return (
    <section className="dashboard">
      <div className="kpis">
        <Kpi label="Planos abertos" value={t.abertos} hint={`${t.total} no total`} />
        <Kpi label="Planos com atraso" value={t.atrasados} tone={t.atrasados ? "bad" : "good"} hint={`${t.vencendo} vencem em 7 dias`} />
        <Kpi label="Aguardando eficácia" value={t.aguardando_eficacia} tone="info" hint="ações concluídas, falta verificar" onClick={() => onFilterStatus("AGUARDANDO_EFICACIA")} />
        <Kpi
          label="Taxa de eficácia"
          value={eff.taxa_eficacia == null ? "—" : `${eff.taxa_eficacia}%`}
          hint={`${eff.eficazes} eficazes · ${eff.ineficazes} ineficazes`}
          tone={eff.taxa_eficacia != null && eff.taxa_eficacia < 80 ? "warn" : "good"}
        />
        <Kpi
          label="Ações no prazo"
          value={data.actions.pct_no_prazo == null ? "—" : `${data.actions.pct_no_prazo}%`}
          hint={`${data.actions.atrasadas} atrasadas de ${data.actions.abertas} em aberto`}
          tone={data.actions.atrasadas ? "warn" : ""}
          onClick={data.actions.atrasadas ? onShowLateActions : undefined}
        />
        <Kpi label="Vencem em 7 dias" value={data.actions.vencendo} hint="ações em aberto" />
      </div>
      <div className="dash-row">
        <div className="panel">
          <h3>Planos por status <small className="muted">· clique para filtrar</small></h3>
          {STATUS_ORDER.map((st) => {
            const qtd = data.byStatus.find((x) => x.status === st)?.qtd || 0;
            if (st === "SEM_ACOES" && !qtd) return null;
            return (
              <button key={st} className={`bar-row ${activeStatus === st ? "active" : ""}`} onClick={() => onFilterStatus(activeStatus === st ? "" : st)} title={STATUS[st].hint}>
                <span className="bar-label"><b>{STATUS[st].phase}</b> {STATUS[st].label}</span>
                <span className="bar"><span className={`bar-fill status-${st}`} style={{ width: `${(qtd / max) * 100}%` }} /></span>
                <span className="bar-value">{qtd}</span>
              </button>
            );
          })}
        </div>
        <div className="panel">
          <h3>Ações em aberto por setor <small className="muted">· clique para filtrar</small></h3>
          <table className="table compact">
            <thead>
              <tr><th>Setor</th><th>Em aberto</th><th>Atrasadas</th></tr>
            </thead>
            <tbody>
              {data.bySetor.map((r) => (
                <tr key={r.setor} className="clickable" onClick={() => r.setor !== "(sem setor)" && onFilterSetor(r.setor)}>
                  <td>{r.setor}</td>
                  <td>{r.abertas}</td>
                  <td className={r.atrasadas ? "danger" : ""}>{r.atrasadas}</td>
                </tr>
              ))}
              {data.bySetor.length === 0 && (<tr><td colSpan={3} className="muted">Nenhuma ação em aberto.</td></tr>)}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
