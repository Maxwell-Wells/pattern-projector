import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Matrix } from "ml-matrix";
import { CamButton as Button } from "./camera-button";
import { CameraSession } from "./camera-session";
import { PreviewState } from "./camera-preview";
import { Template, extractTemplate } from "@/_lib/camera/tracking";
import { applyH } from "@/_lib/camera/homography";
import { fitRigid2D } from "@/_lib/camera/drift";
import { Point } from "@/_lib/point";

interface Sticker {
  template: Template;
  refCam: Point;
  refMm: Point;
  curCam: Point;
  curMm: Point;
  score: number;
}

const PX_PER_MM = 96 / 25.4; // pattern space is 96 points per inch

export function StickersTab({
  s,
  setPreview,
}: {
  s: CameraSession;
  setPreview: (p: PreviewState) => void;
}) {
  const t = useTranslations("Camera");
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState("");
  const busy = useRef(false);
  const hct = s.reference?.cameraToTable ?? null;

  useEffect(() => {
    setPreview({
      shapes: stickers.flatMap((st, i) => [
        { kind: "cross" as const, points: [st.curCam], color: st.score > 0.7 ? "#00ff66" : "#ff4444" },
        { kind: "label" as const, points: [st.curCam], text: String(i + 1), color: "#00ff66" },
      ]),
      onPick: adding
        ? (p) => {
            const g = s.camera.grabGray();
            if (!g || !hct) return;
            const tpl = extractTemplate(g, p.x, p.y, 14);
            if (!tpl) {
              setMsg(t("stickerBad"));
              return;
            }
            const mm = applyH(hct, p);
            setStickers((a) => [
              ...a,
              { template: tpl, refCam: p, refMm: mm, curCam: p, curMm: mm, score: 1 },
            ]);
            setMsg("");
          }
        : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stickers, adding, hct]);

  // Tracking loop: observation only. It never touches the projection.
  useEffect(() => {
    if (!stickers.length || !hct || s.camera.status !== "on") return;
    const id = setInterval(async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const gray = s.camera.grabGray();
        if (!gray) return;
        const res = await s.vision.run("track", {
          gray,
          items: stickers.map((st) => ({ template: st.template, at: st.curCam, radius: 40 })),
        });
        setStickers((arr) =>
          arr.map((st, i) => {
            const r = res[i];
            if (!r || r.score < 0.6) return { ...st, score: r ? r.score : 0 };
            return { ...st, curCam: r.position, curMm: applyH(hct, r.position), score: r.score };
          }),
        );
      } finally {
        busy.current = false;
      }
    }, 700);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stickers.length, hct, s.camera.status]);

  const good = stickers.filter((st) => st.score >= 0.7);
  let motion: { mm: number; deg: number; theta: number; tx: number; ty: number } | null = null;
  if (good.length >= 2) {
    const r = fitRigid2D(good.map((g) => g.refMm), good.map((g) => g.curMm));
    const worst = Math.max(...good.map((g) => Math.hypot(g.curMm.x - g.refMm.x, g.curMm.y - g.refMm.y)));
    motion = { mm: worst, deg: (r.theta * 180) / Math.PI, theta: r.theta, tx: r.tx, ty: r.ty };
  }

  function realign() {
    if (!motion) return;
    const c = Math.cos(motion.theta);
    const sn = Math.sin(motion.theta);
    const k = PX_PER_MM;
    const m = new Matrix([
      [c, -sn, motion.tx * k],
      [sn, c, motion.ty * k],
      [0, 0, 1],
    ]);
    s.setLocalTransform(m.mmul(s.localTransform));
    setStickers((a) => a.map((st) => ({ ...st, refCam: st.curCam, refMm: st.curMm })));
    setMsg(t("realigned"));
  }

  if (!hct) return <p className="text-sm">{t("stickersNeedReference")}</p>;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>{t("stickersIntro")}</p>
      <div className="flex gap-2 flex-wrap">
        <Button onClick={() => setAdding((a) => !a)} disabled={s.camera.status !== "on"}>
          {adding ? t("stopAdding") : t("addSticker")}
        </Button>
        <Button onClick={() => setStickers([])} disabled={!stickers.length}>
          {t("clearStickers")}
        </Button>
        <Button
          onClick={() => setStickers((a) => a.map((st) => ({ ...st, refCam: st.curCam, refMm: st.curMm })))}
          disabled={!stickers.length}
        >
          {t("resetStickerReference")}
        </Button>
      </div>
      {adding && <p className="text-xs">{t("addHelp")}</p>}
      {stickers.length === 1 && <p className="text-xs">{t("needTwo")}</p>}
      <ul className="text-xs list-disc ml-4">
        {stickers.map((st, i) => (
          <li key={i}>
            {t("stickerRow", {
              n: i + 1,
              mm: Math.hypot(st.curMm.x - st.refMm.x, st.curMm.y - st.refMm.y).toFixed(2),
              score: Math.round(st.score * 100),
            })}
            {st.score < 0.7 ? ` - ${t("stickerLost")}` : ""}
          </li>
        ))}
      </ul>
      {motion && (
        <div role="status" className="border rounded p-2">
          <p className="font-semibold">
            {motion.mm > 1 ? t("fabricMoved", { mm: motion.mm.toFixed(1), deg: motion.deg.toFixed(2) }) : t("fabricStill", { mm: motion.mm.toFixed(2) })}
          </p>
          <p className="text-xs">{t("realignHelp")}</p>
          <Button onClick={realign} disabled={motion.mm < 0.3}>
            {t("realign")}
          </Button>
        </div>
      )}
      {msg && <p role="status" className="text-xs">{msg}</p>}
    </div>
  );
}
