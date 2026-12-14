// Lista "Plano de Ações - ITM" simulada, com os mesmos nomes internos e formatos que o SharePoint devolve.
// Usada no modo demonstração (navegador) e quando o servidor roda sem os fluxos (ARMAZENAMENTO=arquivo).
// Colunas além das mapeadas no 8D são suposições: a descoberta pelo nome é a mesma usada na lista real.

const C = {
  codigo: "C_x00f3_digoderastreio",
  descricao: "Descri_x00e7__x00e3_odaA_x00e7__",
  responsavel: "Assignedto0",
  problema: "Description",
  eficacia: "Eficacia_Acoes",
  tipo: "TipodeA_x00e7__x00e3_o",
  setor: "Setorrespons_x00e1_vel",
  solicitante: "Respons_x00e1_velpelaSolicita_x00e7__x00e3_o",
  prazo: "Prazo",
  status: "Status",
  conclusao: "Datadeconclus_x00e3_o",
  observacoes: "Observa_x00e7__x00f5_es",
  planta: "Planta",
  setorOrigem: "Setordeorigem",
  origemAcao: "OrigemdaA_x00e7__x00e3_o",
  linhaProblema: "Linhadoproblema",
  linhaImpl: "Linhadeimplementa_x00e7__x00e3_o",
  pn: "Item_x002f_PN",
};

const OPCOES = {
  status: ["Pendente", "Em andamento", "Concluída", "Cancelada"],
  tipo: ["Contenção", "Corretiva", "Preventiva", "Melhoria"],
  setor: ["Qualidade", "Produção", "Manutenção", "Engenharia", "Logística", "Ferramentaria", "Segurança"],
  planta: ["Atibaia-SP"],
  origemAcao: ["8D", "Auditoria", "Reunião de rotina", "Desvio de indicador", "Kaizen", "Segurança"],
  linha: ["Montagem Rolete (Lauft)", "Montagem Esteira (THD1)", "Usinagem Elo (BEVO)", "Pintura Roda", "TT (Cementação)", "Forjaria", "Expedição", "ITM Atibaia Geral"],
  eficacia: ["Eficaz", "Não eficaz"],
};

export const PESSOAS_DEMO = [
  { Id: 11, Title: "Ana Souza", Email: "ana.souza@itm.exemplo" },
  { Id: 12, Title: "Bruno Lima", Email: "bruno.lima@itm.exemplo" },
  { Id: 13, Title: "Carla Mendes", Email: "carla.mendes@itm.exemplo" },
  { Id: 14, Title: "Diego Rocha", Email: "diego.rocha@itm.exemplo" },
  { Id: 15, Title: "Eva Martins", Email: "eva.martins@itm.exemplo" },
  { Id: 16, Title: "Fábio Teixeira", Email: "fabio.teixeira@itm.exemplo" },
];

export function camposDemo() {
  const ch = (InternalName, Title, choices, extra = {}) => ({ InternalName, Title, TypeAsString: "Choice", Choices: choices, Required: false, ...extra });
  return [
    { InternalName: "Title", Title: "Título", TypeAsString: "Text", Required: false },
    { InternalName: C.codigo, Title: "Código de rastreio", TypeAsString: "Text", Required: true },
    { InternalName: C.descricao, Title: "Descrição da Ação", TypeAsString: "Note", Required: true },
    { InternalName: C.responsavel, Title: "Responsável", TypeAsString: "User", Required: false },
    { InternalName: C.problema, Title: "Descrição do problema", TypeAsString: "Note", Required: true },
    ch(C.eficacia, "Eficácia", OPCOES.eficacia),
    ch(C.tipo, "Tipo de Ação", OPCOES.tipo, { Required: true }),
    ch(C.setor, "Setor responsável", OPCOES.setor),
    { InternalName: C.solicitante, Title: "Responsável pela Solicitação", TypeAsString: "Text", Required: false },
    { InternalName: C.prazo, Title: "Prazo", TypeAsString: "DateTime", Required: false },
    ch(C.status, "Status", OPCOES.status, { DefaultValue: "Pendente" }),
    { InternalName: C.conclusao, Title: "Data de conclusão", TypeAsString: "DateTime", Required: false },
    { InternalName: C.observacoes, Title: "Observações", TypeAsString: "Note", Required: false },
    ch(C.planta, "Planta", OPCOES.planta, { Required: true }),
    ch(C.setorOrigem, "Setor de origem", OPCOES.setor, { Required: true }),
    ch(C.origemAcao, "Origem da Ação", OPCOES.origemAcao, { Required: true }),
    ch(C.linhaProblema, "Linha do problema", OPCOES.linha),
    ch(C.linhaImpl, "Linha de implementação", OPCOES.linha),
    { InternalName: C.pn, Title: "Item/PN", TypeAsString: "Text", Required: false },
  ];
}

