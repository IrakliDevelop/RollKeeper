import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { CampaignInfo, type CampaignPageLayout } from '@/types/campaign';
import { createSafeStorage } from '@/lib/safeStorage';
import { keepPersistedState } from '@/store/persistMigrate';
import { FOG_PRESET_LIMITS, parseFogPreset } from '@/lib/fogPreset';
import {
  cleanCustomConditions,
  sanitizeCustomCondition,
} from '@/utils/customConditions';
import type { CustomCondition } from '@/types/encounter';
import type { FogPresetV1 } from '@/types/fogMaterial';

const DM_STORAGE_KEY = 'rollkeeper-dm-data';

/** Most custom conditions one campaign keeps. */
export const MAX_CAMPAIGN_CUSTOM_CONDITIONS = 100;

/** Sanitized, deduped by name and capped; an empty list means no field. */
function campaignConditionList(list: unknown[]): CustomCondition[] {
  const ids = new Set<string>();
  const valid: CustomCondition[] = [];
  for (const entry of list) {
    const clean = sanitizeCustomCondition(entry);
    if (!clean || ids.has(clean.id)) continue;
    ids.add(clean.id);
    valid.push(clean);
  }
  return cleanCustomConditions(valid).slice(0, MAX_CAMPAIGN_CUSTOM_CONDITIONS);
}

function withCustomConditions(
  campaign: CampaignInfo,
  list: CustomCondition[]
): CampaignInfo {
  if (list.length > 0) return { ...campaign, customConditions: list };
  if (!campaign.customConditions) return campaign;
  const rest = { ...campaign };
  delete rest.customConditions;
  return rest;
}

function replaceCampaignConditions(
  campaigns: CampaignInfo[],
  code: string,
  list: CustomCondition[]
): CampaignInfo[] {
  return campaigns.map(c =>
    c.code === code ? withCustomConditions(c, campaignConditionList(list)) : c
  );
}

/** The library entry named like `condition`, and the new list when it grew. */
function appendCondition(
  campaigns: CampaignInfo[],
  code: string,
  condition: CustomCondition
): { entry: CustomCondition | null; campaigns?: CampaignInfo[] } {
  const campaign = campaigns.find(c => c.code === code);
  const clean = sanitizeCustomCondition(condition);
  if (!campaign || !clean) return { entry: null };
  const current = campaign.customConditions ?? [];
  const key = clean.name.toLowerCase();
  const existing = current.find(c => c.name.toLowerCase() === key);
  if (existing) return { entry: existing };
  if (current.length >= MAX_CAMPAIGN_CUSTOM_CONDITIONS) return { entry: null };
  return {
    entry: clean,
    campaigns: replaceCampaignConditions(campaigns, code, [...current, clean]),
  };
}

interface DmStoreState {
  dmId: string;
  campaigns: CampaignInfo[];

  addCampaign: (campaign: CampaignInfo) => void;
  removeCampaign: (code: string) => void;
  getCampaign: (code: string) => CampaignInfo | undefined;
  updateCampaign: (code: string, updates: Partial<CampaignInfo>) => void;
  setCustomCounterLabel: (code: string, label: string | undefined) => void;
  adjustPlayerCounter: (code: string, playerId: string, delta: number) => void;
  setPlayerColor: (
    code: string,
    playerCharacterId: string,
    color: string | undefined
  ) => void;
  getPlayerColor: (
    code: string,
    playerCharacterId: string
  ) => string | undefined;
  /** Merge-persist DM dashboard section state on the campaign page. */
  setDmDashboardUi: (
    code: string,
    partial: Partial<{
      playersSectionOpen: boolean;
      houseRulesSectionOpen: boolean;
      npcSectionOpen: boolean;
      monsterSectionOpen: boolean;
      magicItemLibrarySectionOpen: boolean;
      npcCollapsedGroupNames: string[];
      monsterCollapsedGroupNames: string[];
      npcInlineSpellSlots: boolean;
      npcSeparateSpellSlotTracker: boolean;
      pageLayout: CampaignPageLayout;
    }>
  ) => void;
  /**
   * Replace by id or append (creation order). Invalid presets and appends past
   * the cap are ignored so the store never holds what hydrate would drop.
   */
  upsertFogPreset: (code: string, preset: FogPresetV1) => void;
  /** Remove by id; an empty library removes the field entirely. */
  removeFogPreset: (code: string, presetId: string) => void;
  /**
   * Replace the campaign's custom condition library. Entries are sanitized,
   * deduped by name and capped; an empty list removes the field.
   */
  setCampaignCustomConditions: (code: string, list: CustomCondition[]) => void;
  /**
   * Append one condition unless the name is already in the library or the
   * library is full. Returns the library entry with that name, or null.
   */
  addCampaignCustomCondition: (
    code: string,
    condition: CustomCondition
  ) => CustomCondition | null;
}

