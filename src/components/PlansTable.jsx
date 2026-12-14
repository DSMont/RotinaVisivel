import DataTable from "./DataTable.jsx";
import { STATUS, FAROL, FAROL_LABEL, FAROL_ORDER, fmtDate, shortName } from "../labels.js";

const columns = [
  { key: "farol", label: "", sort: (p) => FAROL_ORDER.indexOf(p.farol), render: (p) => <span className="farol" style={{ background: FAROL[p.farol] }} title={FAROL_LABEL[p.farol]} /> },
  { key: "code", label: "Código", className: "nowrap" },
  {
    key: "title",
    label: "Problema / objetivo",
    render: (p) => (
      <>
        {p.title}
        <small className="muted">{[p.origem, p.linha, p.pn && `PN ${p.pn}`].filter(Boolean).join(" · ")}</small>
      </>
    ),
  },
  { key: "setor_origem", label: "Setor de origem", render: (p) => p.setor_origem || "—" },
  {
    key: "status",
    label: "Status",
    sort: (p) => Object.keys(STATUS).indexOf(p.status),
    render: (p) => <span className={`chip status-${p.status}`}>{STATUS[p.status].label}</span>,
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
  {
    key: "responsaveis",
    label: "Responsáveis",
    sort: (p) => p.responsaveis[0] || "",
    render: (p) => (p.responsaveis.length ? `${shortName(p.responsaveis[0])}${p.responsaveis.length > 1 ? ` +${p.responsaveis.length - 1}` : ""}` : "—"),
  },
  { key: "due_date", label: "Prazo", sort: (p) => p.due_date || "9999", render: (p) => <span className={p.farol === "VERMELHO" ? "danger nowrap" : "nowrap"}>{fmtDate(p.due_date)}</span> },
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
