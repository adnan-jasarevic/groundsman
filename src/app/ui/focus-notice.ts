import { afterNextRender, DOCUMENT, Injector } from '@angular/core';

/**
 * After a change that took the pressed button off the page: on to the notice, which
 * says what happened and holds its Undo. Leaves the focus alone when it's still on something.
 */
export function focusNotice(injector: Injector): void {
  const doc = injector.get(DOCUMENT);
  afterNextRender(
    () => {
      if (doc.activeElement !== doc.body) return;
      doc.querySelector<HTMLElement>('.notice')?.focus({ preventScroll: true });
    },
    { injector },
  );
}
