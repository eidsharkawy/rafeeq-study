import React from "react";
import { AppShell } from "@/components/AppShell";
import { KgUnitRunner } from "@/components/kg/KgUnitRunner";

export default async function KgUnitPage({
  params,
}: {
  params: Promise<{ unitId: string }>;
}) {
  const { unitId } = await params;
  return (
    <AppShell>
      <KgUnitRunner unitId={unitId} />
    </AppShell>
  );
}
