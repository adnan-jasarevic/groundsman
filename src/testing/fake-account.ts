import { SaveFile } from '../app/domain/models';
import { makeBackup, parseBackup } from '../app/state/backup';
import { StoredPlans } from '../app/state/save-storage';

interface Row {
  version: number;
  text: string | null;
}

/** An account on the server, following the API's rules, for specs. Stands in for fetch. */
export class FakeAccount {
  readonly rows = new Map<string, Row>();
  readonly calls: string[] = [];
  available = true;
  user: { id: string; email: string } | null = { id: 'u1', email: 'ann@example.com' };
  /** What goes wrong with the next request that this matches. */
  private readonly faults: { call: RegExp; act: () => Response | 'no-answer' | void }[] = [];

  /** What another device does: stores a save on top of the newest version. */
  put(save: SaveFile, plans: StoredPlans | null = null): void {
    const version = (this.rows.get(save.id)?.version ?? 0) + 1;
    this.rows.set(save.id, { version, text: JSON.stringify(makeBackup([{ save, plans }])) });
  }

  delete(id: string): void {
    this.rows.set(id, { version: this.rows.get(id)!.version + 1, text: null });
  }

  save(id: string): SaveFile | null {
    const text = this.rows.get(id)?.text;
    return text ? parseBackup(text)[0].save : null;
  }

  plans(id: string): StoredPlans | null {
    return parseBackup(this.rows.get(id)!.text!)[0].plans;
  }

  names(): string[] {
    return [...this.rows.keys()].flatMap((id) => this.save(id)?.name ?? []).sort();
  }

  /** Once: `act` runs before the request is dealt with, and may answer in its place. */
  once(call: RegExp, act: () => Response | 'no-answer' | void): void {
    this.faults.push({ call, act });
  }

  readonly fetch = async (input: unknown, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? 'GET';
    const path = String(input).replace('/api/', '');
    const call = `${method} ${path}`;
    this.calls.push(call);
    const i = this.faults.findIndex((f) => f.call.test(call));
    const outcome = i < 0 ? undefined : this.faults.splice(i, 1)[0].act();
    if (outcome instanceof Response) return outcome;
    const answer = this.answer(method, path, init);
    if (outcome === 'no-answer') throw new TypeError('Failed to fetch');
    return answer;
  };

  private answer(method: string, path: string, init: RequestInit): Response {
    if (path === 'me') return reply({ available: this.available, user: this.user });
    if (!this.user) return reply({ error: 'signed-out' }, 401);
    if (path === 'signout') {
      this.user = null;
      return reply({ ok: true });
    }
    if (path === 'account') {
      this.rows.clear();
      this.user = null;
      return reply({ ok: true });
    }
    if (path === 'saves') {
      const saves = [...this.rows].map(([id, { version, text }]) => ({
        id,
        version,
        updatedAt: 0,
        deleted: text === null,
      }));
      return reply({ saves });
    }
    const id = path.replace('saves/', '');
    const row = this.rows.get(id);
    if (method === 'GET') {
      if (!row?.text) return reply({ error: 'not-found' }, 404);
      return new Response(row.text, {
        headers: { 'Content-Type': 'application/json', 'X-Save-Version': String(row.version) },
      });
    }
    const seen = Number(new Headers(init.headers).get('X-Save-Version'));
    if (seen !== (row?.version ?? 0)) {
      return reply({ error: 'conflict', version: row?.version ?? 0, deleted: !row?.text }, 409);
    }
    const text = method === 'PUT' ? String(init.body) : null;
    this.rows.set(id, { version: seen + 1, text });
    return reply({ version: seen + 1 });
  }
}

export function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
