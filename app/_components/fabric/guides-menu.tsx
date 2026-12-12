"use client";

import { useTranslations } from "next-intl";
import { MinimapCorner, useFabricContext } from "@/_hooks/use-fabric-context";
import { sideMenuStyles } from "@/_components/theme/styles";
import {
  LengthInput,
  MenuButton,
  Row,
  Section,
  Select,
} from "@/_components/fabric/menu-controls";
import {
  GuideOrientation,
  ReferenceGuides,
  TableEdge,
} from "@/_lib/reference-guides";

export default function GuidesMenu() {
  const fabric = useFabricContext();
  const t = useTranslations("GuidesMenu");
  if (!fabric) return null;
  const { guides } = fabric.settings;
  const { unitOfMeasure } = fabric;
  const set = (g: Partial<ReferenceGuides>) =>
    fabric.setGuides({ ...guides, ...g });

  const edgeOptions = [
    { value: TableEdge.Top, label: t("edgeTop") },
    { value: TableEdge.Bottom, label: t("edgeBottom") },
    { value: TableEdge.Left, label: t("edgeLeft") },
    { value: TableEdge.Right, label: t("edgeRight") },
  ];
  const orientationOptions = [
    { value: GuideOrientation.Horizontal, label: t("horizontal") },
    { value: GuideOrientation.Vertical, label: t("vertical") },
  ];

  function Toggle({
    id,
    checked,
    onChange,
    label,
  }: {
    id: string;
    checked: boolean;
    onChange: (v: boolean) => void;
    label: string;
  }) {
    return (
      <label htmlFor={id} className="flex items-center gap-2 font-semibold">
        <input
          id={id}
          type="checkbox"
          className="accent-purple-600 h-4 w-4"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        {label}
      </label>
    );
  }

  return (
    <menu
      className={`${sideMenuStyles} !w-80 max-h-[calc(100vh-4rem)] overflow-y-auto scrollbar text-sm`}
    >
      <h1 className="font-semibold">{t("title")}</h1>
      <p>{t("overlayHint")}</p>

      <Section title={t("selvage")}>
        <Toggle
          id="guide-selvage"
          label={t("visible")}
          checked={guides.selvage.enabled}
          onChange={(enabled) =>
            set({ selvage: { ...guides.selvage, enabled } })
          }
        />
        <Row>
          <Select
            id="guide-selvage-edge"
            label={t("parallelTo")}
            value={guides.selvage.edge}
            options={edgeOptions}
            onChange={(edge) =>
              set({ selvage: { ...guides.selvage, edge: edge as TableEdge } })
            }
          />
          <LengthInput
            id="guide-selvage-offset"
            label={t("offset")}
            valuePx={guides.selvage.offset}
            unitOfMeasure={unitOfMeasure}
            onChange={(offset) =>
              set({ selvage: { ...guides.selvage, offset: offset ?? 0 } })
            }
          />
        </Row>
      </Section>

      <Section title={t("fold")}>
        <Toggle
          id="guide-fold"
          label={t("visible")}
          checked={guides.fold.enabled}
          onChange={(enabled) => set({ fold: { ...guides.fold, enabled } })}
        />
        <Select
          id="guide-fold-orientation"
          value={guides.fold.orientation}
          options={orientationOptions}
          onChange={(o) =>
            set({
              fold: { ...guides.fold, orientation: o as GuideOrientation },
            })
          }
        />
      </Section>

      <Section title={t("ruler")}>
        <Toggle
          id="guide-ruler"
          label={t("visible")}
          checked={guides.ruler.enabled}
          onChange={(enabled) => set({ ruler: { ...guides.ruler, enabled } })}
        />
        <Select
          id="guide-ruler-edge"
          label={t("alongEdge")}
          value={guides.ruler.edge}
          options={edgeOptions}
          onChange={(edge) =>
            set({ ruler: { ...guides.ruler, edge: edge as TableEdge } })
          }
        />
      </Section>

      <Section title={t("custom")}>
        {guides.custom.map((c, i) => (
          <Row key={i}>
            <Select
              id={`guide-custom-orientation-${i}`}
              value={c.orientation}
              options={orientationOptions}
              onChange={(o) =>
                set({
                  custom: guides.custom.toSpliced(i, 1, {
                    ...c,
                    orientation: o as GuideOrientation,
                  }),
                })
              }
            />
            <LengthInput
              id={`guide-custom-position-${i}`}
              label={
                c.orientation === GuideOrientation.Horizontal
                  ? t("fromTop")
                  : t("fromLeft")
              }
              valuePx={c.position}
              unitOfMeasure={unitOfMeasure}
              onChange={(position) =>
                set({
                  custom: guides.custom.toSpliced(i, 1, {
                    ...c,
                    position: position ?? 0,
                  }),
                })
              }
            />
            <MenuButton
              onClick={() => set({ custom: guides.custom.toSpliced(i, 1) })}
            >
              {t("remove")}
            </MenuButton>
          </Row>
        ))}
        <MenuButton
          onClick={() =>
            set({
              custom: [
                ...guides.custom,
                {
                  orientation: GuideOrientation.Horizontal,
                  position: fabric.matHeight / 2,
                },
              ],
            })
          }
        >
          {t("add")}
        </MenuButton>
      </Section>

      <Section title={t("minimap")}>
        <p>{t("minimapHint")}</p>
        <Select
          id="minimap-corner"
          label={t("corner")}
          value={fabric.settings.minimapCorner}
          onChange={(c) => fabric.setMinimapCorner(c as MinimapCorner)}
          options={[
            { value: MinimapCorner.TopLeft, label: t("topLeft") },
            { value: MinimapCorner.TopRight, label: t("topRight") },
            { value: MinimapCorner.BottomLeft, label: t("bottomLeft") },
            { value: MinimapCorner.BottomRight, label: t("bottomRight") },
          ]}
        />
      </Section>
    </menu>
  );
}
