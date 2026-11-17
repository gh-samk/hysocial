import { useRef, useState } from "react";
import type { Key } from "@hysocial/i18n";
import { EMAIL_RE } from "./client.ts";

type Rule = (value: string, all: Record<string, string>) => Key | null;

export const rules = {
  required: ((v) => (v.trim() ? null : "errors.required")) as Rule,
  email: ((v) =>
    !v.trim() ? "errors.required" : EMAIL_RE.test(v.trim()) ? null : "errors.emailInvalid") as Rule,
  // Obergrenze wie newPassword im Server (apps/api/src/http.ts), sonst antwortet er mit einem allgemeinen 400.
  password: ((v) =>
    !v ? "errors.required" : v.length > 256 ? "errors.passwordLong" : null) as Rule,
  newPassword: ((v) =>
    !v
      ? "errors.required"
      : v.length < 12
        ? "errors.passwordShort"
        : v.length > 256
          ? "errors.passwordLong"
          : null) as Rule,
  confirm:
    (other: string): Rule =>
    (v, all) =>
      !v ? "errors.required" : v === all[other] ? null : "errors.passwordMismatch",
};

/** Behält nur Zusammenfassungs-Einträge, die mit den aktuellen Werten weiter ungültig sind. */
export function stillInvalid<N extends string>(
  summary: Partial<Record<N, Key>>,
  all: Record<N, string>,
  fieldRules: Partial<Record<N, Rule>>,
): Partial<Record<N, Key>> {
  const next: Partial<Record<N, Key>> = {};
  for (const n of Object.keys(summary) as N[]) {
    const e = fieldRules[n]?.(all[n], all);
    if (e) next[n] = e;
  }
  return next;
}

/** Fehler der genannten Felder (nur ungültige). */
export function collectErrors<N extends string>(
  names: N[],
  all: Record<N, string>,
  fieldRules: Partial<Record<N, Rule>>,
): Partial<Record<N, Key>> {
  const next: Partial<Record<N, Key>> = {};
  for (const n of names) {
    const e = fieldRules[n]?.(all[n], all);
    if (e) next[n] = e;
  }
  return next;
}

/** Zeilen der Fehlerzusammenfassung: ab zwei Fehlern, nur für Felder mit Label (sonst "undefined: …"). */
export function summaryEntries(
  errors: Record<string, Key | undefined>,
  labels: Record<string, string>,
): [id: string, label: string, key: Key][] {
  const list = Object.entries(errors).flatMap(([id, key]) =>
    key && labels[id] ? [[id, labels[id], key] as [string, string, Key]] : [],
  );
  return list.length < 2 ? [] : list;
}

/** Werte, Fehler (Validierung bei blur und beim Absenden), Fokus auf das erste ungültige Feld. */
export function useForm<N extends string>(
  initial: Record<N, string>,
  fieldRules: Partial<Record<N, Rule>>,
) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<N, Key>>>({});
  // Fehlerzusammenfassung entsteht nur beim Absenden (kein Springen beim Blur), schrumpft aber mit behobenen Feldern.
  const [summary, setSummary] = useState<Partial<Record<N, Key>>>({});
  const root = useRef<HTMLFormElement>(null);

  const check = (name: N, all = values) => fieldRules[name]?.(all[name], all) ?? null;

  const bind = (name: N) => ({
    id: name,
    value: values[name],
    error: errors[name],
    onChange: (v: string) => {
      const all = { ...values, [name]: v };
      setValues(all);
      setSummary((s) => stillInvalid(s, all, fieldRules));
    },
    onBlur: () => {
      setErrors((s) => ({ ...s, [name]: check(name) ?? undefined }));
      setSummary((s) => stillInvalid(s, values, fieldRules));
    },
  });

  /** true, wenn alles gültig ist; sonst Fehler setzen und erstes ungültiges Feld fokussieren. */
  const validate = (names: N[]): boolean => {
    const next = collectErrors(names, values, fieldRules);
    setErrors(next);
    setSummary(next);
    const first = names.find((n) => next[n]);
    if (first) root.current?.querySelector<HTMLElement>(`#${first}`)?.focus();
    return !first;
  };

  /** Zusammenfassung leeren, z. B. beim Phasenwechsel, damit keine Einträge unsichtbarer Felder bleiben. */
  const clearSummary = () => setSummary({});

  return { values, setValues, errors, setErrors, summary, clearSummary, bind, validate, root };
}
