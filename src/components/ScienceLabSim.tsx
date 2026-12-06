"use client";

import React, { useState } from "react";
import type { ScienceLabClientView, ScienceLabSimSpec } from "@/lib/science-lab";
import { resolveWorkbenchScene, type WorkbenchSceneId } from "@/lib/science-lab-workbench";
import {
  CeleryWaterScene,
  ChemReactionScene,
  CrystalSoilScene,
  DesertLeafScene,
  DiffusionCompressScene,
  EquationBalanceScene,
  FlowerFruitScene,
  FoodTestScene,
  InsectBuilderScene,
  PhotosynthesisScene,
  SeedGerminationScene,
  YeastBalloonScene,
} from "./science-lab/ChemistryBiologyScenes";
import { GuidedBenchScene } from "./science-lab/GuidedBenchScene";
import { LabWorkbenchShell } from "./science-lab/LabDragKit";
import {
  HeatTransferScene,
  LensFocusScene,
  LightReflectScene,
  RubberBandScene,
  ShadowScene,
  SoilWaterScene,
  SoundWaveScene,
  StringPhoneScene,
  SundialScene,
  SunShadeScene,
  TectonicPlatesScene,
  TempStateScene,
  ThermalSystemsScene,
  WetSandSledScene,
  WindCarScene,
} from "./science-lab/PhysicsEarthScenes";

export type WorkbenchLabInput = Pick<
  ScienceLabClientView,
  "title" | "goal" | "tools" | "steps" | "observe" | "sim"
>;

function SceneBody({
  sceneId,
  lab,
}: {
  sceneId: WorkbenchSceneId;
  lab: WorkbenchLabInput;
}) {
  switch (sceneId) {
    case "chem-reaction":
      return <ChemReactionScene />;
    case "yeast-balloon":
      return <YeastBalloonScene />;
    case "diffusion-compress":
      return <DiffusionCompressScene />;
    case "food-test":
      return <FoodTestScene />;
    case "crystal-soil":
      return <CrystalSoilScene />;
    case "celery-water":
      return <CeleryWaterScene />;
    case "desert-leaf":
      return <DesertLeafScene />;
    case "seed-germination":
      return <SeedGerminationScene />;
    case "flower-fruit":
      return <FlowerFruitScene />;
    case "insect-builder":
      return <InsectBuilderScene labTitle={lab.title} />;
    case "photosynthesis":
      return <PhotosynthesisScene />;
    case "equation-balance":
      return <EquationBalanceScene />;
    case "shadow":
      return <ShadowScene />;
    case "sundial":
      return <SundialScene />;
    case "sun-shade":
      return <SunShadeScene />;
    case "light-reflect":
      return <LightReflectScene />;
    case "lens-focus":
      return <LensFocusScene />;
    case "sound-wave":
      return <SoundWaveScene />;
    case "string-phone":
      return <StringPhoneScene />;
    case "wind-car":
      return <WindCarScene />;
    case "rubber-band":
      return <RubberBandScene />;
    case "wet-sand-sled":
      return <WetSandSledScene />;
    case "temp-state":
      return <TempStateScene />;
    case "heat-transfer":
      return <HeatTransferScene />;
    case "thermal-systems":
      return <ThermalSystemsScene />;
    case "soil-water":
      return <SoilWaterScene />;
    case "tectonic-plates":
      return <TectonicPlatesScene />;
    case "guided-bench":
    default:
      return (
        <GuidedBenchScene
          tools={lab.tools}
          steps={lab.steps}
          observe={lab.observe || ""}
        />
      );
  }
}

export function ScienceLabWorkbench({ lab }: { lab: WorkbenchLabInput }) {
  const [resetCount, setResetCount] = useState(0);
  const meta = resolveWorkbenchScene(lab);

  return (
    <LabWorkbenchShell
      title={meta.title}
      subtitle={meta.subtitle}
      instruction={meta.instruction}
      onReset={() => setResetCount((c) => c + 1)}
    >
      <SceneBody key={`${meta.id}-${resetCount}`} sceneId={meta.id} lab={lab} />
    </LabWorkbenchShell>
  );
}

/** Backward-compatible wrapper for older callers expecting `sim`. */
export function ScienceLabSim({ sim }: { sim: ScienceLabSimSpec }) {
  return (
    <ScienceLabWorkbench
      lab={{
        title: sim.title || "",
        goal: sim.caption || "",
        tools: [],
        steps: [],
        observe: "",
        sim,
      }}
    />
  );
}
