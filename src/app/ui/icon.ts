import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

// One authored set: 24px grid, 1.75 stroke, round caps.
const PATHS = {
  close: 'M6 6l12 12M18 6L6 18',
  alert: 'M12 4l9 16H3L12 4zM12 10v4M12 17.5v.01',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  hourglass: 'M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9',
  refresh: 'M20 11a8 8 0 00-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0014.5 4.5L20 16M20 20v-4h-4',
  device: 'M4 5h16v11H4zM9 20h6M12 16v4',
  target: 'M12 20a8 8 0 100-16 8 8 0 000 16zM12 15a3 3 0 100-6 3 3 0 000 6zM12 2v3M12 19v3M2 12h3M19 12h3',
  bench: 'M4 12h16M6 12v6M18 12v6M5 8h14',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  upload: 'M12 15V4M7 9l5-5 5 5M4 15v5h16v-5',
  file: 'M14 3H6v18h12V7l-4-4zM14 3v4h4',
  chevron: 'M7 10l5 5 5-5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  download: 'M12 4v11M7 10l5 5 5-5M4 20h16',
  stack: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  chat: 'M4 5h16v11h-9l-4 4v-4H4zM8 9h8M8 12h5',
  exit: 'M14 4h5v16h-5M3 12h11M10 8l4 4-4 4',
  loan: 'M4 9h14l-3.5-3.5M20 15H6l3.5 3.5',
  pitch: 'M4 4h16v16H4zM4 12h16M12 15a3 3 0 100-6 3 3 0 000 6z',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  gear: 'M10.3 3.500h3.400l.5 2.500 1.700 1 2.400-.8 1.700 2.900-1.900 1.700v2.400l1.900 1.700-1.700 2.900-2.400-.8-1.700 1-.5 2.500h-3.400l-.5-2.500-1.700-1-2.400.8L4 14.900l1.900-1.700v-2.400L4 9.100l1.700-2.900 2.400.8 1.700-1 .5-2.500zM12 14.700a2.700 2.700 0 100-5.400 2.700 2.700 0 000 5.400z',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114.1 1.9c-.9.7-1.6 1.2-1.6 2.3M12 17v.01',
} as const;

export type IconName = keyof typeof PATHS;

@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'icon', 'aria-hidden': 'true' },
  template: `<svg viewBox="0 0 24 24" [attr.width]="size()" [attr.height]="size()" fill="none"
    stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
    <path [attr.d]="d()" /></svg>`,
  styles: `:host { display: inline-flex; flex: none; }`,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(16);
  protected readonly d = computed(() => PATHS[this.name()]);
}
