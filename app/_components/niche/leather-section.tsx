"use client";

import { usePieces } from "@/_hooks/use-pieces";
import { NicheTool, useNiche } from "@/_hooks/use-niche";
import { ZONE_KINDS, ZoneKind, tablePxToMm } from "@/_lib/niche";
import { pieceTitle, usePiecesT } from "@/_components/pieces/piece-text";
import { useNicheT } from "./niche-text";
import {
  Check,
  Field,
  NumField,
  Section,
  activeButtonClass,
  buttonClass,
  helpClass,
  inputClass,
} from "./ui";

const PITCH_PRESETS = [2.7, 3, 3.38, 3.85, 4, 5];

export function ToolButton({
  tool,
  label,
  disabled,
}: {
  tool: NicheTool;
  label: string;
  disabled?: boolean;
}) {
  const niche = useNiche();
  return (
    <button
      type="button"
      disabled={disabled}
      className={`${buttonClass} ${niche.tool === tool ? activeButtonClass : ""}`}
      onClick={() => niche.setTool(niche.tool === tool ? "none" : tool)}
    >
      {label}
    </button>
  );
}

/** Fabric outline capture (FAB-03): trace the real hide / remnant outline. */
export function OutlineSection() {
  const t = useNicheT();
  const pc = usePiecesT();
  const pieces = usePieces();
  const niche = useNiche();
  const { doc, settings, issues } = niche;
  const outside = issues.filter(
    (i) => i.type === "outside" || i.type === "partlyOutside",
  );
  return (
    <Section title={t("outline.title")}>
      <p className={helpClass}>{t("outline.help")}</p>
      <div className="flex flex-wrap gap-1">
        <ToolButton
          tool="hide"
          label={doc.hide ? t("outline.retrace") : t("outline.trace")}
        />
        <button
          type="button"
          className={buttonClass}
          disabled={!doc.hide}
          onClick={() => niche.updateDoc((d) => ({ ...d, hide: null }))}
        >
          {t("outline.clear")}
        </button>
      </div>
      <Check
        label={t("outline.show")}
        checked={settings.outline.showOutline}
        onChange={(v) =>
          niche.updateSettings((s) => ({ ...s, outline: { showOutline: v } }))
        }
      />
      {doc.hide ? (
        <p className="text-xs">
          {t("outline.points", { count: doc.hide.length })}
          {outside.length === 0
            ? ` · ${t("outline.allInside")}`
            : ` · ${t("outline.outsideCount", { count: new Set(outside.map((i) => i.pieceId)).size })}`}
        </p>
      ) : (
        <p className={helpClass}>{t("outline.none")}</p>
      )}
      {outside.length > 0 && (
        <ul className="text-xs flex flex-col gap-0.5">
          {outside.map((i) => {
            const p = pieces.pieces.find((x) => x.id === i.pieceId);
            if (!p) return null;
            return (
              <li key={i.pieceId + i.type}>
                <button
                  type="button"
                  className="text-left underline"
                  onClick={() => pieces.select(p.id)}
                >
                  {pieceTitle(pc, p)}
                </button>{" "}
                — {t(`issue.${i.type}`)}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

export function LeatherSection() {
  const t = useNicheT();
  const pc = usePiecesT();
  const pieces = usePieces();
  const niche = useNiche();
  const { doc, settings, zoneKind, issues } = niche;
  const l = settings.leather;
  const setL = (patch: Partial<typeof l>) =>
    niche.updateSettings((s) => ({
      ...s,
      leather: { ...s.leather, ...patch },
    }));
  const selected = pieces.selected;
  const warnings = issues.filter(
    (i) => i.type === "avoid" || i.type === "flaw",
  );

  return (
    <>
      <Section title={t("leather.title")}>
        <p className={helpClass}>{t("leather.help")}</p>
        <Field label={t("leather.zoneKind")}>
          <select
            className={inputClass}
            value={zoneKind}
            onChange={(e) => niche.setZoneKind(e.target.value as ZoneKind)}
          >
            {ZONE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`zone.${k}`)}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex flex-wrap gap-1">
          <ToolButton tool="zone" label={t("leather.paintZone")} />
          <ToolButton tool="flaw" label={t("leather.markFlaw")} />
          <ToolButton tool="backbone" label={t("arrow.backbone")} />
          <ToolButton tool="stretch" label={t("arrow.stretch")} />
        </div>
        <NumField
          label={t("leather.flawRadius")}
          value={l.flawRadiusMm}
          onChange={(v) => setL({ flawRadiusMm: v })}
        />
        {(doc.zones.length > 0 ||
          doc.flaws.length > 0 ||
          doc.arrows.length > 0) && (
          <ul className="flex flex-col gap-0.5 text-xs">
            {doc.zones.map((z) => (
              <li key={z.id} className="flex items-center gap-1">
                <span className="flex-1">
                  {t("leather.zoneItem", { kind: t(`zone.${z.kind}`) })}
                </span>
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() =>
                    niche.updateDoc((d) => ({
                      ...d,
                      zones: d.zones.filter((x) => x.id !== z.id),
                    }))
                  }
                >
                  {t("delete")}
                </button>
              </li>
            ))}
            {doc.flaws.map((f) => (
              <li key={f.id} className="flex items-center gap-1">
                <label className="flex-1 flex items-center gap-1">
                  {t("leather.flawItem", {
                    mm: Math.round(tablePxToMm(f.radius) * 10) / 10,
                  })}
                  <input
                    type="checkbox"
                    checked={f.hiddenOk}
                    onChange={(e) =>
                      niche.updateDoc((d) => ({
                        ...d,
                        flaws: d.flaws.map((x) =>
                          x.id === f.id
                            ? { ...x, hiddenOk: e.target.checked }
                            : x,
                        ),
                      }))
                    }
                  />
                  {t("leather.hiddenOk")}
                </label>
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() =>
                    niche.updateDoc((d) => ({
                      ...d,
                      flaws: d.flaws.filter((x) => x.id !== f.id),
                    }))
                  }
                >
                  {t("delete")}
                </button>
              </li>
            ))}
            {doc.arrows.map((a) => (
              <li key={a.id} className="flex items-center gap-1">
                <span className="flex-1">{t(`arrow.${a.kind}`)}</span>
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() =>
                    niche.updateDoc((d) => ({
                      ...d,
                      arrows: d.arrows.filter((x) => x.id !== a.id),
                    }))
                  }
                >
                  {t("delete")}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-1">
          <Check
            label={t("leather.showZones")}
            checked={l.showZones}
            onChange={(v) => setL({ showZones: v })}
          />
          <Check
            label={t("leather.showFlaws")}
            checked={l.showFlaws}
            onChange={(v) => setL({ showFlaws: v })}
          />
          <Check
            label={t("leather.showArrows")}
            checked={l.showArrows}
            onChange={(v) => setL({ showArrows: v })}
          />
          <Check
            label={t("leather.noPin")}
            checked={l.noPinHints}
            onChange={(v) => setL({ noPinHints: v })}
          />
        </div>
        <p className={helpClass}>{t("leather.noPinHelp")}</p>
        {warnings.length > 0 ? (
          <ul className="text-xs flex flex-col gap-0.5">
            {warnings.map((i, idx) => {
              const p = pieces.pieces.find((x) => x.id === i.pieceId);
              if (!p) return null;
              return (
                <li key={idx} className="text-red-600 dark:text-red-400">
                  ⚠{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => pieces.select(p.id)}
                  >
                    {pieceTitle(pc, p)}
                  </button>{" "}
                  — {t(`issue.${i.type}`)}
                </li>
              );
            })}
          </ul>
        ) : (
          (doc.zones.length > 0 || doc.flaws.length > 0) &&
          pieces.pieces.length > 0 && (
            <p className="text-xs">{t("leather.noWarnings")}</p>
          )
        )}
        {selected && (
          <div className="flex flex-col gap-1">
            <Check
              label={t("leather.pieceHidden")}
              checked={selected.niche?.hidden === true}
              onChange={(v) =>
                pieces.updatePiece(selected.id, (p) => ({
                  ...p,
                  niche: { ...p.niche, hidden: v || undefined },
                }))
              }
            />
          </div>
        )}
      </Section>

      <Section title={t("stitch.title")}>
        <p className={helpClass}>{t("stitch.help")}</p>
        <Check
          label={t("stitch.show")}
          checked={l.showStitch}
          onChange={(v) => setL({ showStitch: v })}
        />
        <div className="flex gap-2">
          <NumField
            label={t("stitch.inset")}
            value={l.stitchInsetMm}
            onChange={(v) => setL({ stitchInsetMm: v })}
          />
          <NumField
            label={t("stitch.pitch")}
            value={l.stitchPitchMm}
            onChange={(v) => setL({ stitchPitchMm: v })}
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {PITCH_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              className={`${buttonClass} ${l.stitchPitchMm === p ? activeButtonClass : ""}`}
              onClick={() => setL({ stitchPitchMm: p })}
            >
              {p}
            </button>
          ))}
        </div>
        <Field label={t("stitch.fit")}>
          <select
            className={inputClass}
            value={l.stitchFit}
            onChange={(e) =>
              setL({ stitchFit: e.target.value === "exact" ? "exact" : "even" })
            }
          >
            <option value="even">{t("stitch.fitEven")}</option>
            <option value="exact">{t("stitch.fitExact")}</option>
          </select>
        </Field>
        {selected && (
          <Check
            label={t("stitch.pieceOn")}
            checked={selected.niche?.stitch !== false}
            onChange={(v) =>
              pieces.updatePiece(selected.id, (p) => ({
                ...p,
                niche: { ...p.niche, stitch: v ? undefined : false },
              }))
            }
          />
        )}
      </Section>
    </>
  );
}
