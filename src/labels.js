// Rótulos, cores e formatação usados pelas telas.

export const STATUS = {
  NOVO: { label: "Novo", phase: "P", hint: "Registrado, aguardando análise" },
  ANALISE: { label: "Análise / Planejamento", phase: "P", hint: "Causa, ações 5W2H e critério de eficácia" },
  EM_EXECUCAO: { label: "Em execução", phase: "D", hint: "Ações em andamento" },
  AGUARDANDO_EFICACIA: { label: "Aguardando eficácia", phase: "C", hint: "Ações concluídas; medir o resultado" },
  CONCLUIDO_EFICAZ: { label: "Concluído eficaz", phase: "A", hint: "Resultado comprovado e padronizado" },
  CANCELADO: { label: "Cancelado", phase: "-", hint: "" },
};
export const STATUS_ORDER = ["NOVO", "ANALISE", "EM_EXECUCAO", "AGUARDANDO_EFICACIA", "CONCLUIDO_EFICAZ", "CANCELADO"];

export const PLAN_TYPE = { PROBLEMA: "Problema / anomalia", MELHORIA: "Melhoria / kaizen", OBJETIVO: "Objetivo / meta" };

export const ORIGIN = {
  ANOMALIA: "Anomalia",
  DESVIO_KPI: "Desvio de indicador",
  REUNIAO_ROTINA: "Reunião de rotina",
  AUDITORIA: "Auditoria",
  RECLAMACAO_CLIENTE: "Reclamação de cliente",
  SISTEMA_8D: "Sistema 8D (externo)",
  IDEIA_KAIZEN: "Ideia / kaizen",
  DESDOBRAMENTO_META: "Desdobramento de meta",
  SEGURANCA_MEIO_AMBIENTE: "Segurança / meio ambiente",
  OUTROS: "Outros",
};

export const AREA_TYPE = { UNIDADE: "Unidade", FABRICA: "Fábrica", APOIO: "Apoio", ADMINISTRATIVO: "Administrativo" };

export const ISHIKAWA = { MAO_DE_OBRA: "Mão de obra", METODO: "Método", MATERIAL: "Material", MAQUINA: "Máquina", MEDICAO: "Medição", MEIO_AMBIENTE: "Meio ambiente" };

export const ACTION_STATUS = { PENDENTE: "Pendente", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", CANCELADA: "Cancelada" };

export const FAROL = { VERDE: "#16a34a", AMARELO: "#eab308", VERMELHO: "#dc2626", CINZA: "#9ca3af" };
export const FAROL_LABEL = { VERDE: "No prazo", AMARELO: "Vence em 7 dias", VERMELHO: "Atrasado", CINZA: "Encerrado" };

export const fmtDate = (v) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString("pt-BR") : "—");
export const fmtDateTime = (v) => (v ? new Date(`${String(v).replace(" ", "T")}Z`).toLocaleString("pt-BR") : "—");
export const fmtMoney = (v) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
export const shortName = (n = "") => n.split(" (")[0];
export const initials = (n = "") =>
  n.replace(/\(.*\)/, "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const offset = () => Number(globalThis.__rvClockOffsetDays || 0);
export const daysFromToday = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + offset() + n);
  return ymd(d);
};
export const todayStr = () => daysFromToday(0);
