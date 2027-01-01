import { effect, inject, untracked } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { DepthChart } from './depth-chart/depth-chart';
import { PlanStore } from './state/plan-store';

const START = '/import';

const hasSquad = () => inject(PlanStore).hasSave() || inject(Router).createUrlTree([START]);

const home = () => (inject(PlanStore).hasSave() ? '/depth-chart' : START);

/**
 * The guard only looks when a screen is opened. This does the same for the one on screen
 * when the last save goes, such as by being deleted in another tab or on another device.
 */
export function leaveWithoutSave(): void {
  const store = inject(PlanStore);
  const router = inject(Router);
  // Once each time, or it would go on for ever when that screen can't be loaded.
  let left = false;
  effect(() => {
    if (store.hasSave()) {
      left = false;
      return;
    }
    // Closing the tutorial goes somewhere by itself, so wait and see where.
    if (left || router.currentNavigation()) return;
    let route = router.routerState.snapshot.root;
    while (route.firstChild) route = route.firstChild;
    if (!route.routeConfig?.canActivate?.includes(hasSquad)) return;
    left = true;
    // In place of the screen that is gone, so Back doesn't return to it.
    untracked(() => void router.navigate([START], { replaceUrl: true }));
  });
}

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: home,
  },
  {
    path: 'depth-chart',
    component: DepthChart,
    title: 'Depth chart · Groundsman',
    canActivate: [hasSquad],
  },
  {
    path: 'squad',
    loadComponent: () => import('./squad/squad-page').then((m) => m.SquadPage),
    title: 'Squad · Groundsman',
    canActivate: [hasSquad],
  },
  {
    path: 'season-timeline',
    loadComponent: () => import('./timeline/timeline-page').then((m) => m.TimelinePage),
    title: 'Season timeline · Groundsman',
    canActivate: [hasSquad],
  },
  {
    path: 'shortlist',
    loadComponent: () => import('./shortlist/shortlist-page').then((m) => m.ShortlistPage),
    title: 'Shortlist · Groundsman',
    canActivate: [hasSquad],
  },
  {
    path: 'import',
    loadComponent: () => import('./import/import-page').then((m) => m.ImportPage),
    title: 'Import from FM · Groundsman',
  },
  {
    path: 'saves',
    loadComponent: () => import('./saves/saves-page').then((m) => m.SavesPage),
    title: 'Saves & backup · Groundsman',
  },
  {
    path: 'settings',
    loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage),
    title: 'Settings · Groundsman',
  },
  {
    path: 'guide',
    loadComponent: () => import('./help/guide-page').then((m) => m.GuidePage),
    title: 'Guide · Groundsman',
  },
  {
    path: 'guide/versions',
    loadComponent: () => import('./whats-new/versions-page').then((m) => m.VersionsPage),
    title: 'Version history · Groundsman',
  },
  {
    path: 'guide/privacy',
    loadComponent: () => import('./help/privacy-page').then((m) => m.PrivacyPage),
    title: 'Privacy · Groundsman',
  },
  // Straight there: the router doesn't follow one redirect with another.
  { path: '**', redirectTo: home },
];
