import DataTable from "./DataTable.jsx";
import { STATUS, PLAN_TYPE, AREA_TYPE, FAROL, FAROL_LABEL, fmtDate, shortName } from "../labels.js";

const FAROL_ORDER = ["VERMELHO", "AMARELO", "VERDE", "CINZA"];

const columns = [
  { key: "farol", label: "", sort: (p) => FAROL_ORDER.indexOf(p.farol), render: (p) => <span className="farol" style={{ background: FAROL[p.farol] }} title={FAROL_LABEL[p.farol]} /> },
  { key: "code", label: "Código", className: "nowrap" },
  {
    key: "title",
    label: "Título",
    render: (p) => (
      <>
        {p.title}
        {p.escalation_level > 1 && <span className="chip esc">N{p.escalation_level}</span>}
        {p.external_ref && <small className="muted">Ref.: {p.external_ref}</small>}
      </>
    ),
  },
  { key: "area_name", label: "Área", render: (p) => (<>{p.area_name}<small className="muted">{AREA_TYPE[p.area_type]}</small></>) },
  { key: "plan_type", label: "Tipo", render: (p) => PLAN_TYPE[p.plan_type].split(" /")[0] },
  { key: "priority", label: "Prior.", render: (p) => <span className={`badge prio-${p.priority}`}>{p.priority}</span> },
  {
    key: "status",
    label: "Status",
    sort: (p) => Object.keys(STATUS).indexOf(p.status),
    render: (p) => (
      <>
        <span className={`chip status-${p.status}`}>{STATUS[p.status].label}</span>
        {p.pdca_cycle > 1 && <small className="muted">Ciclo {p.pdca_cycle}</small>}
      </>
    ),
  },
  {
    key: "actions_done",
    label: "Ações",
    sort: (p) => (p.actions_total ? p.actions_done / p.actions_total : -1),
    render: (p) => (
      <div className="mini-progress" title={`${p.actions_done} de ${p.actions_total} concluídas`}>
        <span>{p.actions_done}/{p.actions_total}</span>
        <i><b style={{ width: `${p.actions_total ? (p.actions_done / p.actions_total) * 100 : 0}%` }} /></i>
        {p.actions_late > 0 && <small className="danger">{p.actions_late} atrasada{p.actions_late > 1 ? "s" : ""}</small>}
      </div>
    ),
  },
  { key: "effectiveness_result", label: "Eficácia", render: (p) => p.effectiveness_result || "—" },
  { key: "owner_name", label: "Responsável", render: (p) => shortName(p.owner_name) },
  { key: "due_date", label: "Prazo", render: (p) => <span className={p.farol === "VERMELHO" ? "danger nowrap" : "nowrap"}>{fmtDate(p.due_date)}</span> },
];

export default function PlansTable({ plans, onOpen, selectedId }) {
  return (
    <DataTable
      rows={plans}
      columns={columns}
      rowKey={(p) => p.id}
      selectedKey={selectedId}
      onRowClick={(p) => onOpen(p.id)}
      initialSort={{ key: "farol", dir: 1 }}
      empty="Nenhum plano encontrado."
    />
  );
}
