import type { CampaignPlayerData } from '@/types/campaign';
export function mapCampaignPlayer(p: CampaignPlayerData) {
  const char = p.characterData;
  const { current = 0, max = 0 } = char?.hitPoints ?? {};
  return {
    id: p.playerId,
    name: p.characterName,
    class: characterClass(p),
    level: char?.level ?? 1,
    armorClass: char?.armorClass ?? 10,
    currentHp: current,
    maxHp: max,
    dexterity: char?.abilities?.dexterity ?? 10,
    avatarUrl: char?.avatar,
    shareHpWithParty: char?.shareHpWithParty,
  };
}

function characterClass(p: CampaignPlayerData) {
  return p.characterData?.class?.name ?? '';
}
