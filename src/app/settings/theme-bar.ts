import { ChangeDetectionStrategy, Component, DOCUMENT, inject } from '@angular/core';
import { ThemeStore } from '../state/theme';

/** Stays at the top of every screen while a theme is being tried out. */
@Component({
  selector: 'app-theme-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'try-bar', '[class.on]': '!!themes.trying()' },
  template: `
    <p class="sr-only" role="status">
      @if (themes.trying()) {
        Trying {{ themes.theme().name }}. Use this theme or go back at the top of the page.
      }
    </p>
    @if (themes.trying()) {
      <p class="try-text">
        Trying <b>{{ themes.theme().name }}</b><span class="try-more"
          >. Look around: it isn't kept until you use it.</span
        >
      </p>
      <button type="button" class="btn primary" (click)="done(true)">Use this theme</button>
      <button type="button" class="btn" (click)="done(false)">Go back</button>
    }
  `,
})
export class ThemeBar {
  protected readonly themes = inject(ThemeStore);
  private readonly doc = inject(DOCUMENT);

  protected done(keep: boolean): void {
    if (keep) this.themes.keep();
    else this.themes.goBack();
    // The buttons go away with the bar, so focus moves to the theme in use, or the way back to Settings.
    setTimeout(() => {
      const next =
        this.doc.querySelector<HTMLElement>('input[name="theme"]:checked') ??
        this.doc.querySelector<HTMLElement>('.rail-gear');
      next?.focus({ preventScroll: true });
    });
  }
}
