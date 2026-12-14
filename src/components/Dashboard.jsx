import { STATUS, STATUS_ORDER, AREA_TYPE } from "../labels.js";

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

export default function Dashboard({ data, activeStatus, onFilterStatus, onShowLateActions }) {
  if (!data) return null;
  const t = data.totals;
  const max = Math.max(1, ...data.byStatus.map((s) => s.qtd));
  const eff = data.effectiveness;
  return (
    <section className="dashboard">
      <div className="kpis">
        <Kpi label="Planos abertos" value={t.abertos} hint={`${t.total} no total`} />
        <Kpi label="Atrasados" value={t.atrasados} tone={t.atrasados ? "bad" : "good"} hint={`${t.vencendo} vencem em 7 dias`} />
        <Kpi
          label="Aguardando eficácia"
          value={t.aguardando_eficacia}
          tone="info"
          hint={`${eff.verificacoes_vencidas} prontas para julgar`}
          onClick={() => onFilterStatus("AGUARDANDO_EFICACIA")}
        />
        <Kpi
          label="Taxa de eficácia"
          value={eff.taxa_eficacia == null ? "—" : `${eff.taxa_eficacia}%`}
          hint={`${eff.eficazes} eficazes · ${eff.ineficazes} ineficazes`}
          tone={eff.taxa_eficacia != null && eff.taxa_eficacia < 80 ? "warn" : "good"}
        />
        <Kpi
          label="Ações no prazo"
          value={data.actions.pct_no_prazo == null ? "—" : `${data.actions.pct_no_prazo}%`}
          hint={`${data.actions.atrasadas} ações atrasadas`}
          tone={data.actions.atrasadas ? "warn" : ""}
          onClick={data.actions.atrasadas ? onShowLateActions : undefined}
        />
        <Kpi label="Lead time médio" value={data.leadTimeDias == null ? "—" : `${data.leadTimeDias} d`} hint="abertura → eficácia comprovada" />
        <Kpi label="Escalados N3" value={t.escalados_n3} tone={t.escalados_n3 ? "bad" : ""} hint={`${t.prioridade_a} abertos com prioridade A`} />
      </div>
      <div className="dash-row">
        <div className="panel">
          <h3>Funil PDCA <small className="muted">· clique para filtrar</small></h3>
          {STATUS_ORDER.map((st) => {
            const qtd = data.byStatus.find((x) => x.status === st)?.qtd || 0;
            return (
              <button key={st} className={`bar-row ${activeStatus === st ? "active" : ""}`} onClick={() => onFilterStatus(activeStatus === st ? "" : st)} title={STATUS[st].hint}>
                <span className="bar-label">
                  <b>{STATUS[st].phase}</b> {STATUS[st].label}
                </span>
                <span className="bar">
                  <span className={`bar-fill status-${st}`} style={{ width: `${(qtd / max) * 100}%` }} />
                </span>
                <span className="bar-value">{qtd}</span>
              </button>
            );
          })}
        </div>
        <div className="panel">
          <h3>Por tipo de área</h3>
          <table className="table compact">
            <thead>
              <tr><th>Área</th><th>Planos</th><th>Atrasados</th><th>Eficazes</th></tr>
            </thead>
            <tbody>
              {data.byAreaType.map((r) => (
                <tr key={r.area_type}>
                  <td>{AREA_TYPE[r.area_type]}</td>
                  <td>{r.total}</td>
                  <td className={Number(r.atrasados) ? "danger" : ""}>{r.atrasados}</td>
                  <td>{r.eficazes}</td>
                </tr>
              ))}
              {data.byAreaType.length === 0 && (
                <tr><td colSpan={4} className="muted">Sem planos.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
