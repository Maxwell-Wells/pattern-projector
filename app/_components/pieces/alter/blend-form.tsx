"use client";

import { useEffect, useMemo, useState } from "react";
import { alterUi } from "@/_hooks/use-alter-ui";
import {
  Piece,
  Zone,
  blendSnapshots,
  derivedPiece,
  newId,
  snapshotOf,
} from "@/_lib/pieces";
import { PiecesT, pieceTitle } from "../piece-text";
import {
  Field,
  NumberInput,
  buttonClass,
  fmt,
  hintClass,
  inputClass,
  primaryClass,
  ptFrom,
  ptTo,
} from "./ui";
import { useAlterations } from "./use-alterations";
import { usePickSession } from "./use-pick-session";

interface ZoneRow extends Zone {
  id: string;
}

/** Size blending between two size outlines at defined zones (SIZE-02). */
export default function BlendForm({
  t,
  piece,
}: {
  t: PiecesT;
  piece: Piece | null;
}) {
  const a = useAlterations();
  const unit = a.unit;
  const others = a.pieces.pieces.filter(
    (p) => p.id !== piece?.id && p.source.kind === "raster",
  );
  const [otherId, setOtherId] = useState("");
  const other = others.find((p) => p.id === otherId) ?? others[0];
  const [zones, setZones] = useState<ZoneRow[]>([]);
  const [zoneName, setZoneName] = useState("bust");
  const [weight, setWeight] = useState(0);
  const [transition, setTransition] = useState(8);
  const [align, setAlign] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const session = usePickSession(piece, ["point"]);

  const offsetB = useMemo(() => {
    if (!piece || !other || !align) return undefined;
    const minA = {
      x: Math.min(...piece.outline.map((p) => p.x)),
      y: Math.min(...piece.outline.map((p) => p.y)),
    };
    const minB = {
      x: Math.min(...other.outline.map((p) => p.x)),
      y: Math.min(...other.outline.map((p) => p.y)),
    };
    return { x: minA.x - minB.x, y: minA.y - minB.y };
  }, [piece, other, align]);

  const result = useMemo(() => {
    if (!piece || !other || zones.length === 0 || !(transition >= 0))
      return null;
    return blendSnapshots(snapshotOf(piece), snapshotOf(other), {
      zones,
      transition: ptFrom(transition, unit),
      offsetB,
    });
  }, [piece, other, zones, transition, unit, offsetB]);

  useEffect(() => {
    if (result && result.ok)
      alterUi.setPreview({
        outline: result.snap.outline,
        marks: result.snap.marks,
      });
    else alterUi.setPreview(null);
    return () => alterUi.setPreview(null);
  }, [result]);

  if (!piece)
    return <p className="text-xs font-bold">{t("alter.selectPiece")}</p>;
  if (others.length === 0)
    return <p className="text-xs">{t("blend.needTwo")}</p>;

  function addZone() {
    if (!session.complete) return;
    setZones([
      ...zones,
      { id: newId(), name: zoneName, c: session.picks[0].y, w: weight },
    ]);
    session.restart();
  }

  function make() {
    if (!piece || !other || !result || !result.ok) return;
    const np = derivedPiece(
      piece,
      a.pieces.pieces,
      result.snap,
      {
        kind: "blend",
        from: [piece.id, other.id],
        note: zones.map((z) => `${z.name}:${Math.round(z.w * 100)}%`).join(" "),
        name: `${piece.name || t("untitled")} (${t("blend.tag")})`,
        size: `${piece.size || "A"} / ${other.size || "B"}`,
      },
      {
        x:
          Math.max(...piece.outline.map((p) => p.x)) -
          Math.min(...piece.outline.map((p) => p.x)) +
          40,
        y: 0,
      },
      a.pieces.fileName,
    );
    a.pieces.addPiece(np, false);
    setMessage("created");
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className={hintClass}>{t("blend.help")}</p>
      <p className="text-xs">{t("blend.a", { name: pieceTitle(t, piece) })}</p>
      <Field label={t("blend.b")}>
        <select
          className={inputClass}
          value={other?.id ?? ""}
          onChange={(e) => setOtherId(e.target.value)}
        >
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              {pieceTitle(t, p)}
            </option>
          ))}
        </select>
      </Field>
      <label className="text-xs flex items-center gap-1">
        <input
          type="checkbox"
          checked={align}
          onChange={(e) => setAlign(e.target.checked)}
        />
        {t("blend.align")}
      </label>
      <div className="grid grid-cols-2 gap-1">
        <Field label={t("blend.zoneName")}>
          <select
            className={inputClass}
            value={zoneName}
            onChange={(e) => setZoneName(e.target.value)}
          >
            {["bust", "waist", "hip", "shoulder"].map((z) => (
              <option key={z} value={z}>
                {t(`blend.zone.${z}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("blend.follows")}>
          <select
            className={inputClass}
            value={weight}
            onChange={(e) => setWeight(parseFloat(e.target.value))}
          >
            <option value={0}>{t("blend.sizeA")}</option>
            <option value={0.5}>{t("blend.half")}</option>
            <option value={1}>{t("blend.sizeB")}</option>
          </select>
        </Field>
      </div>
      <div className="flex gap-1 flex-wrap">
        <button type="button" className={buttonClass} onClick={session.restart}>
          {t("blend.pickLevel")}
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={!session.complete}
          onClick={addZone}
        >
          {t("blend.addZone")}
        </button>
      </div>
      {zones
        .slice()
        .sort((p, q) => p.c - q.c)
        .map((z) => (
          <p key={z.id} className="text-xs flex justify-between">
            <span>
              {t(`blend.zone.${z.name}`)} →{" "}
              {z.w === 0
                ? t("blend.sizeA")
                : z.w === 1
                  ? t("blend.sizeB")
                  : t("blend.half")}{" "}
              (
              {fmt(
                ptTo(z.c - Math.min(...piece.outline.map((p) => p.y)), unit),
                1,
              )}{" "}
              {unit})
            </span>
            <button
              type="button"
              className="underline"
              onClick={() => setZones(zones.filter((x) => x.id !== z.id))}
            >
              {t("alter.remove")}
            </button>
          </p>
        ))}
      <NumberInput
        label={t("blend.transition", { unit })}
        value={transition}
        onChange={setTransition}
      />
      <p className={hintClass}>{t("blend.transitionHelp")}</p>
      {result && !result.ok && (
        <p className="text-xs font-bold text-red-700">
          {t(`blend.error.${result.error}`)}
        </p>
      )}
      {result &&
        result.ok &&
        result.notes.map((n) => (
          <p key={n} className="text-xs font-bold">
            ⚠ {t(`blend.note.${n}`)}
          </p>
        ))}
      <p className={hintClass}>{t("blend.consistent")}</p>
      <button
        type="button"
        className={primaryClass}
        disabled={!result || !result.ok}
        onClick={make}
      >
        {t("blend.make")}
      </button>
      {message && <p className="text-xs font-bold">{t("blend.created")}</p>}
    </div>
  );
}
