"use client";

import { useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { CM } from "@/_lib/unit";
import { PiecesT } from "../piece-text";
import { activeClass, buttonClass, hintClass } from "./ui";
import ProfilesForm from "./profiles-form";
import AdviceForm from "./advice-form";
import GradeForm from "./grade-form";
import BlendForm from "./blend-form";

type Mode = "advice" | "profiles" | "blend" | "grade";

export default function SizingPanel({ t }: { t: PiecesT }) {
  const pieces = usePieces();
  const unit: "cm" | "in" = pieces.unitOfMeasure === CM ? "cm" : "in";
  const [mode, setMode] = useState<Mode>("advice");
  const modes: Mode[] = ["advice", "profiles", "blend", "grade"];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1">
        {modes.map((m) => (
          <button
            key={m}
            type="button"
            className={`${buttonClass} ${mode === m ? activeClass : ""}`}
            onClick={() => setMode(m)}
          >
            {t(`sizing.mode.${m}`)}
          </button>
        ))}
      </div>
      <p className={hintClass}>{t(`sizing.modeHelp.${mode}`)}</p>
      {mode === "advice" && (
        <AdviceForm t={t} unit={unit} piece={pieces.selected} />
      )}
      {mode === "profiles" && <ProfilesForm t={t} unit={unit} />}
      {mode === "blend" && <BlendForm t={t} piece={pieces.selected} />}
      {mode === "grade" && <GradeForm t={t} piece={pieces.selected} />}
    </div>
  );
}
