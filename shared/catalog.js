// Cadastros fixos: áreas, usuários base, papéis, KPIs e diretório simulado do Microsoft 365.
// Na versão com SharePoint estes cadastros podem migrar para listas próprias.

export const AREAS = [
  { id: 1, parent_id: null, code: "UN-SP", name: "Unidade São Paulo", area_type: "UNIDADE" },
  { id: 2, parent_id: 1, code: "FAB-EST", name: "Produção – Estamparia", area_type: "FABRICA" },
  { id: 3, parent_id: 1, code: "FAB-MON", name: "Produção – Montagem", area_type: "FABRICA" },
  { id: 4, parent_id: 1, code: "APO-MAN", name: "Manutenção", area_type: "APOIO" },
  { id: 5, parent_id: 1, code: "APO-LOG", name: "Logística", area_type: "APOIO" },
  { id: 6, parent_id: 1, code: "ADM-RH", name: "Recursos Humanos", area_type: "ADMINISTRATIVO" },
  { id: 7, parent_id: 1, code: "ADM-FIN", name: "Financeiro", area_type: "ADMINISTRATIVO" },
];

export const BASE_USERS = [
  { id: 1, upn: "ana.diretora@empresa.com", display_name: "Ana Souza (Diretora Industrial)" },
  { id: 2, upn: "bruno.producao@empresa.com", display_name: "Bruno Lima (Supervisor Estamparia)" },
  { id: 3, upn: "carla.manutencao@empresa.com", display_name: "Carla Melo (Coord. Manutenção)" },
  { id: 4, upn: "diego.rh@empresa.com", display_name: "Diego Rocha (Gerente de RH)" },
  { id: 5, upn: "eva.qualidade@empresa.com", display_name: "Eva Martins (Analista da Qualidade)" },
];

// [user_id, area_id, papel] — o papel vale para a área e todas as subáreas.
export const USER_ROLES = [
  [1, 1, "ADMIN"], [1, 1, "GESTOR"],
  [2, 2, "RESPONSAVEL"], [2, 3, "COLABORADOR"],
  [3, 4, "RESPONSAVEL"], [3, 4, "GESTOR"],
  [4, 6, "GESTOR"], [4, 7, "GESTOR"],
  [5, 1, "COLABORADOR"],
].map(([user_id, area_id, role]) => ({ user_id, area_id, role }));

export const KPIS = [
  { id: 1, area_id: 2, name: "Índice de refugo", unit: "%", higher_is_better: 0, target_value: 1.5 },
  { id: 2, area_id: 3, name: "Eficiência global (OEE)", unit: "%", higher_is_better: 1, target_value: 80 },
  { id: 3, area_id: 4, name: "MTBF prensas", unit: "h", higher_is_better: 1, target_value: 120 },
  { id: 4, area_id: 5, name: "OTIF de expedição", unit: "%", higher_is_better: 1, target_value: 97 },
  { id: 5, area_id: 6, name: "Turnover mensal", unit: "%", higher_is_better: 0, target_value: 1.8 },
  { id: 6, area_id: 7, name: "Prazo médio de fechamento contábil", unit: "dias", higher_is_better: 0, target_value: 5 },
];

export const normalize = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const FIRST = ["Mariana", "Rafael", "Juliana", "Thiago", "Camila", "Lucas", "Patrícia", "Felipe", "Aline", "Gustavo", "Fernanda", "Rodrigo", "Beatriz", "Marcelo", "Larissa", "André", "Vanessa", "Leandro", "Priscila", "Fábio", "Renata", "Eduardo", "Tatiane", "Vinícius", "Simone", "Henrique", "Daniela", "Paulo", "Cristina", "Márcio"];
const LAST = ["Almeida", "Barbosa", "Cardoso", "Dias", "Ferreira", "Gomes", "Ribeiro", "Teixeira", "Moura", "Nunes"];
const JOBS = [["Operador de Produção", "Produção"], ["Técnico de Manutenção", "Manutenção"], ["Analista de Qualidade", "Qualidade"], ["Líder de Turno", "Produção"], ["Analista de Logística", "Logística"], ["Analista de RH", "Recursos Humanos"], ["Analista Financeiro", "Financeiro"], ["Engenheiro de Processos", "Engenharia"], ["Técnico de Segurança do Trabalho", "SESMT"], ["Comprador", "Suprimentos"]];

// Diretório simulado (no lugar da busca de pessoas do Microsoft 365).
export const DIRECTORY = FIRST.map((first, i) => {
  const last = LAST[(i * 3) % LAST.length];
  const [jobTitle, department] = JOBS[i % JOBS.length];
  return {
    entraId: `0000${String(i + 10).padStart(4, "0")}-0000-4000-8000-000000000000`,
    displayName: `${first} ${last}`,
    upn: `${normalize(first)}.${normalize(last)}@empresa.com`,
    jobTitle,
    department,
  };
});
