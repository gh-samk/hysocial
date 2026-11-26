import { useRef, useState } from "react";
import { post } from "../lib/client.ts";
import { classify, waitMinutes } from "../lib/outcome.ts";
import { reauthHeaders, type ReauthAction } from "../lib/ops.ts";
import { Button, Icon, Notice, Say, type T } from "./ui.tsx";

type Phase = "idle" | "preparing" | "cancelled" | "started" | "busy" | "limited" | "error";

type Props = { t: T; csrf: string; guard: (p: ReauthAction) => void };

/** Nativer Download über einen Link: Fortschritt und Abbruch macht der Browser, nie fetch/Blob (GB-Dateien). */
function download(ticket: string) {
  const a = document.createElement("a");
  a.href = `/api/export/download?ticket=${encodeURIComponent(ticket)}`;
  a.download = "";
  document.body.append(a);
  a.click();
  a.remove();
}

export default function ExportPanel({ t, csrf, guard }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [minutes, setMinutes] = useState(1);
  const abort = useRef<AbortController | null>(null);
  const preparing = phase === "preparing";

  function start() {
    const ctrl = new AbortController();
    abort.current = ctrl;
    setPhase("preparing");
    guard({
      title: t("export.reauthTitle"),
      body: t("export.reauthBody"),
      action: (pw) =>
        post<{ ticket?: string }>("/api/export/ticket", undefined, csrf, "POST", {
          headers: reauthHeaders(pw),
          signal: ctrl.signal,
        }),
      cancel: () => setPhase("cancelled"),
      done: (r) => {
        if (ctrl.signal.aborted) return;
        const ticket = r.data.ticket;
        if (r.status === 200 && typeof ticket === "string") {
          download(ticket);
          return setPhase("started");
        }
        const o = classify(r);
        if (o === "unauthorized")
          return location.assign(`/login?lang=${document.documentElement.lang}&status=expired`);
        if (o === "busy") return setPhase("busy");
        if (o === "limited") {
          setMinutes(waitMinutes(r));
          return setPhase("limited");
        }
        setPhase("error");
      },
    });
  }

  return (
    <section id="export" aria-labelledby="export-title" className="panel s6 stack4">
      <h2 className="panel-h" id="export-title">
        {t("export.title")}
      </h2>
      <p>{t("export.intro")}</p>
      <ul className="check-list">
        <li>
          <Icon name="success" />
          <span>{t("export.includes")}</span>
        </li>
        {(["export.excludes", "export.passwordNote", "export.skippedNote"] as const).map((k) => (
          <li key={k}>
            <Icon name="minus" />
            <span>{t(k)}</span>
          </li>
        ))}
      </ul>
      <p className="help">{t("export.sizeUnknown")}</p>
      {phase === "cancelled" && <Notice kind="info">{t("export.cancelled")}</Notice>}
      {phase === "started" && (
        <Say kind="success">
          <p>{t("export.started")}</p>
          <p className="help">{t("export.startedHelp")}</p>
        </Say>
      )}
      {phase === "busy" && <Notice kind="warning">{t("export.busy")}</Notice>}
      {phase === "limited" && (
        <Notice kind="danger">
          {minutes === 1 ? t("errors.rateLimitedOne") : t("errors.rateLimited", { minutes })}
        </Notice>
      )}
      {phase === "error" && <Notice kind="danger">{t("export.error")}</Notice>}
      {preparing && (
        <p className="visually-hidden" role="status">
          {t("export.preparing")}
        </p>
      )}
      <div className="data-actions">
        <Button
          type="button"
          kind={phase === "started" ? "secondary" : "primary"}
          busy={preparing}
          busyLabel={t("export.preparing")}
          onClick={start}
        >
          {phase === "started"
            ? t("export.again")
            : phase === "error"
              ? t("app.retry")
              : t("export.start")}
        </Button>
        {preparing && (
          <Button
            type="button"
            kind="secondary"
            onClick={() => {
              abort.current?.abort();
              setPhase("cancelled");
            }}
          >
            {t("export.cancel")}
          </Button>
        )}
      </div>
    </section>
  );
}
