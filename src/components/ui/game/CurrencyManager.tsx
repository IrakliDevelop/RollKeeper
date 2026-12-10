'use client';

import React from 'react';
import { useCharacterStore } from '@/store/characterStore';
import { CurrencyManager as SharedCurrencyManager } from '@/components/shared/character';

export default function CurrencyManager() {
  const character = useCharacterStore(s => s.character);
  const addCurrency = useCharacterStore(s => s.addCurrency);
  const subtractCurrency = useCharacterStore(s => s.subtractCurrency);

  // Use the shared CurrencyManager component with full functionality
  return (
    <SharedCurrencyManager
      currency={character.currency}
      onAddCurrency={addCurrency}
      onSubtractCurrency={subtractCurrency}
      readonly={false}
      compact={false}
      hideControls={false}
      hideConversionInfo={false}
      showOnlyTotal={false}
      hideIndividualCurrencies={false}
    />
  );
}
