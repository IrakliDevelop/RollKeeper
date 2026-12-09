// Read-only queries over the encounter list.
import type { EncounterSlice } from '@/store/encounter/types';

export const createQueriesSlice: EncounterSlice<'getEncountersByCampaign'> = (
  set,
  get
) => ({
  getEncountersByCampaign: campaignCode => {
    return get().encounters.filter(e => e.campaignCode === campaignCode);
  },
});
