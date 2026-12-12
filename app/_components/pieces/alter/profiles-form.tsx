"use client";

import { useState } from "react";
import { useLocalState } from "@/_hooks/use-local-state";
import {
  MeasurementProfile,
  PROFILES_KEY,
  STANDARD_MEASUREMENTS,
  addRecord,
  latestRecord,
  mergeProfiles,
  newProfile,
  parseProfiles,
  recordChanges,
  removeRecord,
  serializeProfiles,
} from "@/_lib/pieces";
import { PiecesT } from "../piece-text";
import {
  Field,
  NumberInput,
  buttonClass,
  cmFrom,
  cmTo,
  fmt,
  hintClass,
  inputClass,
  primaryClass,
} from "./ui";

export function useProfiles() {
  return useLocalState<MeasurementProfile[]>(
    PROFILES_KEY,
    parseProfiles,
    serializeProfiles,
  );
}

const MAIN = ["highBust", "bust", "waist", "hip"];

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Measurement profiles (SIZE-03): local only, dated, exportable on request. */
export default function ProfilesForm({
  t,
  unit,
}: {
  t: PiecesT;
  unit: "cm" | "in";
}) {
  const [profiles, setProfiles] = useProfiles();
  const [selId, setSelId] = useState<string>("");
  const [newName, setNewName] = useState("");
  const [date, setDate] = useState(today());
  const [vals, setVals] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const profile = profiles.find((p) => p.id === selId) ?? profiles[0];

  function save() {
    if (!profile) return;
    const cm: Record<string, number> = {};
    for (const [k, v] of Object.entries(vals))
      if (Number.isFinite(v) && v > 0) cm[k] = cmFrom(v, unit);
    const next = addRecord(profile, date, cm, note.trim() || undefined);
    if (!next) return setError("invalid");
    setError(null);
    setProfiles(profiles.map((p) => (p.id === profile.id ? next : p)));
    setVals({});
    setNote("");
  }

  function exportJson() {
    const blob = new Blob([serializeProfiles(profiles)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "measurement-profiles.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    const imported = parseProfiles(await file.text());
    if (imported.length === 0) return setError("importEmpty");
    setError(null);
    setProfiles(mergeProfiles(profiles, imported));
  }

  const keys = [
    ...MAIN,
    ...STANDARD_MEASUREMENTS.filter((k) => !MAIN.includes(k)),
  ];

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-bold">{t("sizing.profiles.private")}</p>
      <div className="flex gap-1">
        <input
          className={inputClass}
          placeholder={t("sizing.profiles.newName")}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            const p = newProfile(newName);
            setProfiles([...profiles, p]);
            setSelId(p.id);
            setNewName("");
          }}
        >
          {t("sizing.profiles.add")}
        </button>
      </div>
      {profile && (
        <>
          <Field label={t("sizing.profiles.person")}>
            <select
              className={inputClass}
              value={profile.id}
              onChange={(e) => setSelId(e.target.value)}
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("sizing.profiles.date")}>
            <input
              type="date"
              className={inputClass}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-1">
            {keys.slice(0, 4).map((k) => (
              <NumberInput
                key={k}
                label={`${t(`sizing.m.${k}`)} (${unit})`}
                value={vals[k] ?? NaN}
                onChange={(v) => setVals({ ...vals, [k]: v })}
              />
            ))}
          </div>
          <details>
            <summary className="text-xs cursor-pointer">
              {t("sizing.profiles.more")}
            </summary>
            <div className="grid grid-cols-2 gap-1">
              {keys.slice(4).map((k) => (
                <NumberInput
                  key={k}
                  label={`${t(`sizing.m.${k}`)} (${unit})`}
                  value={vals[k] ?? NaN}
                  onChange={(v) => setVals({ ...vals, [k]: v })}
                />
              ))}
            </div>
          </details>
          <Field label={t("sizing.profiles.note")}>
            <input
              className={inputClass}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          {error && (
            <p className="text-xs font-bold text-red-700">
              {t(`sizing.profiles.error.${error}`)}
            </p>
          )}
          <button type="button" className={primaryClass} onClick={save}>
            {t("sizing.profiles.save")}
          </button>
          {profile.records.map((r, i) => {
            const prev = profile.records[i + 1];
            const ch = prev ? recordChanges(prev, r) : {};
            return (
              <div
                key={r.id}
                className="text-xs border border-gray-300 dark:border-gray-600 rounded-md p-1"
              >
                <p className="font-bold flex justify-between">
                  <span>{r.date}</span>
                  <button
                    type="button"
                    className="underline font-normal"
                    onClick={() =>
                      setProfiles(
                        profiles.map((p) =>
                          p.id === profile.id ? removeRecord(p, r.id) : p,
                        ),
                      )
                    }
                  >
                    {t("alter.remove")}
                  </button>
                </p>
                <p>
                  {Object.entries(r.values)
                    .map(([k, v]) => {
                      const c = ch[k];
                      return `${t(`sizing.m.${k}`)} ${fmt(cmTo(v, unit), 1)}${c ? ` (${c > 0 ? "+" : ""}${fmt(cmTo(c, unit), 1)})` : ""}`;
                    })
                    .join(", ")}
                </p>
                {r.note && <p className={hintClass}>{r.note}</p>}
              </div>
            );
          })}
          {profile.records.length === 0 && (
            <p className={hintClass}>{t("sizing.profiles.noRecords")}</p>
          )}
          {latestRecord(profile) && (
            <p className={hintClass}>
              {t("sizing.profiles.latest", {
                date: latestRecord(profile)!.date,
              })}
            </p>
          )}
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              if (
                window.confirm(
                  t("sizing.profiles.deleteConfirm", { name: profile.name }),
                )
              ) {
                setProfiles(profiles.filter((p) => p.id !== profile.id));
              }
            }}
          >
            {t("sizing.profiles.delete")}
          </button>
        </>
      )}
      <div className="flex gap-1 items-center flex-wrap">
        <button
          type="button"
          className={buttonClass}
          disabled={profiles.length === 0}
          onClick={exportJson}
        >
          {t("sizing.profiles.export")}
        </button>
        <label className={`${buttonClass} cursor-pointer`}>
          {t("sizing.profiles.import")}
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => importFile(e.target.files?.[0])}
          />
        </label>
      </div>
    </div>
  );
}
