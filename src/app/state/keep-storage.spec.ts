import { closePad, openPad } from './browser-storage';
import { askToKeep, forgetAsked } from './keep-storage';

describe('Asking the browser to keep the saves', () => {
  const day = 86_400_000;
  const persist = vi.fn(async () => false);
  let persisted = false;

  beforeEach(() => {
    localStorage.clear();
    forgetAsked();
    persist.mockClear();
    persisted = false;
    vi.stubGlobal('navigator', { storage: { persist, persisted: async () => persisted } });
  });
  afterEach(() => {
    closePad();
    vi.unstubAllGlobals();
    forgetAsked();
  });

  it('asks once a visit, and again only after a month', async () => {
    const now = 100 * day;
    await askToKeep(now);
    await askToKeep(now);
    expect(persist).toHaveBeenCalledTimes(1);
    forgetAsked();
    await askToKeep(now + 29 * day);
    expect(persist).toHaveBeenCalledTimes(1);
    forgetAsked();
    await askToKeep(now + 31 * day);
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it('does not ask when they are kept already, or in the tutorial', async () => {
    persisted = true;
    await askToKeep();
    persisted = false;
    forgetAsked();
    openPad({});
    await askToKeep();
    expect(persist).not.toHaveBeenCalled();
  });

  it('does without in browsers that cannot', async () => {
    vi.stubGlobal('navigator', {});
    await expect(askToKeep()).resolves.toBeUndefined();
  });
});
