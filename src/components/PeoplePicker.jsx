import { useEffect, useId, useRef, useState } from "react";
import { api } from "../api/index.js";
import { initials } from "../labels.js";

// Campo de escolha de pessoa com busca (usuários cadastrados + diretório Microsoft 365).
export default function PeoplePicker({ label, value, onChange, users = [], role, areaId, exclude = [], optional = false, placeholder = "Digite nome ou e-mail" }) {
  const id = useId();
  const [selected, setSelected] = useState(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);
  const excludeKey = exclude.map(String).join(",");

  useEffect(() => {
    if (!value) {
      setSelected(null);
      return;
    }
    setSelected((cur) => {
      if (cur && String(cur.localId) === String(value)) return cur;
      const u = users.find((x) => String(x.id) === String(value));
      return u ? { localId: u.id, displayName: u.display_name, upn: u.upn } : cur;
    });
  }, [value, users]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const r = await api.searchPeople({ q, role, areaId });
        const ex = new Set(excludeKey ? excludeKey.split(",") : []);
        if (!cancelled) {
          setResults(r.results.filter((p) => !p.localId || !ex.has(String(p.localId))));
          setActive(0);
        }
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, open, role, areaId, excludeKey]);

  const startSearch = () => {
    setOpen(true);
    setQ("");
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  async function pick(p) {
    setError(null);
    try {
      let localId = p.localId;
      if (!localId) {
        setLoading(true);
        localId = (await api.ensureUser(p.entraId)).id;
      }
      setSelected({ ...p, localId });
      onChange(localId);
      setOpen(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function onKeyDown(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    if (e.key === "Enter" && results[active]) { e.preventDefault(); pick(results[active]); }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
  }

  return (
    <div className="people">
      <label htmlFor={id}>{label}</label>
      {open ? (
        <div className="people-search">
          <input
            id={id}
            ref={inputRef}
            value={q}
            placeholder={role === "GESTOR" ? "Gestores desta área" : placeholder}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => setTimeout(() => setOpen(false), 200)}
          />
          <ul id={`${id}-list`} role="listbox" className="people-list">
            {loading && <li className="muted">Buscando…</li>}
            {!loading && results.length === 0 && (
              <li className="muted">{q.length < 2 && role !== "GESTOR" ? "Digite ao menos 2 letras para buscar no Microsoft 365" : "Nenhuma pessoa encontrada"}</li>
            )}
            {!loading &&
              results.map((p, i) => (
                <li
                  key={p.localId || p.entraId}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? "active" : ""}
                  onMouseDown={(e) => { e.preventDefault(); pick(p); }}
                  onMouseEnter={() => setActive(i)}
                >
                  <span className="avatar" aria-hidden="true">{initials(p.displayName)}</span>
                  <span className="person-text">
                    <b>{p.displayName}</b>
                    <small>{[p.jobTitle, p.department, p.upn].filter(Boolean).join(" · ")}</small>
                  </span>
                  <span className={`chip ${p.source === "MS365" ? "info" : ""}`}>{p.source === "MS365" ? "MS365" : "Cadastrado"}</span>
                </li>
              ))}
          </ul>
        </div>
      ) : (
        <div className="people-value">
          {selected ? (
            <span className="person">
              <span className="avatar" aria-hidden="true">{initials(selected.displayName)}</span>
              <span>
                <b>{selected.displayName}</b>
                <small>{[selected.jobTitle, selected.upn].filter(Boolean).join(" · ")}</small>
              </span>
            </span>
          ) : (
            <span className="muted">{optional ? "— opcional —" : "Ninguém selecionado"}</span>
          )}
          <button type="button" id={id} className="btn sm" onClick={startSearch}>{selected ? "Trocar" : "Buscar pessoa"}</button>
          {optional && selected && (
            <button type="button" className="btn-ghost sm" onClick={() => { setSelected(null); onChange(""); }}>Remover</button>
          )}
        </div>
      )}
      {error && <small className="danger">{error}</small>}
    </div>
  );
}
