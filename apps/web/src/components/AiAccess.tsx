import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import {
  DEFAULT_SCOPE,
  EXPIRIES,
  EXPIRY_KEY,
  SCOPES,
  TOKEN_NAME_MAX,
  activityDetail,
  configSnippet,
  mcpUrl,
  type ActivityDto,
  type Expiry,
  type Scope,
  type TokenDto,
} from "../lib/ai.ts";
import { post } from "../lib/client.ts";
import { formatBytes, formatDate, formatDateTime } from "../lib/format.ts";
import { classify, messageFor } from "../lib/outcome.ts";
import { reauthHeaders } from "../lib/ops.ts";
import { reauthStep } from "../lib/reauth.ts";
import ConfirmDialog from "./ConfirmDialog.tsx";
import CopyField from "./CopyField.tsx";
import { Sheet } from "./Sheet.tsx";
import { Button, Field, Icon, IconBtn, Notice, Pill, SwitchRow, type T } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  /** Das Konto hat ein Passwort (sonst entfällt das Feld im Dialog, die API verlangt dann eine frische Anmeldung). */
  hasPassword: boolean;
  /** Ursprung der Instanz (APP_URL), daraus entsteht die Adresse des MCP-Servers. */
  origin: string;
  initialEnabled: boolean;
};

type Created = TokenDto & { token: string };

const toLogin = (locale: string) => location.assign(`/login?lang=${locale}&status=expired`);

const SCOPE_PILL = {
  read: { icon: "eye", kind: undefined, label: "ai.permRead" },
  draft: { icon: "pencil", kind: "acc", label: "ai.permDraft" },
  publish: { icon: "worldUpload", kind: "bad", label: "ai.permPublish" },
} as const;
const STATE_PILL = {
  active: { icon: "circleCheck", kind: "ok", label: "ai.stActive" },
  expired: { icon: "hourglass", kind: "warn", label: "ai.stExpired" },
  revoked: { icon: "circleX", kind: "bad", label: "ai.stRevoked" },
} as const;

/** Liste mit Symbol vor jeder Zeile (Texte nur über t). */
function Bullets({
  icon,
  items,
}: {
  icon: "check" | "info" | "eye" | "pencil" | "circleX";
  items: ReactNode[];
}) {
  return (
    <ul className="bullets">
      {items.map((x, i) => (
        <li key={i}>
          <Icon name={icon} size={16} />
          <span>{x}</span>
        </li>
      ))}
    </ul>
  );
}

