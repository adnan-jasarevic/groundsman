import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withInMemoryScrolling, withNavigationErrorHandler } from '@angular/router';
import { routes } from './app.routes';
import { recoverFromMissingChunk } from './chunk-recovery';
import { WhatsNewStore } from './whats-new/whats-new-store';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAppInitializer(() => inject(WhatsNewStore).start()),
    // New screens open at the top; back/forward restores where you were; #topic links scroll to it.
    provideRouter(
      routes,
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      withNavigationErrorHandler((error) => recoverFromMissingChunk(error)),
    )
  ]
};
