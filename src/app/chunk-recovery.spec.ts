import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withNavigationErrorHandler } from '@angular/router';
import {
  claimReload,
  isChunkError,
  MissingScreen,
  recoverFromMissingChunk,
  RELOAD_GAP_MS,
} from './chunk-recovery';
import { SaveLibrary } from './state/save-library';

const missing = () =>
  new TypeError('Failed to fetch dynamically imported module: http://localhost/chunk-old.js');

describe('Chunk recovery', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it.each([
    'Failed to fetch dynamically imported module: https://example.com/chunk-a.js',
    'error loading dynamically imported module: https://example.com/chunk-a.js',
    'Importing a module script failed.',
    "'text/html' is not a valid JavaScript MIME type.",
  ])('recognises "%s"', (message) => {
    expect(isChunkError(new TypeError(message))).toBe(true);
  });

  it('leaves other errors alone', () => {
    expect(isChunkError(new TypeError('x is not a function'))).toBe(false);
    expect(isChunkError('Importing a module script failed.')).toBe(false);
    expect(isChunkError(undefined)).toBe(false);
  });

  it('allows one reload, then none until the gap has passed', () => {
    const now = 1_800_000_000_000;
    expect(claimReload(() => sessionStorage, now)).toBe(true);
    expect(claimReload(() => sessionStorage, now + RELOAD_GAP_MS - 1)).toBe(false);
    expect(claimReload(() => sessionStorage, now + RELOAD_GAP_MS)).toBe(true);
  });

  it('never reloads when the time cannot be stored', () => {
    const blocked = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
    expect(claimReload(blocked, Date.now())).toBe(false);
  });

  describe('in the router', () => {
    let load: ReturnType<typeof vi.fn<(url: string) => void>>;
    let failure: Error;

    async function visit(url: string) {
      await TestBed.inject(Router)
        .navigateByUrl(url)
        .catch(() => undefined);
      await new Promise((done) => setTimeout(done));
    }

    beforeEach(() => {
      load = vi.fn<(url: string) => void>();
      failure = missing();
      TestBed.configureTestingModule({
        providers: [
          provideRouter(
            [{ path: 'squad', loadComponent: () => Promise.reject(failure) }],
            withNavigationErrorHandler((e) => recoverFromMissingChunk(e, load)),
          ),
        ],
      });
    });

    afterEach(() => vi.restoreAllMocks());

    it('loads the target address in full, once', async () => {
      await visit('/squad?season=2027#top');
      expect(load.mock.calls).toEqual([['/squad?season=2027#top']]);
      expect(TestBed.inject(MissingScreen).url()).toBeNull();
      await visit('/squad');
      expect(load).toHaveBeenCalledTimes(1);
      expect(TestBed.inject(MissingScreen).url()).toBe('/squad');
    });

    it('does nothing for other errors', async () => {
      failure = new Error('Something else');
      await visit('/squad');
      expect(load).not.toHaveBeenCalled();
      expect(TestBed.inject(MissingScreen).url()).toBeNull();
    });

    it('asks instead of reloading offline', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      await visit('/squad');
      expect(load).not.toHaveBeenCalled();
      expect(TestBed.inject(MissingScreen).url()).toBe('/squad');
    });

    it('asks instead of reloading while changes are not being stored', async () => {
      TestBed.inject(SaveLibrary).problem.set('full');
      await visit('/squad');
      expect(load).not.toHaveBeenCalled();
      expect(TestBed.inject(MissingScreen).url()).toBe('/squad');
    });
  });
});