function Group({
  t,
  title,
  icon,
  items,
}: {
  t: T;
  title: Key;
  icon: "eye" | "pencil" | "worldUpload" | "circleX";
  items: Key[];
}) {
  return (
    <div className="allowed-g">
      <h3 className="grp-t">{t(title)}</h3>
      <ul className="bullets">
        {items.map((k) => (
          <li key={k}>
            <Icon name={icon} size={16} />
            <span>{t(k)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Read-only-Liste "Was erlaubt ist": gilt auch bei ausgeschaltetem Zugang. */
function Allowed({ t }: { t: T }) {
  return (
    <section className="panel stack4" aria-labelledby="ai-allowed">
      <div>
        <h2 className="panel-h" id="ai-allowed">
          {t("ai.allowedTitle")}
        </h2>
        <p className="help">{t("ai.allowedIntro")}</p>
      </div>
      <div className="allowed">
        <Group
          t={t}
          title="ai.readGroup"
          icon="eye"
          items={["ai.readPosts", "ai.readNotes", "ai.readCols", "ai.readStats", "ai.readProfile"]}
        />
        <Group
          t={t}
          title="ai.draftGroup"
          icon="pencil"
          items={["ai.dUpload", "ai.dBadge", "ai.dOwn"]}
        />
        <Group
          t={t}
          title="ai.writeGroup"
          icon="worldUpload"
          items={["ai.wNote", "ai.wMeta", "ai.wCols", "ai.wTrash"]}
        />
        <Group
          t={t}
          title="ai.deniedGroup"
          icon="circleX"
          items={["ai.d1", "ai.d2", "ai.d3", "ai.d4"]}
        />
      </div>
    </section>
  );
}

/** Neuer Schlüssel: Formular, danach die einmalige Anzeige des Klartexts (nur im Zustand dieses Sheets, nie im Speicher der Seite). */
function NewKey({
  t,
  locale,
  csrf,
  hasPassword,
  onCreated,
  onClose,
}: {
  t: T;
  locale: Locale;
  csrf: string;
  hasPassword: boolean;
  onCreated: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [scope, setScope] = useState<Scope>(DEFAULT_SCOPE);
  const [expiry, setExpiry] = useState<Expiry>(90);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: Key; text?: string; expired?: boolean } | null>(
    null,
  );
  const [once, setOnce] = useState<Created | null>(null);
  const onceTitle = useRef<HTMLDivElement>(null);

  useEffect(() => onceTitle.current?.focus(), [once]);

  const ready = name.trim() !== "" && (!hasPassword || password !== "");

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    const pw = password;
    setPassword(""); // nie länger als nötig im Speicher
    const r = await post<Created>(
      "/api/settings/ai/tokens",
      { name: name.trim(), scope, expiresInDays: expiry },
      csrf,
      "POST",
      { headers: reauthHeaders(pw) },
    );
    setBusy(false);
    if (r.status === 401) return toLogin(locale);
    if (r.status === 201 && typeof r.data.token === "string") {
      setOnce(r.data);
      return onCreated();
    }
    const step = reauthStep(r, pw);
    if (step.kind === "wrong") return setError({ field: "reauth.wrong" });
    if (step.kind === "need") return setError({ expired: true });
    if (r.status === 409) return setError({ text: t("ai.tooMany") });
    setError({
      text: ["limited", "busy", "network", "csrf"].includes(classify(r))
        ? messageFor(t, r)
        : t("ai.actionError"),
    });
  }

  return once ? (
    <OnceView t={t} locale={locale} created={once} onClose={onClose} titleRef={onceTitle} />
  ) : (
    <form className="stack4" onSubmit={submit} noValidate>
      <Field
        t={t}
        id="ai-name"
        label={t("ai.fName")}
        help={t("ai.fNameHelp")}
        value={name}
        readOnly={busy}
        onChange={(v) => setName(v.slice(0, TOKEN_NAME_MAX))}
      />
      <fieldset className="choices-set">
        <legend>{t("ai.fPerm")}</legend>
        <div className="choices one">
          {SCOPES.map(([id, icon, label, help]) => (
            <label key={id} className={`choice${id === "publish" ? " warn" : ""}`}>
              <input
                type="radio"
                name="ai-scope"
                value={id}
                checked={scope === id}
                onChange={() => setScope(id)}
              />
              <Icon name={icon} size={24} />
              <b>
                {t(label)}
                {id === DEFAULT_SCOPE && <span className="tag"> {t("ai.recommended")}</span>}
              </b>
              <small>{t(help)}</small>
            </label>
          ))}
        </div>
        {scope === "publish" && <Notice kind="danger">{t("ai.permPublishWarn")}</Notice>}
      </fieldset>
      <fieldset className="choices-set">
        <legend>{t("ai.fExpiry")}</legend>
        <div className="segment seg-radio">
          {EXPIRIES.map((d) => (
            <label key={String(d)}>
              <input
                type="radio"
                name="ai-expiry"
                checked={expiry === d}
                onChange={() => setExpiry(d)}
              />
              <span>{d === null ? t("ai.expNever") : t(EXPIRY_KEY[String(d)]!)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {hasPassword && (
        <Field
          t={t}
          id="ai-password"
          type="password"
          label={t("ai.fPassword")}
          help={t("ai.fPasswordHelp")}
          autoComplete="current-password"
          value={password}
          readOnly={busy}
          error={error?.field}
          onChange={(v) => {
            setPassword(v);
            if (error?.field) setError(null);
          }}
        />
      )}
      {error?.expired && (
        <Notice kind="danger">
          <p>{t("reauth.expiredBody")}</p>
          <a href={`/login?lang=${locale}&next=${encodeURIComponent("/admin/settings?tab=ai")}`}>
            {t("reauth.signInAgain")}
          </a>
        </Notice>
      )}
      {error?.text && <Notice kind="danger">{error.text}</Notice>}
      <Button
        type="submit"
        busy={busy}
        busyLabel={t("ai.creating")}
        aria-disabled={!ready || undefined}
      >
        {t("ai.create")}
      </Button>
    </form>
  );
}

export default function AiAccess({ locale, csrf, hasPassword, origin, initialEnabled }: Props) {
  const t: T = createT(locale);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [toggling, setToggling] = useState(false);
  const [note, setNote] = useState<{
    kind: "success" | "danger";
    text: string;
    off?: boolean;
  } | null>(null);
  const [tokens, setTokens] = useState<TokenDto[] | null>(null);
  const [activity, setActivity] = useState<ActivityDto[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revoke, setRevoke] = useState<TokenDto | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const url = mcpUrl(origin);
  const snippet = configSnippet(url);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      post<{ items: TokenDto[] }>("/api/settings/ai/tokens", undefined, undefined, "GET"),
      post<{ items: ActivityDto[] }>("/api/settings/ai/activity", undefined, undefined, "GET"),
    ]);
    if (a.status === 401 || b.status === 401) return toLogin(locale);
    if (a.status !== 200 || b.status !== 200) return setLoadFailed(true);
    setLoadFailed(false);
    setTokens(a.data.items);
    setActivity(b.data.items);
  }, [locale]);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  async function toggle(on: boolean) {
    setToggling(true);
    setNote(null);
    const r = await post<{ enabled: boolean }>("/api/settings/ai", { enabled: on }, csrf, "PATCH");
    setToggling(false);
    if (r.status === 401) return toLogin(locale);
    if (r.status !== 200) return setNote({ kind: "danger", text: messageFor(t, r) });
    setEnabled(r.data.enabled);
    setNote(
      r.data.enabled
        ? { kind: "success", text: t("ai.enabled") }
        : { kind: "danger", text: t("ai.disabled"), off: true },
    );
  }

  async function doRevoke() {
    if (!revoke) return;
    setRevoking(true);
    setRevokeError(null);
    const r = await post(
      `/api/settings/ai/tokens/${encodeURIComponent(revoke.id)}`,
      undefined,
      csrf,
      "DELETE",
    );
    setRevoking(false);
    if (r.status === 401) return toLogin(locale);
    if (r.status !== 204) return setRevokeError(t("ai.actionError"));
    setRevoke(null);
    setNote({ kind: "success", text: t("ai.revoked") });
    void load();
  }

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  }

  const size = (n: number) => formatBytes(n, locale);
  const hasExpired = tokens?.some((k) => k.status === "expired") ?? false;
  const ask = (k: TokenDto) => (setRevokeError(null), setRevoke(k));

  return (
    <div className="stack4">
      <section className="panel stack4" aria-labelledby="ai-title">
        <h2 className="panel-h" id="ai-title">
          <Icon name="robot" size={24} /> {t("ai.title")}
        </h2>
        <div className="setbox">
          <SwitchRow
            id="ai-main"
            icon="robot"
            label={t("ai.switchLabel")}
            help={t("ai.switchHelp")}
            checked={enabled}
            disabled={toggling}
            onChange={(on) => void toggle(on)}
          />
        </div>
        <div aria-live="polite">
          {note && (
            <Notice kind={note.kind} icon={note.off ? "power" : undefined}>
              {note.text}
            </Notice>
          )}
        </div>
        {!enabled && <Notice kind="info">{t("ai.offNote")}</Notice>}
        <h3 className="grp-t">{t("ai.whatTitle")}</h3>
        <Bullets icon="check" items={[t("ai.what1"), t("ai.what2"), t("ai.what3")]} />
      </section>

      {enabled && (
        <>
          <section className="panel stack4" aria-labelledby="ai-server">
            <h2 className="panel-h" id="ai-server">
              {t("ai.serverTitle")}
            </h2>
            <CopyField
              locale={locale}
              label={t("ai.serverLabel")}
              value={url}
              copyLabel={t("share.copy")}
              copyAria={`${t("share.copy")}: ${t("ai.serverLabel")}`}
            />
            <h3 className="grp-t">{t("ai.howTitle")}</h3>
            <p className="help">{t("ai.howIntro")}</p>
            <pre className="code" tabIndex={0} aria-label={t("ai.snippetLabel")}>
              {snippet}
            </pre>
            <div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void copySnippet()}
              >
                <Icon name="copy" size={20} />
                {t("ai.copyCode")}
              </button>
            </div>
            <p className="help" aria-live="polite">
              {copied === "ok" && t("ai.copied")}
              {copied === "fail" && t("share.copyFailed")}
            </p>
          </section>

          <section className="panel stack4" aria-labelledby="ai-upload">
            <h2 className="panel-h" id="ai-upload">
              <Icon name="cloud" size={24} /> {t("ai.uploadTitle")}
            </h2>
            <Bullets
              icon="info"
              items={[
                t("ai.uploadSmall"),
                t("ai.uploadLarge"),
                t("ai.uploadCheck"),
                t("ai.uploadLimit"),
                t("ai.uploadSpace"),
              ]}
            />
          </section>

          <section className="panel stack4" aria-labelledby="ai-keys">
            <div className="panel-head">
              <h2 id="ai-keys">{t("ai.keysTitle")}</h2>
              <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
                <Icon name="add" size={20} />
                {t("ai.newKey")}
              </button>
            </div>
            <p className="help">{t("ai.rateInfo")}</p>
            {loadFailed && (
              <Notice kind="danger">
                <p>{t("ai.loadError")}</p>
                <button type="button" className="btn btn-secondary" onClick={() => void load()}>
                  {t("app.retry")}
                </button>
              </Notice>
            )}
            {hasExpired && <Notice kind="warning">{t("ai.expiredNote")}</Notice>}
            {tokens && tokens.length === 0 && (
              <div className="empty">
                <Icon name="key" size={24} />
                <h3>{t("ai.keysEmptyTitle")}</h3>
                <p>{t("ai.keysEmptyBody")}</p>
              </div>
            )}
            {tokens && tokens.length > 0 && (
              <>
                <div className="tbl-wrap only-tbl">
                  <table className="tbl">
                    <caption className="visually-hidden">{t("ai.keysTitle")}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("ai.colName")}</th>
                        <th scope="col">{t("ai.colPerm")}</th>
                        <th scope="col">{t("ai.colCreated")}</th>
                        <th scope="col">{t("ai.colUsed")}</th>
                        <th scope="col">{t("ai.colExpires")}</th>
                        <th scope="col">{t("ai.colState")}</th>
                        <th scope="col" className="r">
                          {t("media.colActions")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {tokens.map((k) => {
                        return (
                          <tr key={k.id}>
                            <td className="t">
                              <b>{k.name}</b>
                              <span className="m num">{t("ai.keyEnd", { last: k.last4 })}</span>
                            </td>
                            <td>
                              <ScopePill t={t} scope={k.scope} />
                            </td>
                            <td className="num">
                              <time dateTime={k.createdAt}>{formatDate(k.createdAt, locale)}</time>
                            </td>
                            <td className="num">
                              <When t={t} locale={locale} iso={k.lastUsedAt} empty="ai.neverUsed" />
                            </td>
                            <td className="num">
                              <When t={t} locale={locale} iso={k.expiresAt} empty="ai.never" />
                            </td>
                            <td>
                              <StatePill t={t} status={k.status} />
                            </td>
                            <td className="a r">
                              <div className="rowacts">
                                <RevokeBtn t={t} k={k} onAsk={ask} />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <ul className="keycards only-list" aria-label={t("ai.keysTitle")}>
                  {tokens.map((k) => (
                    <li key={k.id}>
                      <div className="kc-top">
                        <div>
                          <b>{k.name}</b>
                          <span className="m num">{t("ai.keyEnd", { last: k.last4 })}</span>
                        </div>
                        <div className="rowacts">
                          <RevokeBtn t={t} k={k} onAsk={ask} />
                        </div>
                      </div>
                      <div className="pillrow">
                        <ScopePill t={t} scope={k.scope} />
                        <StatePill t={t} status={k.status} />
                      </div>
                      <dl className="kv">
                        <div>
                          <dt>{t("ai.colCreated")}</dt>
                          <dd className="num">{formatDate(k.createdAt, locale)}</dd>
                        </div>
                        <div>
                          <dt>{t("ai.colUsed")}</dt>
                          <dd className="num">
                            <When t={t} locale={locale} iso={k.lastUsedAt} empty="ai.neverUsed" />
                          </dd>
                        </div>
                        <div>
                          <dt>{t("ai.colExpires")}</dt>
                          <dd className="num">
                            <When t={t} locale={locale} iso={k.expiresAt} empty="ai.never" />
                          </dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </>
      )}

      <Allowed t={t} />

      {enabled && (
        <section className="panel stack4" aria-labelledby="ai-log">
          <div>
            <h2 className="panel-h" id="ai-log">
              {t("ai.logTitle")}
            </h2>
            <p className="help">{t("ai.logIntro")}</p>
          </div>
          {activity && activity.length === 0 && <p className="help">{t("ai.logEmpty")}</p>}
          {activity && activity.length > 0 && (
            <>
              <div className="tbl-wrap only-tbl">
                <table className="tbl">
                  <caption className="visually-hidden">{t("ai.logTitle")}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t("ai.colTime")}</th>
                      <th scope="col">{t("ai.colName")}</th>
                      <th scope="col">{t("ai.colTool")}</th>
                      <th scope="col">{t("ai.colDetail")}</th>
                      <th scope="col">{t("ai.colResult")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activity.map((a) => (
                      <tr key={a.id}>
                        <td className="num nowrap">
                          <time dateTime={a.at}>{formatDateTime(a.at, locale)}</time>
                        </td>
                        <td>{a.tokenName}</td>
                        <td>
                          <code className="tool">{a.tool}</code>
                        </td>
                        <td>
                          <Detail t={t} a={a} size={size} />
                        </td>
                        <td>
                          <ResultPill t={t} result={a.result} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="keycards only-list" aria-label={t("ai.logTitle")}>
                {activity.map((a) => (
                  <li key={a.id}>
                    <div className="kc-top">
                      <code className="tool">{a.tool}</code>
                      <ResultPill t={t} result={a.result} />
                    </div>
                    <span className="m num">
                      <time dateTime={a.at}>{formatDateTime(a.at, locale)}</time>
                      {" · "}
                      {a.tokenName}
                    </span>
                    <span className="m">
                      <Detail t={t} a={a} size={size} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {creating && (
        <Sheet locale={locale} title={t("ai.newTitle")} wide onClose={() => setCreating(false)}>
          <NewKey
            t={t}
            locale={locale}
            csrf={csrf}
            hasPassword={hasPassword}
            onCreated={() => void load()}
            onClose={() => setCreating(false)}
          />
        </Sheet>
      )}
      <ConfirmDialog
        open={revoke !== null}
        title={t("ai.revokeTitle")}
        body={revoke ? t("ai.revokeBody", { name: revoke.name }) : ""}
        confirmLabel={t("ai.revokeConfirm")}
        cancelLabel={t("ai.cancel")}
        busyLabel={t("ai.revoke")}
        busy={revoking}
        error={revokeError}
        onCancel={() => setRevoke(null)}
        onConfirm={() => void doRevoke()}
      />
    </div>
  );
}

function ResultPill({ t, result }: { t: T; result: ActivityDto["result"] }) {
  return result === "ok" ? (
    <Pill kind="ok" icon="circleCheck">
      {t("ai.resOk")}
    </Pill>
  ) : (
    <Pill kind="bad" icon="circleX">
      {t(result === "denied" ? "ai.resDenied" : "ai.resError")}
    </Pill>
  );
}

function Detail({ t, a, size }: { t: T; a: ActivityDto; size: (n: number) => string }) {
  const d = activityDetail(a);
  const parts: ReactNode[] = [];
  if (d.upload) {
    const type = d.upload.type.includes(".") ? t(d.upload.type as Key) : d.upload.type;
    parts.push(t("ai.detailUpload", { type, size: size(d.upload.bytes) }));
  }
  if (d.reason) parts.push(d.known ? t(d.reason as Key) : <code className="tool">{d.reason}</code>);
  return (
    <>
      {parts.length === 0 && <span className="muted">{t("ai.noDetail")}</span>}
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && ", "}
          {p}
        </span>
      ))}
    </>
  );
}

function ScopePill({ t, scope }: { t: T; scope: Scope }) {
  const p = SCOPE_PILL[scope];
  return (
    <Pill kind={p.kind} icon={p.icon}>
      {t(p.label)}
    </Pill>
  );
}

function StatePill({ t, status }: { t: T; status: TokenDto["status"] }) {
  const s = STATE_PILL[status];
  return (
    <Pill kind={s.kind} icon={s.icon}>
      {t(s.label)}
    </Pill>
  );
}

/** Widerrufen nur bei aktiven Schlüsseln; sonst bleibt der Platz leer, damit die Spalte nicht springt. */
function RevokeBtn({ t, k, onAsk }: { t: T; k: TokenDto; onAsk: (k: TokenDto) => void }) {
  return k.status === "active" ? (
    <IconBtn
      icon="circleX"
      danger
      label={t("ai.revokeAria", { name: k.name })}
      onClick={() => onAsk(k)}
    />
  ) : (
    <span className="iconbtn-gap" aria-hidden="true" />
  );
}

function When({ t, locale, iso, empty }: { t: T; locale: Locale; iso: string | null; empty: Key }) {
  return iso ? <time dateTime={iso}>{formatDateTime(iso, locale)}</time> : <>{t(empty)}</>;
}

/** Der Klartext-Schlüssel, genau einmal: Warnung mit Fokus, schreibgeschütztes Feld mit Kopieren, "Fertig". */
function OnceView({
  t,
  locale,
  created,
  onClose,
  titleRef,
}: {
  t: T;
  locale: Locale;
  created: Created;
  onClose: () => void;
  titleRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="stack4">
      <div ref={titleRef} tabIndex={-1} className="say">
        <Notice kind="warning">{t("ai.onceWarn")}</Notice>
      </div>
      <CopyField
        locale={locale}
        label={t("ai.keyLabel")}
        value={created.token}
        copyLabel={t("ai.onceCopy")}
      />
      <button type="button" className="btn btn-secondary btn-block" onClick={onClose}>
        <Icon name="check" size={20} />
        {t("ai.onceDone")}
      </button>
    </div>
  );
}
