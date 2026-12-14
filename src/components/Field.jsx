import { useId } from "react";
import PeoplePicker from "./PeoplePicker.jsx";
import { todayStr } from "../labels.js";

// Campo de formulário montado a partir de uma coluna da lista (schema vindo do servidor).
// f: { interno, titulo, tipo: choice|multi|texto|textarea|html|date|pessoa|bool, opcoes, sugestoes, obrigatorio }
export default function Field({ f, value, onChange, className = "", required }) {
  const id = useId();
  const obrig = required ?? f.obrigatorio;
  const titulo = (
    <span>
      {f.titulo}
      {obrig && <span className="danger" aria-hidden="true"> *</span>}
    </span>
  );

  if (f.tipo === "pessoa") return <div className={className}><PeoplePicker label={titulo} value={value || null} onChange={onChange} /></div>;

  if (f.tipo === "choice")
    return (
      <label className={className}>
        {titulo}
        <select value={value || ""} onChange={(e) => onChange(e.target.value)} required={obrig}>
          <option value="">— escolha —</option>
          {f.opcoes.map((o) => (<option key={o} value={o}>{o}</option>))}
        </select>
      </label>
    );

  if (f.tipo === "multi" && f.opcoes) {
    const sel = new Set(value || []);
    return (
      <fieldset className={`multi ${className}`}>
        <legend>{titulo}</legend>
        {f.opcoes.map((o) => (
          <label key={o} className="check">
            <input type="checkbox" checked={sel.has(o)} onChange={(e) => onChange(e.target.checked ? [...sel, o] : [...sel].filter((x) => x !== o))} /> {o}
          </label>
        ))}
      </fieldset>
    );
  }

  if (f.tipo === "date")
    return (
      <label className={className}>
        {titulo}
        <input type="date" min={todayStr()} value={value || ""} onChange={(e) => onChange(e.target.value)} required={obrig} />
      </label>
    );

  if (f.tipo === "bool")
    return (
      <label className={`check ${className}`}>
        <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {titulo}
      </label>
    );

  if (f.tipo === "textarea" || f.tipo === "html")
    return (
      <label className={className}>
        {titulo}
        <textarea rows={3} value={value || ""} onChange={(e) => onChange(e.target.value)} required={obrig} />
      </label>
    );

  return (
    <label className={className}>
      {titulo}
      <input list={f.sugestoes?.length ? id : undefined} value={value || ""} onChange={(e) => onChange(e.target.value)} required={obrig} />
      {f.sugestoes?.length > 0 && (
        <datalist id={id}>
          {f.sugestoes.map((s) => (<option key={s} value={s} />))}
        </datalist>
      )}
    </label>
  );
}
