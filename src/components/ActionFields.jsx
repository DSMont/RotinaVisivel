import Field from "./Field.jsx";

// Campos de uma ação, na ordem das colunas da lista (schema.acao).
export const acaoVazia = (prazo) => ({ descricao: "", tipo: "", responsavel: null, prazo: prazo || "", setor: "", linhaImpl: "" });

// Valores da tela -> corpo esperado pelo servidor.
export const acaoParaApi = (v) => ({
  descricao: v.descricao,
  tipo: v.tipo,
  setor: v.setor,
  linhaImpl: v.linhaImpl,
  prazo: v.prazo,
  responsavelId: v.responsavel && typeof v.responsavel === "object" ? v.responsavel.id : null,
  responsavelNome: v.responsavel && typeof v.responsavel === "object" ? v.responsavel.nome : v.responsavel,
});

// Pronta para gravar? (descrição, prazo e responsável são cobrados pelo servidor também)
export const acaoCompleta = (schema, v) =>
  String(v.descricao || "").trim().length >= 5 &&
  schema.acao.every((f) => !(f.obrigatorio || ["prazo", "responsavel"].includes(f.papel)) || (v[f.papel] !== "" && v[f.papel] != null));

export default function ActionFields({ schema, value, onChange }) {
  const set = (papel, x) => onChange({ ...value, [papel]: x });
  return (
    <div className="grid-3">
      {schema.acao.map((f) => (
        <Field
          key={f.papel}
          f={f}
          className={f.papel === "descricao" ? "span-3" : ""}
          required={f.obrigatorio || ["descricao", "prazo", "responsavel"].includes(f.papel)}
          value={value[f.papel]}
          onChange={(x) => set(f.papel, x)}
        />
      ))}
    </div>
  );
}
