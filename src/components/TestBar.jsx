import { useState } from "react";
import { fmtDate } from "../labels.js";

const SCRIPT = [
  ["Ciclo completo", 'Abra "Erros de separação na expedição" (Aguardando eficácia). Como Ana, registre a verificação: valor 98, evidência e padronização. O plano vai para Concluído eficaz.'],
  ["Meta não atingida", 'No mesmo tipo de plano, informe um valor que não atinge a meta: a opção "Eficaz" fica bloqueada e só é possível marcar "Ineficaz", o que reabre o plano no ciclo PDCA 2.'],
  ["Segregação de funções", "Troque o usuário para o responsável pelo plano (ex.: Eva na expedição): o formulário de verificação não aparece."],
  ["Janela de observação", 'O plano de turnover (RH) só pode ser julgado após 90 dias. Use "+30 dias" três vezes e tente de novo como Ana.'],
  ["Conclusão ≠ eficácia", 'Na visão "Ações", clique na ação pendente do "Rebarba em suporte 4471", entre como Carla e conclua com evidência: o plano vai para Aguardando eficácia, não para concluído.'],
  ["Novo plano", "Crie um plano do tipo Problema: o modal exige causa (5 Porquês/Ishikawa), ações 5W2H e critério de eficácia com verificador diferente do responsável."],
  ["Escalada", "Avance o relógio: planos atrasados sobem para N2 (3 dias) e N3 (10 dias) e aparecem em vermelho."],
  ["Acesso por área", "Entre como Diego (RH): ele só vê planos do RH e do Financeiro."],
  ["Trilha imutável", 'Clique em "Verificar trilha" (como Ana), depois em "Simular adulteração" e verifique de novo: o registro alterado é apontado.'],
];

export default function TestBar({ tools, onChanged }) {
  const [msg, setMsg] = useState(null);
  const [, force] = useState(0);
  const run = (fn) => {
    try {
      setMsg(fn());
      force((x) => x + 1);
      onChanged();
    } catch (e) {
      setMsg(`✘ ${e.message}`);
    }
  };
  const offset = tools.clockOffset();
  return (
    <section className="testbar" aria-label="Ferramentas de teste">
      <div className="testbar-row">
        <b>Modo demonstração</b>
        <span>
          Os dados ficam só neste navegador. Data simulada: <strong>{fmtDate(tools.simulatedToday())}</strong>
          {offset ? ` (+${offset} dias)` : ""}
        </span>
        <span className="testbar-group">
          {[1, 7, 30, 90].map((d) => (
            <button key={d} className="btn sm" onClick={() => run(() => `Relógio avançado: hoje é ${fmtDate(tools.advanceClock(d))}`)}>
              +{d} {d === 1 ? "dia" : "dias"}
            </button>
          ))}
        </span>
        <span className="testbar-group">
          <button
            className="btn sm"
            onClick={() =>
              run(() => {
                const r = tools.verifyChain();
                return r.valid ? `✔ Trilha íntegra: ${r.checked} registros conferidos` : `✘ Trilha adulterada no registro #${r.brokenAtId}: ${r.reason}`;
              })
            }
          >
            Verificar trilha
          </button>
          <button className="btn sm" onClick={() => run(() => `Registro #${tools.tamperAudit()} alterado por fora do sistema. Agora clique em "Verificar trilha".`)}>
            Simular adulteração
          </button>
          <button className="btn sm danger" onClick={() => run(() => (tools.reset(), "Dados de exemplo restaurados."))}>Restaurar dados</button>
        </span>
      </div>
      {msg && <p className="testbar-msg" role="status">{msg}</p>}
      <details>
        <summary>Roteiro de testes sugerido</summary>
        <ol>
          {SCRIPT.map(([t, d]) => (<li key={t}><b>{t}:</b> {d}</li>))}
        </ol>
      </details>
    </section>
  );
}
