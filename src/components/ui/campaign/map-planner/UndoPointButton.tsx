import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/forms/button';

export function UndoPointButton({
  disabled,
  onUndo,
}: {
  disabled: boolean;
  onUndo: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = ref.current;
    const dialog = button?.closest<HTMLElement>('[role="dialog"]');
    if (!button || !dialog) return;
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;
      if (
        !button ||
        button.disabled ||
        event.defaultPrevented ||
        event.isComposing ||
        event.key.toLowerCase() !== 'z' ||
        event.ctrlKey === event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        !(target instanceof Element) ||
        target.closest('[role="dialog"]') !== dialog ||
        target.closest(
          'input, textarea, select, [role="textbox"], [role="combobox"], [contenteditable]:not([contenteditable="false"])'
        )
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) button.click();
    }
    dialog.addEventListener('keydown', handleKeyDown);
    return () => dialog.removeEventListener('keydown', handleKeyDown);
  }, []);
  return (
    <Button
      ref={ref}
      size="sm"
      disabled={disabled}
      onClick={onUndo}
      aria-keyshortcuts="Control+Z Meta+Z"
      title="Undo last point (Ctrl+Z or ⌘Z)"
    >
      Undo last point
    </Button>
  );
}
