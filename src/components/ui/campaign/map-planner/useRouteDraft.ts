import { useEffect, useRef, useState } from 'react';
import { loadPlan, type RoutePlan } from './plan';

type Edit = (current: RoutePlan) => RoutePlan;

function applyEdits(plan: RoutePlan, edits: Edit[]) {
  return edits.reduce((result, edit) => edit(result), plan);
}

/** The editor is keyed by map. Pending edits survive a failed write for its next retry. */
export function useRouteDraft(key: string) {
  const [plan, setPlan] = useState(() => loadPlan(key));
  const [saveError, setSaveError] = useState(false);
  const pending = useRef<Edit[]>([]);
  const saving = useRef(false);

  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === key || event.key === null) {
        setPlan(applyEdits(loadPlan(key), pending.current));
      }
    }
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [key]);

  async function save() {
    if (saving.current) return;
    saving.current = true;
    try {
      function write() {
        const next = applyEdits(loadPlan(key), pending.current);
        localStorage.setItem(key, JSON.stringify(next));
        pending.current = [];
        setPlan(next);
        setSaveError(false);
      }
      do {
        if (navigator.locks) await navigator.locks.request(key, write);
        else write();
      } while (pending.current.length);
    } catch {
      setSaveError(true);
    } finally {
      saving.current = false;
    }
  }

  function editPlan(edit: Edit) {
    pending.current.push(edit);
    setPlan(edit);
    void save();
  }

  return { plan, editPlan, saveError };
}
