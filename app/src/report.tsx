// "Reportar un problema": shows what a new GitHub issue starts with, already cleaned of personal
// data by the app's Rust side (report.rs), and opens it in the user's browser. The app sends
// nothing: the person reviews the issue and submits it from their own account.

import { createResource, createSignal, Show } from "solid-js";
import * as api from "./api";

export interface Problem {
  /** The errors on screen, one per line; empty when nothing failed. */
  error: string;
  shader: api.ShaderRef | null;
}

const [problem, setProblem] = createSignal<Problem | null>(null);
export const reportProblem = setProblem;

export function ReportDialog() {
  const [report] = createResource(problem, (p) => api.prepareReport(p.error, p.shader));
  const [message, setMessage] = createSignal("");
  const close = () => {
    setProblem(null);
    setMessage("");
  };

  const open = async (form: "error" | "idea") => {
    const ready = report();
    if (!ready) return;
    try {
      await api.openReport(form, ready);
      setMessage("Listo, seguí en tu navegador. Si no se abrió nada, copiá los datos y entrá a github.com/lobinuxsoft/nanduti/issues.");
    } catch (e) {
      setMessage(`No se abrió GitHub: ${e}. Los datos los podés copiar de acá.`);
    }
  };

  const copy = async () => {
    const ready = report();
    if (!ready) return;
    const parts = [["Error", ready.error], ["Shader", ready.shader], ["Sistema", ready.system]];
    try {
      await navigator.clipboard.writeText(parts.filter(([, text]) => text).map(([name, text]) => `${name}:\n${text}`).join("\n\n"));
      setMessage("Datos copiados.");
    } catch (e) {
      setMessage(`No pude copiar los datos: ${e}`);
    }
  };

  return (
    <Show when={problem()}>
      <div class="about-backdrop" onClick={close}>
        <section class="about report" role="dialog" aria-label="Reportar un problema" onClick={(e) => e.stopPropagation()}>
          <h2>Reportar un problema</h2>
          <p>
            Se abre GitHub en tu navegador con estos datos ya puestos. Ahí contás qué pasó y lo enviás vos, desde tu
            cuenta. Lo que envíes es público.
          </p>
          <Show when={report()} fallback={<p class="muted">Juntando los datos…</p>}>
            {(ready) => (
              <>
                <div class="data">
                  <Show when={ready().error}>
                    <h3>Error</h3>
                    <pre>{ready().error}</pre>
                  </Show>
                  <Show when={ready().shader}>
                    <h3>Shader</h3>
                    <pre>{ready().shader}</pre>
                  </Show>
                  <h3>Sistema</h3>
                  <pre>{ready().system}</pre>
                </div>
                <Show when={ready().cut}>
                  <p class="warning">
                    El error es largo y a GitHub llega solo el principio. Para mandarlo entero, copiá los datos y pegalos ahí.
                  </p>
                </Show>
              </>
            )}
          </Show>
          <div class="actions">
            <button class="primary" disabled={!report()} onClick={() => open("error")}>Abrir GitHub</button>
            <button disabled={!report()} onClick={copy}>Copiar los datos</button>
            <button disabled={!report()} onClick={() => open("idea")}>Proponer una idea</button>
            <button onClick={close}>Cerrar</button>
          </div>
          <p role="status" class="said">{message()}</p>
        </section>
      </div>
    </Show>
  );
}
