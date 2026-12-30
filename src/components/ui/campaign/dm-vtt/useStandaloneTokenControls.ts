import { useCallback, useMemo, useRef, useState } from 'react';

import {
  STANDALONE_TOKEN_DEFAULT_LABEL,
  type StandaloneTokenConfig,
} from '@/components/ui/campaign/location-map/StandaloneTokenTool';

import type { StandaloneTokenControls } from '@/components/ui/campaign/location-map/DmLocationToolOptions';

const DEFAULT_CONFIG: StandaloneTokenConfig = {
  label: STANDALONE_TOKEN_DEFAULT_LABEL,
  color: '#334155',
  size: 1,
};

/**
 * Session-only label / colour / size for the DM's standalone token tool. The
 * ref is what `StandaloneTokenTool` reads at placement time — the canvas keeps
 * the first tool instance, so the tool must never capture the state itself.
 */
export function useStandaloneTokenControls(): {
  tokenControls: StandaloneTokenControls;
  tokenConfigRef: { current: StandaloneTokenConfig };
} {
  const [config, setConfig] = useState<StandaloneTokenConfig>(DEFAULT_CONFIG);
  const tokenConfigRef = useRef<StandaloneTokenConfig>(config);
  tokenConfigRef.current = config;

  const onChange = useCallback((patch: Partial<StandaloneTokenConfig>) => {
    setConfig(prev => ({ ...prev, ...patch }));
  }, []);

  const tokenControls = useMemo<StandaloneTokenControls>(
    () => ({ config, onChange }),
    [config, onChange]
  );

  return { tokenControls, tokenConfigRef };
}
