import { useEffect, useId, useRef, useState } from "react";
import { api } from "../api/index.js";
import { initials } from "../labels.js";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Escolha de pessoa com busca: pessoas do site do SharePoint (fluxo "pessoas") e quem já aparece na lista.
// Um e-mail que não está na lista pode ser cadastrado no site (fluxo "garantirPessoa").
// value / onChange: { id, nome, email } | null
export default function PeoplePicker({ label, value, onChange, optional = false, compact = false }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const r = await api.people(q);
        const extra = EMAIL.test(q.trim()) && !r.some((p) => p.email.toLowerCase() === q.trim().toLowerCase()) ? [{ novo: true, email: q.trim() }] : [];
        if (!cancelled) {
          setResults([...r, ...extra]);
          setActive(0);
        }
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, open]);

  const startSearch = () => {
    setOpen(true);
    setQ("");
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  async function pick(p) {
    setError(null);
    try {
      let pessoa = p;
      if (p.novo) {
        setLoading(true);
        pessoa = await api.ensurePerson(p.email);
      }
      onChange({ id: pessoa.id, nome: pessoa.nome, email: pessoa.email });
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
    <div className={`people ${compact ? "compact" : ""}`}>
      {label && <label htmlFor={id}>{label}</label>}
      {open ? (
        <div className="people-search">
          <input
            id={id}
            ref={inputRef}
            value={q}
            placeholder="Digite nome ou e-mail"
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
            {!loading && results.length === 0 && <li className="muted">Ninguém encontrado. Digite o e-mail completo para cadastrar.</li>}
            {!loading &&
              results.map((p, i) => (
                <li
                  key={p.novo ? `novo-${p.email}` : p.id}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? "active" : ""}
                  onMouseDown={(e) => { e.preventDefault(); pick(p); }}
                  onMouseEnter={() => setActive(i)}
                >
                  <span className="avatar" aria-hidden="true">{p.novo ? "+" : initials(p.nome)}</span>
                  <span className="person-text">
                    <b>{p.novo ? `Usar ${p.email}` : p.nome}</b>
                    <small>{p.novo ? "Cadastra a pessoa no site do SharePoint" : p.email}</small>
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ) : (
        <div className="people-value">
          {value ? (
            <span className="person">
              <span className="avatar" aria-hidden="true">{initials(value.nome)}</span>
              <span>
                <b>{value.nome}</b>
                {!compact && <small>{value.email}</small>}
              </span>
            </span>
          ) : (
            <span className="muted">{optional ? "— opcional —" : "Ninguém selecionado"}</span>
          )}
          <button type="button" id={id} className="btn sm" onClick={startSearch}>{value ? "Trocar" : "Buscar"}</button>
          {optional && value && (
            <button type="button" className="btn-ghost sm" onClick={() => onChange(null)}>Remover</button>
          )}
        </div>
      )}
      {error && <small className="danger">{error}</small>}
    </div>
  );
}
