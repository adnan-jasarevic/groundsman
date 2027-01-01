import { inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FakeAccount, reply } from '../../testing/fake-account';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { Player, SaveFile } from '../domain/models';
import { closePad, forgetRefused, openPad } from '../state/browser-storage';
import { PlanStore, SAVE } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { StoredPlans } from '../state/save-storage';
import { Sync } from './sync';
import { deviceName, fingerprint } from './sync-state';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined, id: 'mine', name: 'Mine' };
const other: SaveFile = { ...mine, id: 'other', name: 'Other' };
const added: Player = { ...mine.players[0], id: 'new', name: 'Marek Sild', added: true };
const withNew = (save: SaveFile): SaveFile => ({ ...save, players: [...save.players, added] });

describe('Sync', () => {
  let account: FakeAccount;
  let store: PlanStore;
  let library: SaveLibrary;
  let sync: Sync;

  /** Opens the app, on what the browser has. */
  const open = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: SAVE, useFactory: () => inject(SaveLibrary).active() }],
    });
    library = TestBed.inject(SaveLibrary);
    store = TestBed.inject(PlanStore);
    sync = TestBed.inject(Sync);
  };
  const names = () =>
    library
      .saves()
      .map((s) => s.name)
      .sort();
  const signIn = () => sync.check();
  const uploads = () => account.calls.filter((c) => c.startsWith('PUT'));
  /** The next request that this matches gets this answer, and only once it is let go. */
  const hold = (call: RegExp, body: unknown, status = 200) => {
    let letGo!: () => void;
    const gate = new Promise<void>((done) => (letGo = done));
    let held = false;
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      if (held || !call.test(`${init.method} ${path.replace('/api/', '')}`)) {
        return account.fetch(path, init);
      }
      held = true;
      await gate;
      return reply(body, status);
    });
    return letGo;
  };
  /** Signed in with one save, and nothing left to do. */
  const settled = async () => {
    store.applyImport(mine, [], true);
    TestBed.tick();
    await signIn();
    account.calls.length = 0;
  };

  beforeEach(() => {
    localStorage.clear();
    forgetRefused();
    account = new FakeAccount();
    vi.stubGlobal('fetch', account.fetch);
    open();
  });
  afterEach(() => {
    closePad();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    forgetRefused();
  });

  describe('signing in', () => {
    it('sends nothing for someone who never signed in', async () => {
      store.applyImport(mine, [], true);
      sync.start();
      await sync.sync();
      expect(account.calls).toEqual([]);
    });

    it('adds every save of this browser to the account', async () => {
      library.add([{ save: other, plans: null }]);
      store.applyImport(mine, [], true);
      await signIn();
      expect(account.names()).toEqual(['Mine', 'Other']);
      expect(sync.signedIn()).toBe(true);
      expect(sync.email()).toBe('ann@example.com');
      expect(sync.syncedAt()).not.toBeNull();
    });

    it('gets the saves of the account, and opens one when there was none', async () => {
      account.put(mine);
      await signIn();
      expect(names()).toEqual(['Mine']);
      expect(store.save().name).toBe('Mine');
      expect(uploads()).toEqual([]);
    });

    it('takes a save that is the same on both sides as one', async () => {
      account.put(mine);
      store.applyImport(mine, [], true);
      TestBed.tick();
      await signIn();
      expect(names()).toEqual(['Mine']);
      expect(uploads()).toEqual([]);
    });

    it('starts over with another account, also one with the same address', async () => {
      await settled();
      account.rows.clear();
      account.user = { id: 'u2', email: 'ann@example.com' };
      account.put({ ...mine, name: 'Theirs' });
      await signIn();
      // Version 1 of the new account isn't version 1 of the old one.
      expect(names()).toEqual(['Mine (from another device)', 'Theirs']);
      expect(account.names()).toEqual(names());
    });

    it('knows when accounts are not offered, or there is no API at all', async () => {
      account.available = false;
      account.user = null;
      await sync.check();
      expect(sync.available()).toBe(false);

      open();
      account.once(
        /me/,
        () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } }),
      );
      await sync.check();
      expect(sync.available()).toBe(false);
    });
  });

  describe('changes', () => {
    beforeEach(settled);

    it('go to the account a few seconds later, together', async () => {
      vi.useFakeTimers();
      store.savePlayer(added);
      store.rename('mine', 'Renamed');
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(1000);
      expect(uploads()).toEqual([]);
      await vi.advanceTimersByTimeAsync(6000);
      expect(uploads()).toEqual(['PUT saves/mine']);
      expect(account.save('mine')!.name).toBe('Renamed');
      expect(account.save('mine')!.players.some((p) => p.id === 'new')).toBe(true);
    });

    it('to the depth chart go along', async () => {
      store.move('p24', null, 'st', 0);
      await sync.sync();
      expect(account.plans('mine')!.plans[store.formationId()].slots['st'][0]).toBe('p24');
    });

    it('are not made by looking at another formation', async () => {
      store.setFormation(store.formations().at(-1)!.id);
      TestBed.tick();
      await sync.sync();
      expect(uploads()).toEqual([]);
    });

    it('from another device show up in the open save, on the same formation', async () => {
      const formation = store.formations().at(-1)!.id;
      store.setFormation(formation);
      account.put(withNew(mine));
      await sync.sync();
      expect(store.byId().has('new')).toBe(true);
      expect(store.formationId()).toBe(formation);
      expect(store.notice()).toBe('Up to date with your other device');
      expect(uploads()).toEqual([]);
      open();
      expect(store.formationId()).toBe(formation);
      expect(store.byId().has('new')).toBe(true);
    });

    it('from another device bring its lineups and its plan', async () => {
      const plans: StoredPlans = {
        formationId: '4231w',
        tiers: 4,
        plans: { '4231w': { formationId: '4231w', tiers: 4, slots: { st: ['p01'] } } },
      };
      account.put(mine, plans);
      await sync.sync();
      expect(store.tiers()).toBe(4);
      expect(library.entry('mine')!.plans!.plans['4231w'].slots['st']).toEqual(['p01']);
    });

    it('made while an upload runs are sent right after it', async () => {
      store.savePlayer(added);
      account.once(/PUT/, () => {
        store.rename('mine', 'Meanwhile');
        void sync.sync();
      });
      await sync.sync();
      expect(account.save('mine')!.name).toBe('Meanwhile');
      expect(sync.isChanged('mine')).toBe(false);
    });

    it('wait for the connection', async () => {
      store.savePlayer(added);
      account.once(/GET saves$/, () => 'no-answer');
      await sync.sync();
      expect(sync.problem()).toBe('offline');
      expect(sync.isChanged('mine')).toBe(true);
      window.dispatchEvent(new Event('online'));
      await sync.sync();
      expect(sync.problem()).toBeNull();
      expect(account.save('mine')!.players.some((p) => p.id === 'new')).toBe(true);
    });
  });

  describe('a save changed on two devices', () => {
    beforeEach(settled);

    it('is kept twice, and whoever works on it carries on with their own', async () => {
      store.savePlayer(added);
      account.put({ ...mine, name: 'Theirs' });
      await sync.sync();
      expect(names()).toEqual(['Mine (from another device)', 'Theirs']);
      expect(account.names()).toEqual(names());
      expect(store.save().name).toBe('Mine (from another device)');
      expect(store.byId().has('new')).toBe(true);
      expect(account.save('mine')!.players.some((p) => p.id === 'new')).toBe(false);
      expect(sync.news()).toContain('was also changed on another device');
      account.calls.length = 0;
      await sync.sync();
      expect(uploads()).toEqual([]);
    });

    it('is noticed also when the other device is first by a moment', async () => {
      store.savePlayer(added);
      account.once(/PUT/, () => account.put({ ...mine, name: 'Theirs' }));
      await sync.sync();
      expect(account.names()).toEqual(['Mine (from another device)', 'Theirs']);
    });

    it('keeps the depth chart of each', async () => {
      store.move('p24', null, 'st', 0);
      account.put(mine, { formationId: '4231w', tiers: 5, plans: {} });
      await sync.sync();
      const copy = library.saves().find((s) => s.id !== 'mine')!;
      expect(library.entry(copy.id)!.plans!.plans[store.formationId()].slots['st'][0]).toBe('p24');
      expect(library.entry('mine')!.plans!.tiers).toBe(5);
    });

    it('is one after all when both made the same change', async () => {
      store.savePlayer(added);
      account.put(store.save());
      await sync.sync();
      expect(names()).toEqual(['Mine']);
    });

    it('is not one that was only sent without hearing back', async () => {
      store.savePlayer(added);
      account.once(/PUT/, () => 'no-answer');
      await sync.sync();
      expect(sync.problem()).toBe('offline');
      store.rename('mine', 'Later');
      await sync.sync();
      expect(names()).toEqual(['Later']);
      expect(account.names()).toEqual(['Later']);
    });
  });

  describe('deleting', () => {
    beforeEach(settled);

    it('everywhere takes it out of the account', async () => {
      sync.removeEverywhere('mine');
      await sync.sync();
      expect(names()).toEqual([]);
      expect(account.names()).toEqual([]);
      expect(store.hasSave()).toBe(false);
    });

    it('everywhere is told to the account later when offline', async () => {
      account.once(/GET saves$/, () => 'no-answer');
      sync.removeEverywhere('mine');
      await sync.sync();
      open();
      await signIn();
      expect(names()).toEqual([]);
      expect(account.names()).toEqual([]);
    });

    it('everywhere spares what another device changed since', async () => {
      account.put(withNew(mine));
      sync.removeEverywhere('mine');
      await sync.sync();
      expect(names()).toEqual(['Mine']);
      expect(store.byId().has('new')).toBe(true);
      expect(sync.news()).toContain("wasn't deleted");
    });

    it('everywhere knows its own change that was sent without hearing back', async () => {
      store.savePlayer(added);
      account.once(/PUT/, () => 'no-answer');
      await sync.sync();
      sync.removeEverywhere('mine');
      await sync.sync();
      expect(names()).toEqual([]);
      expect(account.names()).toEqual([]);
      expect(sync.news()).toBe('');
    });

    it('everywhere knows its own first upload without an answer, also after a reload', async () => {
      library.add([{ save: other, plans: null }]);
      account.once(/PUT/, () => 'no-answer');
      await sync.sync();
      account.once(/GET saves$/, () => 'no-answer');
      sync.removeEverywhere('other');
      await sync.sync();
      open();
      await signIn();
      expect(names()).toEqual(['Mine']);
      expect(account.names()).toEqual(['Mine']);
      expect(sync.news()).toBe('');
    });

    it('everywhere spares what another device made of an upload without an answer', async () => {
      store.rename('mine', 'Sent');
      account.once(/PUT/, () => 'no-answer');
      await sync.sync();
      account.put(withNew(mine));
      sync.removeEverywhere('mine');
      await sync.sync();
      expect(names()).toEqual(['Mine']);
      expect(store.byId().has('new')).toBe(true);
      expect(sync.news()).toContain("wasn't deleted");
    });

    it('everywhere spares a change that arrives while it looks at its own upload', async () => {
      store.rename('mine', 'Sent');
      account.once(/PUT/, () => 'no-answer');
      await sync.sync();
      account.once(/DELETE/, () => account.put(withNew(mine)));
      sync.removeEverywhere('mine');
      await sync.sync();
      expect(account.names()).toEqual(['Mine']);
      expect(store.byId().has('new')).toBe(true);
    });

    it('everywhere still works from what an older Groundsman stored', async () => {
      account.once(/GET saves$/, () => 'no-answer');
      sync.removeEverywhere('mine');
      await sync.sync();
      const state = JSON.parse(localStorage.getItem('groundsman.sync')!);
      state.deleting = { mine: { version: 1, name: 'Mine' } };
      localStorage.setItem('groundsman.sync', JSON.stringify(state));
      open();
      await signIn();
      expect(account.names()).toEqual([]);
    });

    it('everywhere holds for a save that is just being uploaded', async () => {
      library.add([{ save: other, plans: null }]);
      account.once(/PUT saves\/other/, () => sync.removeEverywhere('other'));
      await sync.sync();
      expect(account.names()).toEqual(['Mine']);
      expect(names()).toEqual(['Mine']);
    });

    it('from this device leaves it in the account, to get back later', async () => {
      expect(await sync.removeHere('mine')).toBe(true);
      await sync.sync();
      expect(names()).toEqual([]);
      expect(account.names()).toEqual(['Mine']);
      expect(sync.away()).toEqual([{ id: 'mine', name: 'Mine' }]);
      await sync.bringBack('mine');
      expect(names()).toEqual(['Mine']);
      expect(sync.away()).toEqual([]);
    });

    it('from this device is over once a backup brings the save back', async () => {
      const entry = store.entry();
      await sync.removeHere('mine');
      library.add([entry]);
      // At once, also without a connection.
      expect(sync.away()).toEqual([]);
      await sync.sync();
      expect(JSON.parse(localStorage.getItem('groundsman.sync')!).away).toEqual({});
      expect(names()).toEqual(['Mine']);
      expect(account.names()).toEqual(['Mine']);
    });

    it('from this device is refused while the account lacks the latest changes', async () => {
      store.savePlayer(added);
      account.once(/GET saves$/, () => 'no-answer');
      expect(await sync.removeHere('mine')).toBe(false);
      expect(names()).toEqual(['Mine']);
    });

    it('on another device reaches this one', async () => {
      account.delete('mine');
      await sync.sync();
      expect(names()).toEqual([]);
      expect(sync.news()).toBe('Mine was deleted on another device');
    });

    it('on another device spares what was changed here', async () => {
      store.savePlayer(added);
      account.delete('mine');
      await sync.sync();
      expect(names()).toEqual(['Mine']);
      expect(account.save('mine')!.players.some((p) => p.id === 'new')).toBe(true);
    });
  });

  describe('what it leaves alone', () => {
    beforeEach(settled);

    it('is a save a newer Groundsman made, which it reads only once', async () => {
      const text = JSON.stringify({ app: 'groundsman', kind: 'backup', version: 3, saves: [{}] });
      account.rows.set('mine', { version: 2, text });
      await sync.sync();
      await sync.sync();
      expect(sync.saveProblems().get('mine')).toBe('newer');
      expect(account.rows.get('mine')).toEqual({ version: 2, text });
      expect(names()).toEqual(['Mine']);
      expect(account.calls.filter((c) => c === 'GET saves/mine')).toHaveLength(1);
    });

    it('is a save with parts it would have to leave out', async () => {
      const bad = { ...mine, players: [{ ...mine.players[0], homegrown: 'galaxy' as never }] };
      account.put(bad);
      await sync.sync();
      expect(sync.saveProblems().get('mine')).toBe('newer');
      expect(store.save().players).toHaveLength(mine.players.length);
    });

    it('is a save that is too big, until it changes', async () => {
      store.savePlayer(added);
      account.once(/PUT/, () => reply({ error: 'save-too-big' }, 413));
      await sync.sync();
      await sync.sync();
      expect(sync.saveProblems().get('mine')).toBe('save-too-big');
      expect(uploads()).toHaveLength(1);
      store.rename('mine', 'Smaller');
      await sync.sync();
      expect(sync.saveProblems().size).toBe(0);
      expect(account.names()).toEqual(['Smaller']);
    });

    it('is everything while the browser stores nothing', async () => {
      account.put(withNew(mine));
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
      store.rename('mine', 'Not stored');
      await sync.sync();
      expect(sync.problem()).toBe('not-stored');
      expect(uploads()).toEqual([]);
      expect(store.save().name).toBe('Not stored');
    });

    it('is a newer version the browser has no room for', async () => {
      account.put(withNew(mine));
      const real = Storage.prototype.setItem;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, v) {
        if (k === 'groundsman.save.mine') throw new DOMException('full', 'QuotaExceededError');
        real.call(this, k, v);
      });
      await sync.sync();
      expect(sync.problem()).toBe('not-stored');
      // Opened again later, the old squad must not go over the newer one.
      vi.restoreAllMocks();
      forgetRefused();
      open();
      await signIn();
      expect(account.save('mine')!.players.some((p) => p.id === 'new')).toBe(true);
      expect(store.byId().has('new')).toBe(true);
    });

    it('is the tutorial, also when it starts halfway', async () => {
      store.savePlayer(added);
      account.once(/GET saves$/, () => openPad({}));
      await sync.sync();
      await sync.sync();
      expect(uploads()).toEqual([]);
      closePad();
      await sync.sync();
      expect(uploads()).toEqual(['PUT saves/mine']);
    });

    it('is the sample squad', async () => {
      await sync.signOut();
      localStorage.clear();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [{ provide: SAVE, useValue: FICTIONAL_SAVE }] });
      store = TestBed.inject(PlanStore);
      library = TestBed.inject(SaveLibrary);
      sync = TestBed.inject(Sync);
      account.rows.clear();
      account.user = { id: 'u1', email: 'ann@example.com' };
      await signIn();
      expect(account.rows.size).toBe(0);
    });
  });

  describe('signing out', () => {
    beforeEach(settled);

    it('keeps the saves here and in the account, and picks up again later', async () => {
      expect(await sync.signOut()).toBe(true);
      store.savePlayer(added);
      await sync.sync();
      expect(sync.signedIn()).toBe(false);
      expect(uploads()).toEqual([]);
      account.user = { id: 'u1', email: 'ann@example.com' };
      await signIn();
      expect(names()).toEqual(['Mine']);
      expect(account.save('mine')!.players.some((p) => p.id === 'new')).toBe(true);
    });

    describe.each(['signOut', 'removeAccount'] as const)('with %s while it syncs', (leave) => {
      it.each([/GET saves$/, /PUT/])('stops that without a warning, at %s', async (call) => {
        store.savePlayer(added);
        let left: Promise<boolean> | undefined;
        account.once(call, () => void (left = sync[leave]()));
        await sync.sync();
        expect(await left).toBe(true);
        expect(sync.signedIn()).toBe(false);
        expect(sync.problem()).toBeNull();
        expect(sync.news()).toBe('');
        expect(names()).toEqual(['Mine']);
      });
    });

    it('keeps a late answer away from another account that signed in meanwhile', async () => {
      store.savePlayer(added);
      const late = hold(/PUT/, { version: 2 });
      const old = sync.sync();
      // Halfway the upload.
      await vi.waitFor(() => expect(localStorage.getItem('groundsman.sync')).toContain('sending'));
      await sync.signOut();
      account.rows.clear();
      account.user = { id: 'u2', email: 'ben@example.com' };
      account.put(mine);
      account.put({ ...mine, name: 'Theirs' });
      const signedIn = signIn();
      await vi.waitFor(() => expect(sync.email()).toBe('ben@example.com'));
      late();
      await Promise.all([old, signedIn]);
      // Version 2 of this account isn't the one that answer was about.
      expect(names()).toEqual(['Mine (from another device)', 'Theirs']);
      expect(account.names()).toEqual(names());
      expect(sync.problem()).toBeNull();
    });

    it('drops a late 401 after signing in to the same account again', async () => {
      const late = hold(/GET saves$/, { error: 'signed-out' }, 401);
      const old = sync.sync();
      await sync.signOut();
      account.user = { id: 'u1', email: 'ann@example.com' };
      const signedIn = signIn();
      await vi.waitFor(() => expect(sync.signedIn()).toBe(true));
      late();
      await Promise.all([old, signedIn]);
      expect(sync.signedIn()).toBe(true);
      expect(sync.problem()).toBeNull();
    });

    it('is not undone by a late answer to who is signed in', async () => {
      const late = hold(/GET me$/, { available: true, user: account.user });
      const asked = sync.check();
      await sync.signOut();
      late();
      await asked;
      expect(sync.signedIn()).toBe(false);
      expect(sync.problem()).toBeNull();
    });

    it('carries on when it needs a connection', async () => {
      account.once(/signout/, () => reply({}, 503));
      expect(await sync.signOut()).toBe(false);
      store.savePlayer(added);
      await sync.sync();
      expect(uploads()).toEqual(['PUT saves/mine']);
    });

    it('is noticed when it happened elsewhere', async () => {
      account.user = null;
      await sync.sync();
      expect(sync.signedIn()).toBe(false);
      expect(sync.problem()).toBe('signed-out');
      expect(names()).toEqual(['Mine']);
    });

    it('for good deletes the account and leaves the saves here', async () => {
      expect(await sync.removeAccount()).toBe(true);
      expect(account.rows.size).toBe(0);
      expect(sync.signedIn()).toBe(false);
      expect(names()).toEqual(['Mine']);
    });
  });
});

describe('fingerprint', () => {
  it('is the same whatever order the data is in, and another one when it changes', () => {
    const turned = Object.fromEntries(Object.entries(mine).reverse()) as unknown as SaveFile;
    const print = fingerprint({ save: mine, plans: null });
    expect(fingerprint({ save: turned, plans: null })).toBe(print);
    expect(fingerprint({ save: JSON.parse(JSON.stringify(mine)), plans: null })).toBe(print);
    expect(fingerprint({ save: { ...mine, name: 'Mine!' }, plans: null })).not.toBe(print);
  });
});

describe('deviceName', () => {
  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 20_0 like Mac OS X)', 5, 'iPhone'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 'iPad'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'Mac'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'Windows'],
    ['Mozilla/5.0 (Linux; Android 16)', 5, 'Android'],
    ['something else', 0, 'another device'],
  ])('reads %s', (agent, touch, name) => expect(deviceName(agent, touch)).toBe(name));
});
