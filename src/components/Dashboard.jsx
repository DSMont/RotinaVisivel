import { ACTION_STATUS } from "../labels.js";

function Kpi({ label, value, hint, tone, onClick, active, small }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={`kpi ${tone || ""} ${onClick ? "clickable" : ""} ${active ? "active" : ""} ${small ? "small" : ""}`} onClick={onClick} aria-pressed={onClick ? !!active : undefined}>
      <span>{label}</span>
      <strong>{value ?? "—"}</strong>
      {hint && <small>{hint}</small>}
    </Tag>
  );
}

// Indicadores centrados nas ações. Os planos aparecem só num indicador secundário.
// part: "kpis" (faixa de indicadores) ou "paineis" (status e setores, na coluna lateral).
export default function Dashboard({ data, filters, me, onFilter, onShowPlans, part = "tudo" }) {
  if (!data) return null;
  const a = data.actions;
  const t = data.totals;
  const max = Math.max(1, ...a.byStatus.map((s) => s.qtd));
  const only = (p) => onFilter({ late: false, vencendo: false, mine: false, actionStatus: "PENDENTE,EM_ANDAMENTO", ...p });
  const kpis = (
      <div className="kpis">
        <Kpi label="Ações em aberto" value={a.abertas} hint="pendentes + em andamento" onClick={() => only({})}
          active={filters.actionStatus === "PENDENTE,EM_ANDAMENTO" && !filters.late && !filters.vencendo && !filters.mine} />
        <Kpi label="Atrasadas" value={a.atrasadas} tone={a.atrasadas ? "bad" : "good"} hint="prazo vencido" onClick={() => only({ late: true })} active={filters.late} />
        <Kpi label="Vencem em 7 dias" value={a.vencendo} tone={a.vencendo ? "warn" : ""} hint="ainda no prazo" onClick={() => only({ vencendo: true })} active={filters.vencendo} />
        <Kpi label="No prazo" value={a.pct_no_prazo == null ? "—" : `${a.pct_no_prazo}%`} hint="das ações em aberto" tone={a.pct_no_prazo != null && a.pct_no_prazo < 80 ? "warn" : "good"} />
        {me && (
          <Kpi label="Minhas ações" value={a.minhas} hint={a.minhas_atrasadas ? `${a.minhas_atrasadas} atrasada(s)` : "em aberto"} tone={a.minhas_atrasadas ? "bad" : "info"}
            onClick={() => only({ mine: true })} active={filters.mine} />
        )}
        <Kpi small label="Planos aguardando eficácia" value={t.aguardando_eficacia} hint={`${t.ineficazes} ineficaz(es) · ver planos`} tone="info" onClick={onShowPlans} />
      </div>
  );
  const paineis = (
      <div className="dash-row">
        <div className="panel">
          <h3>Ações por status <small className="muted">· clique para filtrar</small></h3>
          {a.byStatus.map(({ status: st, qtd }) => (
            <button key={st} className={`bar-row ${filters.actionStatus === st ? "active" : ""}`} onClick={() => onFilter({ actionStatus: filters.actionStatus === st ? "" : st, late: false, vencendo: false })}>
              <span className="bar-label">{ACTION_STATUS[st]}</span>
              <span className="bar"><span className={`bar-fill act-${st}`} style={{ width: `${(qtd / max) * 100}%` }} /></span>
              <span className="bar-value">{qtd}</span>
            </button>
          ))}
        </div>
        <div className="panel">
          <h3>Em aberto por setor <small className="muted">· clique para filtrar</small></h3>
          <table className="table compact">
            <thead>
              <tr><th>Setor</th><th>Em aberto</th><th>Atrasadas</th></tr>
            </thead>
            <tbody>
              {data.bySetor.map((r) => (
                <tr key={r.setor} className={`clickable ${filters.setor === r.setor ? "selected" : ""}`} onClick={() => r.setor !== "(sem setor)" && onFilter({ setor: filters.setor === r.setor ? "" : r.setor })}>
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
  );
  if (part === "kpis") return kpis;
  if (part === "paineis") return paineis;
  return (
    <section className="dashboard">
      {kpis}
      {paineis}
    </section>
  );
}
