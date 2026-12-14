import { useMemo, useState, useEffect } from "react";

// Tabela com ordenação por coluna e paginação — aguenta centenas de linhas.
// columns: [{ key, label, sort?: (row) => valor, render: (row) => nó, className? }]
export default function DataTable({ rows, columns, rowKey, onRowClick, selectedKey, rowClassName, initialSort, pageSize = 25, empty = "Nada encontrado." }) {
  const [sort, setSort] = useState(initialSort || { key: columns[0].key, dir: 1 });
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort.key);
    const val = col?.sort || ((r) => r[sort.key]);
    return [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
    });
  }, [rows, columns, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  useEffect(() => {
    if (page > pages - 1) setPage(0);
  }, [pages, page]);
  const visible = sorted.slice(page * pageSize, page * pageSize + pageSize);

  return (
    <div className="panel table-wrap">
      <div className="table-rolagem">
      <table className="table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                className={c.noSort ? "" : "sortable"}
                aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}
                onClick={c.noSort ? undefined : () => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : 1 }))}
              >
                {c.label}
                {sort.key === c.key ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((r) => {
            const k = rowKey(r);
            return (
              <tr
                key={k}
                tabIndex={0}
                className={`clickable ${selectedKey === k ? "selected" : ""} ${rowClassName ? rowClassName(r) : ""}`}
                onClick={() => onRowClick(r)}
                onKeyDown={(e) => e.key === "Enter" && onRowClick(r)}
              >
                {columns.map((c) => (
                  <td key={c.key} className={c.className}>{c.render ? c.render(r) : r[c.key]}</td>
                ))}
              </tr>
            );
          })}
          {sorted.length === 0 && (
            <tr><td colSpan={columns.length} className="muted">{empty}</td></tr>
          )}
        </tbody>
      </table>
      </div>
      {sorted.length > pageSize && (
        <div className="pager">
          <span className="muted">
            {page * pageSize + 1}–{Math.min(sorted.length, (page + 1) * pageSize)} de {sorted.length}
          </span>
          <button className="btn sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>‹ Anterior</button>
          <button className="btn sm" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Próxima ›</button>
        </div>
      )}
    </div>
  );
}
