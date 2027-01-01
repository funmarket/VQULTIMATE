import { useLayoutEffect, useRef } from 'react';

const SELECTOR = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex],summary,[contenteditable="true"]';

function stops(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>(SELECTOR)).filter(node =>
    node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[hidden],[inert],[aria-hidden="true"]') &&
    node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible');
}

/** Keyboard lifecycle for existing detail and nested sheet surfaces.
 * Keep the current overlay layout and portal stacking, without trapping focus
 * inside a covered parent when an independent child sheet is open.
 */
export function useDialogKeyboard(onClose: () => void, enabled = true) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const invoker = useRef<HTMLElement | null>(null);
  close.current = onClose;
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!enabled || !panel) return;
    if (!invoker.current || !invoker.current.isConnected) {
      invoker.current = document.activeElement instanceof HTMLElement && !panel.contains(document.activeElement) ? document.activeElement : null;
    }
    const trigger = invoker.current;
    const initial = panel.querySelector<HTMLElement>('[data-dialog-initial-focus]') ?? stops(panel)[0] ?? panel;
    initial.focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !panel.contains(event.target as Node)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = stops(panel);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (!first || !last) {
        event.preventDefault();
        panel.focus({ preventScroll: true });
      } else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    panel.addEventListener('keydown', handleKey);
    return () => {
      panel.removeEventListener('keydown', handleKey);
      // Wait for DOM removal and any replacement dialog to claim focus.
      queueMicrotask(() => {
        const active = document.activeElement;
        if (panel.isConnected) return;
        if (invoker.current === trigger) invoker.current = null;
        if (trigger?.isConnected && (active === document.body || panel.contains(active))) trigger.focus({ preventScroll: true });
      });
    };
  }, [enabled]);
  return ref;
}