const dia = (n) => {
  const d = new Date(Date.now() + n * 864e5);
  return `${d.toISOString().slice(0, 10)}T15:00:00Z`;
};

/** Itens de exemplo: alguns planos vindos do 8D (código RASP…) e outros abertos pelo Rotina Visível (RV-…). */
export function itensDemo() {
  const ano = new Date().getFullYear();
  const planos = [
    {
      codigo: "RASP53", problema: "Rolete com vazamento de óleo no cliente (lote 2311)", origem: "8D", setorOrigem: "Qualidade", linha: "Montagem Rolete (Lauft)", pn: "1R-4502", solicitante: "Eva Martins",
      acoes: [
        ["Segregar e inspecionar 100% do estoque do lote 2311", "Contenção", "Qualidade", 13, -20, "Concluída", "Eficaz"],
        ["Trocar o anel de vedação pelo modelo com dupla aba", "Corretiva", "Engenharia", 14, -6, "Concluída", "Eficaz"],
        ["Incluir teste de estanqueidade no plano de controle", "Preventiva", "Qualidade", 15, -3, "Concluída", "Eficaz"],
      ],
    },
    {
      codigo: "RASP61", problema: "Elo com dureza abaixo do especificado após têmpera", origem: "8D", setorOrigem: "Qualidade", linha: "TT (Cementação)", pn: "6Y-2205", solicitante: "Eva Martins",
      acoes: [
        ["Recalibrar termopares do forno de cementação", "Corretiva", "Manutenção", 13, -12, "Concluída", null],
        ["Revisar receita de têmpera e registrar no MES", "Corretiva", "Engenharia", 14, -4, "Concluída", null],
      ],
    },
    {
      codigo: `RV-${ano}-0001`, problema: "Paradas não planejadas da prensa 4000T acima da meta (MTBF 38 h)", origem: "Desvio de indicador", setorOrigem: "Manutenção", linha: "Forjaria", pn: "", solicitante: "Bruno Lima",
      acoes: [
        ["Instalar sensor de vibração no motor principal", "Corretiva", "Manutenção", 13, -5, "Em andamento", null],
        ["Criar rota de lubrificação semanal da prensa", "Preventiva", "Manutenção", 16, 6, "Pendente", null],
        ["Treinar operadores no check-list de partida", "Preventiva", "Produção", 12, 12, "Pendente", null],
      ],
    },
    {
      codigo: `RV-${ano}-0002`, problema: "Atraso na expedição de esteiras para o cliente OEM", origem: "Reunião de rotina", setorOrigem: "Logística", linha: "Expedição", pn: "", solicitante: "Ana Souza",
      acoes: [
        ["Reorganizar o layout da doca 2 para dois carregamentos simultâneos", "Melhoria", "Logística", 14, -2, "Pendente", null],
        ["Antecipar o romaneio para D-1 no sistema", "Melhoria", "Logística", 11, 9, "Pendente", null],
      ],
    },
    {
      codigo: `RV-${ano}-0003`, problema: "Retrabalho de pintura nas rodas (escorrimento) acima de 3%", origem: "Auditoria", setorOrigem: "Produção", linha: "Pintura Roda", pn: "8E-6259", solicitante: "Bruno Lima",
      acoes: [
        ["Ajustar a viscosidade da tinta e registrar a cada turno", "Corretiva", "Produção", 12, -15, "Concluída", "Não eficaz"],
        ["Trocar bicos da cabine e padronizar a distância de aplicação", "Corretiva", "Engenharia", 14, 10, "Pendente", null],
      ],
    },
    {
      codigo: `RV-${ano}-0004`, problema: "Quase-acidente: empilhadeira no corredor de pedestres", origem: "Segurança", setorOrigem: "Segurança", linha: "ITM Atibaia Geral", pn: "", solicitante: "Fábio Teixeira",
      acoes: [
        ["Pintar a faixa de pedestres e instalar barreira física", "Contenção", "Segurança", 16, 3, "Em andamento", null],
        ["Revisar o mapa de circulação de empilhadeiras", "Preventiva", "Segurança", 16, 20, "Pendente", null],
      ],
    },
  ];
  const pessoa = (id) => PESSOAS_DEMO.find((p) => p.Id === id);
  const itens = [];
  let id = 100;
  for (const p of planos)
    for (const [descricao, tipo, setor, resp, prazo, status, eficacia] of p.acoes) {
      id += 1;
      const pe = pessoa(resp);
      itens.push({
        Id: id, ID: id, Created: dia(-30), Modified: dia(-1),
        [C.codigo]: p.codigo, [C.descricao]: descricao, [C.problema]: p.problema,
        [C.responsavel]: { Id: pe.Id, Title: pe.Title, EMail: pe.Email }, [`${C.responsavel}Id`]: pe.Id,
        [C.tipo]: tipo, [C.setor]: setor, [C.solicitante]: p.solicitante, [C.prazo]: dia(prazo), [C.status]: status,
        [C.conclusao]: status === "Concluída" ? dia(prazo - 1) : null,
        [C.observacoes]: status === "Concluída" ? `[exemplo] Concluída. Evidência: registro anexado no 8D/OS.` : null,
        [C.eficacia]: eficacia, [C.planta]: "Atibaia-SP", [C.setorOrigem]: p.setorOrigem, [C.origemAcao]: p.origem,
        [C.linhaProblema]: p.linha, [C.linhaImpl]: p.linha, [C.pn]: p.pn || null,
      });
    }
  return itens;
}

