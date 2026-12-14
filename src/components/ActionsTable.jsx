import DataTable from "./DataTable.jsx";
import { ACTION_STATUS, FAROL, FAROL_LABEL, FAROL_ORDER, fmtDate, shortName } from "../labels.js";

const columns = [
  { key: "farol", label: "", sort: (a) => FAROL_ORDER.indexOf(a.farol), render: (a) => <span className="farol" style={{ background: FAROL[a.farol] }} title={FAROL_LABEL[a.farol]} /> },
  { key: "status", label: "Status", render: (a) => <span className={`chip action-${a.status}`} title={a.status_text || ""}>{ACTION_STATUS[a.status]}</span> },
  { key: "what_text", label: "Ação", render: (a) => (<><b>{a.what_text}</b>{a.tipo && <small className="muted">{a.tipo}</small>}</>) },
  { key: "responsible_name", label: "Responsável", render: (a) => shortName(a.responsible_name) || "—" },
  { key: "setor", label: "Setor", render: (a) => a.setor || "—" },
  { key: "due_date", label: "Prazo", sort: (a) => a.due_date || "9999", render: (a) => (<span className={a.late ? "danger nowrap" : "nowrap"}>{fmtDate(a.due_date)}{a.late && <small>atrasada</small>}</span>) },
  { key: "plan_code", label: "Plano", render: (a) => (<><span className="nowrap">{a.plan_code}</span><small className="muted">{a.plan_title}</small></>) },
];

export default function ActionsTable({ actions, onOpen, selectedKey }) {
  return (
    <DataTable
      rows={actions}
      columns={columns}
      rowKey={(a) => `a${a.id}`}
      selectedKey={selectedKey}
      onRowClick={(a) => onOpen(a.plan_id, a.id)}
      rowClassName={(a) => (a.late ? "late" : "")}
      initialSort={{ key: "due_date", dir: 1 }}
      pageSize={30}
      empty="Nenhuma ação encontrada."
    />
  );
}
