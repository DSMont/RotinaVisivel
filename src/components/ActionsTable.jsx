import DataTable from "./DataTable.jsx";
import { ACTION_STATUS, FAROL, FAROL_LABEL, fmtDate, fmtMoney, shortName } from "../labels.js";

const FAROL_ORDER = ["VERMELHO", "AMARELO", "VERDE", "CINZA"];

const columns = [
  { key: "farol", label: "", sort: (a) => FAROL_ORDER.indexOf(a.farol), render: (a) => <span className="farol" style={{ background: FAROL[a.farol] }} title={FAROL_LABEL[a.farol]} /> },
  { key: "status", label: "Status", render: (a) => <span className={`chip action-${a.status}`}>{ACTION_STATUS[a.status]}</span> },
  { key: "what_text", label: "O quê", render: (a) => (<><b>{a.what_text}</b>{a.how_text && <small className="muted">Como: {a.how_text}</small>}</>) },
  { key: "responsible_name", label: "Quem", render: (a) => shortName(a.responsible_name) },
  { key: "due_date", label: "Quando", render: (a) => (<span className={a.late ? "danger nowrap" : "nowrap"}>{fmtDate(a.due_date)}{a.late && <small>atrasada</small>}</span>) },
  { key: "plan_code", label: "Plano", render: (a) => (<><span className="nowrap">{a.plan_code}</span><small className="muted">{a.plan_title}</small></>) },
  { key: "area_name", label: "Área" },
  { key: "how_much", label: "Quanto", sort: (a) => a.how_much ?? -1, render: (a) => fmtMoney(a.how_much), className: "nowrap" },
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