/** Store em memória com a mesma interface dos fluxos. `salvar(itens)` é chamado após cada gravação. */
export function createMemoryStore({ itens = itensDemo(), salvar = () => {} } = {}) {
  let dados = structuredClone(itens);
  let proximo = Math.max(100, ...dados.map((i) => i.Id)) + 1;
  const pessoas = [...PESSOAS_DEMO];
  return {
    name: "simulada",
    async listar() {
      return structuredClone(dados);
    },
    async criar(corpo) {
      const id = proximo++;
      const agora = new Date().toISOString();
      const item = { Id: id, ID: id, Created: agora, Modified: agora, ...corpo };
      for (const k of Object.keys(corpo)) if (/Id$/.test(k)) {
        const p = pessoas.find((x) => x.Id === corpo[k]);
        if (p) item[k.replace(/Id$/, "")] = { Id: p.Id, Title: p.Title, EMail: p.Email };
      }
      dados.push(item);
      salvar(dados);
      return structuredClone(item);
    },
    async atualizar(id, corpo) {
      const it = dados.find((x) => x.Id === Number(id));
      if (!it) throw new Error(`Item ${id} não existe`);
      Object.assign(it, corpo, { Modified: new Date().toISOString() });
      salvar(dados);
    },
    async opcoes() {
      return camposDemo();
    },
    async pessoas() {
      return pessoas;
    },
    async garantirPessoa(email) {
      let p = pessoas.find((x) => x.Email.toLowerCase() === email.toLowerCase());
      if (!p) {
        p = { Id: 100 + pessoas.length, Title: email.split("@")[0].replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), Email: email };
        pessoas.push(p);
      }
      return p;
    },
    reset() {
      dados = structuredClone(itensDemo());
      salvar(dados);
    },
  };
}
