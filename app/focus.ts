export function focusAfterRender(target: () => HTMLElement | null, block?: ScrollLogicalPosition) {
  const from = document.activeElement;
  requestAnimationFrame(() => {
    if (document.activeElement !== from && document.activeElement !== document.body) return;
    const element = target();
    if (!element?.getClientRects().length) return;
    if (block) element.scrollIntoView({ block });
    element.focus({ preventScroll: !!block });
  });
}
