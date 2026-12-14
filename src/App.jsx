import { useCallback, useEffect, useMemo, useState } from "react";
import { api, init, getConfig, currentUser, setCurrentUser, testTools } from "./api/index.js";
import { STATUS, PLAN_TYPE, AREA_TYPE, ACTION_STATUS } from "./labels.js";
import Dashboard from "./components/Dashboard.jsx";
import PlansTable from "./components/PlansTable.jsx";
import ActionsTable from "./components/ActionsTable.jsx";
import NewPlanModal from "./components/NewPlanModal.jsx";
import PlanDrawer from "./components/PlanDrawer.jsx";
import TestBar from "./components/TestBar.jsx";

const EMPTY_FILTERS = { areaId: "", planType: "", status: "", actionStatus: "", mine: false, late: false, q: "" };

export default function App() {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState(null);
  const [users, setUsers] = useState([]);
  const [kpis, setKpis] = useState([]);
  const [plans, setPlans] = useState([]);
  const [actions, setActions] = useState([]);
  const [dash, setDash] = useState(null);
  const [view, setView] = useState("planos");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [open, setOpen] = useState(null); // { planId, actionId? }
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [userKey, setUserKey] = useState(0);

  useEffect(() => {
    init().then(() => setReady(true));
  }, []);

  const loadBase = useCallback(async () => {
    try {
      setError(null);
      const [m, u, k] = await Promise.all([api.me(), api.users(), api.kpis()]);
      setMe(m);
      setUsers(u);
      setKpis(k);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  const loadLists = useCallback(async () => {
    if (!me) return;
    try {
      const f = filters;
      const [p, a, d] = await Promise.all([
        api.plans({ areaId: f.areaId, planType: f.planType, status: f.status, mine: f.mine ? "true" : "", q: view === "planos" ? f.q : "" }),
        api.actions({ areaId: f.areaId, status: f.actionStatus, mine: f.mine ? "true" : "", late: f.late ? "true" : "", q: view === "acoes" ? f.q : "" }),
        api.dashboard(f.areaId),
      ]);
      setPlans(p);
      setActions(a);
      setDash(d);
    } catch (e) {
      setError(e.message);
    }
  }, [me, filters, view]);

  useEffect(() => {
    if (ready) loadBase();
  }, [ready, loadBase, userKey]);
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

  const switchUser = (upn) => {
    setCurrentUser(upn);
    setOpen(null);
    setMe(null);
    setUserKey((k) => k + 1);
  };
  const setF = (p) => setFilters((f) => ({ ...f, ...p }));

  // Navegação anterior/próximo dentro do painel, na ordem da lista atual.
  const navList = useMemo(
    () => (view === "planos" ? plans.map((p) => ({ planId: p.id })) : actions.map((a) => ({ planId: a.plan_id, actionId: a.id }))),
    [view, plans, actions]
  );
  const navIndex = open ? navList.findIndex((x) => x.planId === open.planId && (view === "planos" || x.actionId === open.actionId)) : -1;
  const go = (i) => (i >= 0 && i < navList.length ? () => setOpen(navList[i]) : undefined);

  const tools = ready ? testTools() : null;
  const cfg = getConfig();

  if (error && !me)
    return (
      <div className="center">
        <p className="error">{error}</p>
        <button className="btn" onClick={loadBase}>Tentar novamente</button>
      </div>
    );
  if (!me) return <div className="center muted">Carregando…</div>;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">PDCA</span>
          <div>
            <b>Rotina Visível</b>
            <small>Gestão de Planos de Ação · Fábrica · Apoio · Administrativo</small>
          </div>
        </div>
        <div className="topbar-right">
          {cfg.canSwitchUser ? (
            <label className="user-switch">
              Usuário {cfg.mode === "demo" ? "(teste)" : "(homologação)"}
              <select value={currentUser()} onChange={(e) => switchUser(e.target.value)}>
                {users.map((u) => (<option key={u.id} value={u.upn}>{u.display_name}</option>))}
              </select>
            </label>
          ) : (
            <span className="user-name">{me.displayName}</span>
          )}
          <button className="btn primary" onClick={() => setCreating(true)}>+ Novo plano</button>
        </div>
      </header>

      {tools && (
        <TestBar
          tools={tools}
          onChanged={() => {
            loadBase();
            loadLists();
            setOpen(null);
          }}
        />
      )}

      <main>
        <Dashboard
          data={dash}
          activeStatus={filters.status}
          onFilterStatus={(st) => {
            setF({ status: st });
            setView("planos");
          }}
          onShowLateActions={() => {
            setF({ late: true });
            setView("acoes");
          }}
        />

        <div className="filters">
          <div className="segmented" role="tablist">
            {[["planos", `Planos (${plans.length})`], ["acoes", `Ações (${actions.length})`]].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={view === k} className={view === k ? "active" : ""} onClick={() => setView(k)}>{l}</button>
            ))}
          </div>
          <select value={filters.areaId} onChange={(e) => setF({ areaId: e.target.value })} aria-label="Área">
            <option value="">Todas as minhas áreas</option>
            {me.areas.map((a) => (
              <option key={a.id} value={a.id}>{a.parent_id ? "— " : ""}{a.name} ({AREA_TYPE[a.area_type]})</option>
            ))}
          </select>
          {view === "planos" ? (
            <>
              <select value={filters.planType} onChange={(e) => setF({ planType: e.target.value })} aria-label="Tipo">
                <option value="">Todos os tipos</option>
                {Object.entries(PLAN_TYPE).map(([k, v]) => (<option key={k} value={k}>{v}</option>))}
              </select>
              <select value={filters.status} onChange={(e) => setF({ status: e.target.value })} aria-label="Status">
                <option value="">Todos os status</option>
                {Object.entries(STATUS).map(([k, v]) => (<option key={k} value={k}>{v.label}</option>))}
              </select>
            </>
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
            </>
          )}
          <label className="check">
            <input type="checkbox" checked={filters.mine} onChange={(e) => setF({ mine: e.target.checked })} /> {view === "planos" ? "Somente meus" : "Minhas ações"}
          </label>
          <input
            className="search"
            placeholder={view === "planos" ? "Buscar por título, código ou nº do 8D" : "Buscar ação, plano ou responsável"}
            value={filters.q}
            onChange={(e) => setF({ q: e.target.value })}
          />
          {JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS) && (
            <button className="btn-link" onClick={() => setFilters(EMPTY_FILTERS)}>Limpar filtros</button>
          )}
        </div>

        {error && <p className="error">{error}</p>}
        {view === "planos" ? (
          <PlansTable plans={plans} selectedId={open?.planId} onOpen={(id) => setOpen({ planId: id })} />
        ) : (
          <ActionsTable actions={actions} selectedKey={open?.actionId ? `a${open.actionId}` : null} onOpen={(planId, actionId) => setOpen({ planId, actionId })} />
        )}
      </main>

      {creating && (
        <NewPlanModal
          me={me}
          users={users}
          kpis={kpis}
          onClose={() => setCreating(false)}
          onCreated={(p) => {
            setCreating(false);
            setToast(`Plano ${p.code} criado: ${STATUS[p.status].label}`);
            loadLists();
            setOpen({ planId: p.id });
          }}
        />
      )}

      {open && (
        <>
          <div className="drawer-backdrop" onClick={() => setOpen(null)} />
          <PlanDrawer
            key={`${open.planId}-${userKey}`}
            planId={open.planId}
            focusActionId={open.actionId}
            me={me}
            users={users}
            onClose={() => setOpen(null)}
            onChanged={loadLists}
            onPrev={go(navIndex - 1)}
            onNext={go(navIndex + 1)}
            position={navIndex >= 0 ? `${navIndex + 1} de ${navList.length}` : null}
          />
        </>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
