import { useCallback, useEffect, useState } from 'react';

export function useDisplayMap(code: string, key: string) {
  const [state, setState] = useState<{
    code: string;
    key: string;
    id: string | null;
    expired: boolean;
  }>();
  const [generation, setGeneration] = useState(0);
  const refresh = useCallback(() => setGeneration(value => value + 1), []);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const { signal } = controller;
    async function poll() {
      try {
        const result = await fetch(`/api/campaign/${code}/display-key`, {
          headers: { 'x-display-key': key },
          cache: 'no-store',
          signal,
        });
        const id = result.ok ? (await result.json()).id : null;
        if (signal.aborted) return;
        setState({ code, key, id, expired: result.status === 403 });
        if (result.status === 403) return;
      } catch {
        if (signal.aborted) return;
        setState({ code, key, id: null, expired: false });
      }
      timer = setTimeout(() => void poll(), 4000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [code, key, generation]);
  return {
    id: state?.code === code && state.key === key ? state.id : null,
    expired: state?.expired,
    refresh,
  };
}
