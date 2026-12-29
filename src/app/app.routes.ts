import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { DepthChart } from './depth-chart/depth-chart';
import { PlanStore } from './state/plan-store';

const hasSquad = () => inject(PlanStore).hasSave() || inject(Router).createUrlTree(['/import']);

const home = () => (inject(PlanStore).hasSave() ? '/depth-chart' : '/import');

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
