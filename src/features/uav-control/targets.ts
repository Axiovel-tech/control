/**
 * The drones the show panel's large buttons address. In broadcast mode they
 * are the drones mapped to the show, or every drone Control knows when none
 * is mapped yet, since a Land all must never reach nobody. In selection mode
 * they are the selected drones.
 */
export const chooseShowPanelTargets = ({
  broadcast,
  missionUAVIds,
  allUAVIds,
  selectedUAVIds,
}: {
  broadcast: boolean;
  missionUAVIds: readonly string[];
  allUAVIds: readonly string[];
  selectedUAVIds: readonly string[];
}): string[] => {
  if (!broadcast) {
    return [...selectedUAVIds];
  }

  return missionUAVIds.length > 0 ? [...missionUAVIds] : [...allUAVIds];
};
