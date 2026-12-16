import type { HullTier } from '../../sim/state';
import { buildArkTier } from './arkHulls';
import type { HullPalette, HullStageNode } from './hullBuilders';
import { buildPioneerTier } from './pioneerHulls';
import { buildTuningTier } from './tuningHulls';
import { buildVoyageTier } from './voyageHulls';

/**
 * Builds a single requested hull tier (1~12) on demand so inactive tiers never occupy WebGL memory.
 * Paired with disposeStageResources() on every tier transition.
 */
export const buildHullStage = (tier: HullTier, palette: HullPalette): HullStageNode => {
  let stage: HullStageNode;
  if (tier <= 3) {
    stage = buildPioneerTier(tier as 1 | 2 | 3, palette);
  } else if (tier <= 6) {
    stage = buildVoyageTier(tier as 4 | 5 | 6, palette);
  } else if (tier <= 9) {
    stage = buildArkTier(tier as 7 | 8 | 9, palette);
  } else {
    stage = buildTuningTier(tier as 10 | 11 | 12, palette);
  }

  if (stage.autoParts) {
    for (const part of stage.autoParts) {
      part.visible = false;
    }
  }
  return stage;
};
