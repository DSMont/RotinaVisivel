// Rótulos, cores e formatação usados pelas telas.

// Status do PLANO (calculado a partir das ações da lista).
export const STATUS = {
  SEM_ACOES: { label: "Sem ações", phase: "P", hint: "Código sem ações válidas" },
  EM_EXECUCAO: { label: "Em execução", phase: "D", hint: "Há ações em aberto" },
  AGUARDANDO_EFICACIA: { label: "Aguardando eficácia", phase: "C", hint: "Ações concluídas; falta verificar o resultado" },
  INEFICAZ: { label: "Ineficaz · replanejar", phase: "A", hint: "Resultado não atingido: inclua novas ações" },
  CONCLUIDO_EFICAZ: { label: "Concluído eficaz", phase: "A", hint: "Resultado comprovado" },
  CANCELADO: { label: "Cancelado", phase: "-", hint: "Todas as ações canceladas" },
};
export const STATUS_ORDER = ["EM_EXECUCAO", "AGUARDANDO_EFICACIA", "INEFICAZ", "CONCLUIDO_EFICAZ", "CANCELADO", "SEM_ACOES"];

export const ACTION_STATUS = { PENDENTE: "Pendente", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", CANCELADA: "Cancelada" };

export const FAROL = { VERDE: "#16a34a", AMARELO: "#eab308", VERMELHO: "#dc2626", CINZA: "#9ca3af" };
export const FAROL_LABEL = { VERDE: "No prazo", AMARELO: "Vence em 7 dias", VERMELHO: "Atrasado", CINZA: "Sem ações em aberto" };
export const FAROL_ORDER = ["VERMELHO", "AMARELO", "VERDE", "CINZA"];

export const fmtDate = (v) => (v ? String(v).slice(0, 10).split("-").reverse().join("/") : "—");
export const shortName = (n = "") => String(n || "").split(" (")[0];
export const initials = (n = "") =>
  String(n || "").replace(/\(.*\)/, "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const daysFromToday = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const todayStr = () => daysFromToday(0);