function generateDmId(): string {
  return 'dm-' + Date.now().toString(36) + Math.random().toString(36).substr(2);
}

export const useDmStore = create<DmStoreState>()(
  persist(
    (set, get) => ({
      dmId: generateDmId(),
      campaigns: [],

      addCampaign: (campaign: CampaignInfo) => {
        set(state => ({
          campaigns: [...state.campaigns, campaign],
        }));
      },

      removeCampaign: (code: string) => {
        set(state => ({
          campaigns: state.campaigns.filter(c => c.code !== code),
        }));
      },

      getCampaign: (code: string) => {
        return get().campaigns.find(c => c.code === code);
      },

      updateCampaign: (code, updates) => {
        set(state => ({
          campaigns: state.campaigns.map(c =>
            c.code === code ? { ...c, ...updates } : c
          ),
        }));
      },

      setCustomCounterLabel: (code, label) => {
        set(state => ({
          campaigns: state.campaigns.map(c =>
            c.code === code ? { ...c, customCounterLabel: label } : c
          ),
        }));
      },

      adjustPlayerCounter: (code, playerId, delta) => {
        set(state => ({
          campaigns: state.campaigns.map(c => {
            if (c.code !== code) return c;
            const current = c.playerCounters?.[playerId] ?? 0;
            return {
              ...c,
              playerCounters: {
                ...c.playerCounters,
                [playerId]: Math.max(0, current + delta),
              },
            };
          }),
        }));
      },

      setPlayerColor: (code, playerCharacterId, color) => {
        set(state => ({
          campaigns: state.campaigns.map(c => {
            if (c.code !== code) return c;
            const colors = { ...c.playerColors };
            if (color) {
              colors[playerCharacterId] = color;
            } else {
              delete colors[playerCharacterId];
            }
            return { ...c, playerColors: colors };
          }),
        }));
      },

      getPlayerColor: (code, playerCharacterId) => {
        const campaign = get().campaigns.find(c => c.code === code);
        return campaign?.playerColors?.[playerCharacterId];
      },

      setDmDashboardUi: (code, partial) => {
        set(state => ({
          campaigns: state.campaigns.map(c => {
            if (c.code !== code) return c;
            return {
              ...c,
              dmDashboardUi: {
                ...c.dmDashboardUi,
                ...partial,
              },
            };
          }),
        }));
      },

      upsertFogPreset: (code, preset) => {
        set(state => ({
          campaigns: state.campaigns.map(c => {
            if (c.code !== code) return c;
            const copy = parseFogPreset(preset);
            if (copy === null) return c;
            const current = c.fogPresets ?? [];
            const index = current.findIndex(p => p.id === copy.id);
            if (index >= 0) {
              const next = [...current];
              next[index] = copy;
              return { ...c, fogPresets: next };
            }
            if (current.length >= FOG_PRESET_LIMITS.maxPresets) return c;
            return { ...c, fogPresets: [...current, copy] };
          }),
        }));
      },

      removeFogPreset: (code, presetId) => {
        set(state => ({
          campaigns: state.campaigns.map(c => {
            if (c.code !== code || !c.fogPresets) return c;
            const next = c.fogPresets.filter(p => p.id !== presetId);
            if (next.length === c.fogPresets.length) return c;
            if (next.length === 0) {
              const rest = { ...c };
              delete rest.fogPresets;
              return rest;
            }
            return { ...c, fogPresets: next };
          }),
        }));
      },

      setCampaignCustomConditions: (code, list) =>
        set(state => ({
          campaigns: replaceCampaignConditions(state.campaigns, code, list),
        })),

      addCampaignCustomCondition: (code, condition) => {
        const result = appendCondition(get().campaigns, code, condition);
        if (result.campaigns) set({ campaigns: result.campaigns });
        return result.entry;
      },
    }),
    {
      name: DM_STORAGE_KEY,
      storage: createJSONStorage(() => createSafeStorage()),
      version: 1,
      migrate: keepPersistedState,
    }
  )
);

export default useDmStore;
