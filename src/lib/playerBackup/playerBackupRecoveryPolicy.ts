import {
  decideGenericRestoreWrite,
  type CharacterRecoveryAuthority,
} from '@/lib/deviceRecoveryRestorePolicy';

export function genericRestorePreselectedKeys(
  entries: readonly { key: string; rawValue: string }[],
  currentValue: (key: string) => string | null,
  authority: CharacterRecoveryAuthority
): string[] {
  return entries
    .filter(
      entry =>
        decideGenericRestoreWrite({
          key: entry.key,
          rawValue: entry.rawValue,
          currentValue: currentValue(entry.key),
          authority,
        }) === 'restore'
    )
    .map(entry => entry.key);
}

export function shouldUseLegacyGenericCharacterRestore(options: {
  authority: 'localStorage' | 'indexedDB';
  localAuthorityMutation: boolean;
}): boolean {
  return (
    options.authority === 'localStorage' && !options.localAuthorityMutation
  );
}
