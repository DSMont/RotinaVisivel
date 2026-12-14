import { useCallback, useEffect, useMemo, useState } from "react";
import { api, init, getConfig, eu, definirEu, resetarDemonstracao } from "./api/index.js";
import { STATUS, STATUS_ORDER, ACTION_STATUS } from "./labels.js";
import Dashboard from "./components/Dashboard.jsx";
import PlansTable from "./components/PlansTable.jsx";
import ActionsTable from "./components/ActionsTable.jsx";
import NewPlanModal from "./components/NewPlanModal.jsx";
import NewActionModal from "./components/NewActionModal.jsx";
import PlanDrawer from "./components/PlanDrawer.jsx";
import PeoplePicker from "./components/PeoplePicker.jsx";

// Foco nas ações: a página abre nas ações em aberto. Os planos ficam numa aba secundária.
const EMPTY_FILTERS = { setor: "", tipo: "", status: "", actionStatus: "PENDENTE,EM_ANDAMENTO", mine: false, late: false, vencendo: false, q: "" };

export default function App() {
  const [ready, setReady] = useState(false);
  const [schema, setSchema] = useState(null);
  const [me, setMe] = useState(null);
  const [plans, setPlans] = useState([]);
  const [actions, setActions] = useState([]);
  const [dash, setDash] = useState(null);
  const [view, setView] = useState("acoes");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [open, setOpen] = useState(null); // { planId, actionId? }
  const [creating, setCreating] = useState(false);
  const [creatingAction, setCreatingAction] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const loadSchema = useCallback(async () => {
    try {
      setError(null);
      setSchema(await api.schema());
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    init().then(() => {
      setMe(eu());
      setReady(true);
    });
  }, []);
  useEffect(() => {
    if (ready) loadSchema();
  }, [ready, loadSchema]);

  const loadLists = useCallback(async () => {
    if (!schema) return;
    setLoading(true);
    try {
      const f = filters;
      const mine = f.mine && me?.email ? me.email : "";
      const [p, a, d] = await Promise.all([
        api.plans({ setor: f.setor, tipo: f.tipo, status: f.status, mine, q: view === "planos" ? f.q : "" }),
        api.actions({ setor: f.setor, tipo: f.tipo, status: f.actionStatus, mine, late: f.late, vencendo: f.vencendo, q: view === "acoes" ? f.q : "" }),
        api.dashboard({ setor: f.setor, mine: me?.email || "" }),
      ]);
      setPlans(p);
      setActions(a);
      setDash(d);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [schema, filters, view, me]);

  useEffect(() => {
    const t = setTimeout(loadLists, 250);
    return () => clearTimeout(t);
  }, [loadLists]);
  useEffect(() => {
    const t = setInterval(loadLists, 60_000);
    return () => clearInterval(t);
  }, [loadLists]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const setF = (p) => setFilters((f) => ({ ...f, ...p }));
  const escolherEu = (p) => {
    definirEu(p);
    setMe(p);
  };
  const atualizar = async () => {
    setLoading(true);
    try {
      await api.reload();
      await loadSchema();
      await loadLists();
      setToast("Lista relida do SharePoint");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Navegação anterior/próximo dentro do painel, na ordem da lista atual.
  const navList = useMemo(
    () => (view === "planos" ? plans.map((p) => ({ planId: p.id })) : actions.map((a) => ({ planId: a.plan_id, actionId: a.id }))),
    [view, plans, actions]
  );
  const navIndex = open ? navList.findIndex((x) => x.planId === open.planId && (view === "planos" || x.actionId === open.actionId)) : -1;
  const go = (i) => (i >= 0 && i < navList.length ? () => setOpen(navList[i]) : undefined);

  const cfg = getConfig();
  const dashProps = {
    data: dash,
    filters,
    me,
    onFilter: (p) => {
      setF(p);
      setView("acoes");
    },
    onShowPlans: () => {
      setF({ status: "AGUARDANDO_EFICACIA" });
      setView("planos");
    },
  };

  if (!schema)
    return (
      <div className="center">
        {error ? (
          <>
            <p className="error">{error}</p>
            <button className="btn" onClick={loadSchema}>Tentar novamente</button>
          </>
        ) : (
          <p className="muted">Lendo a lista Plano de Ações…</p>
        )}
      </div>
    );

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">PDCA</span>
          <div>
            <b>Rotina Visível</b>
            <small>Plano de Ações - ITM · {cfg.mode === "demo" ? "demonstração (lista simulada)" : `lista: ${cfg.storage}`}</small>
          </div>
        </div>
        <div className="topbar-right">
          {cfg.sso ? (
            <span className="user-name">{me?.nome || me?.email}</span>
          ) : (
            <div className="whoami">
              <PeoplePicker label="Você" value={me} onChange={escolherEu} compact />
            </div>
          )}
          <button className="btn" onClick={atualizar} disabled={loading} title="Reler a lista do SharePoint">↻</button>
          <button className="btn" onClick={() => setCreating(true)} disabled={!me} title={me ? "Abrir um plano novo (novo código de rastreio)" : "Escolha quem é você"}>+ Novo plano</button>
          <button className="btn primary" onClick={() => setCreatingAction(true)} disabled={!me} title={me ? "" : "Escolha quem é você"}>+ Nova ação</button>
        </div>
      </header>

      {cfg.mode === "demo" && (
        <div className="demo-bar">
          <b>DEMONSTRAÇÃO</b> Lista simulada no seu navegador, com os mesmos nomes de coluna da lista "Plano de Ações - ITM". Nada vai para o SharePoint.
          <button
            className="btn-link"
            onClick={() => {
              resetarDemonstracao();
              setOpen(null);
              loadSchema().then(loadLists);
            }}
          >
            Recomeçar exemplo
          </button>
        </div>
      )}
      {schema.semColuna.length > 0 && (
        <p className="callout warn">
          Colunas não encontradas na lista: <b>{schema.semColuna.join(", ")}</b>. As funções que dependem delas ficam bloqueadas; informe o nome interno em MAPA_ACOES no servidor.
        </p>
      )}

      <main className="one-page">
        {/* Uma página só: indicadores em cima, status e setores na coluna lateral,
            lista com rolagem própria. Em tela estreita volta ao fluxo normal (styles.css). */}
        <aside className="lateral">
          <Dashboard part="paineis" {...dashProps} />
        </aside>
        <section className="conteudo">
        <Dashboard part="kpis" {...dashProps} />

        <div className="filters">
          <div className="segmented" role="tablist">
            {[["acoes", `Ações (${actions.length})`], ["planos", `Planos (${plans.length})`]].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={view === k} className={view === k ? "active" : ""} onClick={() => setView(k)}>{l}</button>
            ))}
          </div>
          <select value={filters.setor} onChange={(e) => setF({ setor: e.target.value })} aria-label="Setor">
            <option value="">Todos os setores</option>
            {(dash?.setores || []).map((s) => (<option key={s} value={s}>{s}</option>))}
          </select>
          <select value={filters.tipo} onChange={(e) => setF({ tipo: e.target.value })} aria-label="Tipo de ação">
            <option value="">Todos os tipos</option>
            {(dash?.tipos || []).map((s) => (<option key={s} value={s}>{s}</option>))}
          </select>
          {view === "planos" ? (
            <select value={filters.status} onChange={(e) => setF({ status: e.target.value })} aria-label="Status do plano">
              <option value="">Todos os status</option>
              <option value="EM_EXECUCAO,AGUARDANDO_EFICACIA,INEFICAZ">Em aberto</option>
              {STATUS_ORDER.map((k) => (<option key={k} value={k}>{STATUS[k].label}</option>))}
            </select>
          ) : (
            <>
              <select value={filters.actionStatus} onChange={(e) => setF({ actionStatus: e.target.value })} aria-label="Status da ação">
                <option value="">Todos os status</option>
                <option value="PENDENTE,EM_ANDAMENTO">Em aberto</option>
                {Object.entries(ACTION_STATUS).map(([k, v]) => (<option key={k} value={k}>{v}</option>))}
              </select>
              <label className="check">
                <input type="checkbox" checked={filters.late} onChange={(e) => setF({ late: e.target.checked })} /> Só atrasadas
              </label>
              <label className="check">
                <input type="checkbox" checked={filters.vencendo} onChange={(e) => setF({ vencendo: e.target.checked })} /> Vencem em 7 dias
              </label>
            </>
          )}
          <label className="check" title={me ? "" : "Escolha quem é você no topo"}>
            <input type="checkbox" disabled={!me} checked={filters.mine} onChange={(e) => setF({ mine: e.target.checked })} /> {view === "planos" ? "Com ações minhas" : "Minhas ações"}
          </label>
          <input
            className="search"
            placeholder={view === "planos" ? "Buscar código, problema, PN, linha ou responsável" : "Buscar ação, plano ou responsável"}
            value={filters.q}
            onChange={(e) => setF({ q: e.target.value })}
          />
          {JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS) && (
            <button className="btn-link" onClick={() => setFilters(EMPTY_FILTERS)}>Limpar filtros</button>
          )}
          {loading && <small className="muted">Atualizando…</small>}
        </div>

        {error && <p className="error">{error}</p>}
        {view === "planos" ? (
          <PlansTable plans={plans} selectedId={open?.planId} onOpen={(id) => setOpen({ planId: id })} />
        ) : (
          <ActionsTable actions={actions} selectedKey={open?.actionId ? `a${open.actionId}` : null} onOpen={(planId, actionId) => setOpen({ planId, actionId })} />
        )}
        </section>
      </main>

      {creatingAction && (
        <NewActionModal
          schema={schema}
          onClose={() => setCreatingAction(false)}
          onNewPlan={() => {
            setCreatingAction(false);
            setCreating(true);
          }}
          onCreated={(p, a) => {
            setCreatingAction(false);
            setToast(`Ação criada no plano ${p.code}`);
            loadLists();
            setOpen({ planId: p.id, actionId: a.id });
          }}
        />
      )}

      {creating && (
        <NewPlanModal
          schema={schema}
          me={me}
          onClose={() => setCreating(false)}
          onCreated={(p) => {
            setCreating(false);
            setToast(`Plano ${p.code} criado com ${p.actions.length} ação(ões)`);
            loadSchema();
            loadLists();
            setOpen({ planId: p.id, actionId: p.actions[0]?.id });
          }}
        />
      )}

      {open && (
        <>
          <div className="drawer-backdrop" onClick={() => setOpen(null)} />
          <PlanDrawer
            key={open.planId}
            planId={open.planId}
            focusActionId={open.actionId}
            schema={schema}
            me={me}
            onClose={() => setOpen(null)}
            onChanged={loadLists}
            onPrev={go(navIndex - 1)}
            onNext={go(navIndex + 1)}
            position={navIndex >= 0 ? `${navIndex + 1} de ${navList.length}` : null}
            onOpenAction={(id) => setOpen({ planId: open.planId, actionId: id })}
          />
        </>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
