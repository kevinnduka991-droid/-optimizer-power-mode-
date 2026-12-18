import AsyncStorage from '@react-native-async-storage/async-storage';

const QUEUE_KEY = 'optimizer.queue.v1';

export interface QueuedRequest {
  key: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  prefer?: string;
  createdAt: number;
  attempts: number;
  nextAt: number;
}

/**
 * Small persistent outbox. Every item has a client-generated key, so a retry
 * after a lost response cannot create a second row.
 */
export class OfflineQueue {
  private items: QueuedRequest[] = [];
  private loaded = false;
  private readonly max: number;
  private lastDrop = 0;

  constructor(max = 250) {
    this.max = max;
  }

  async load(): Promise<void> {
    if (this.loaded) {
      return;
    }
    this.loaded = true;
    try {
      const raw = await AsyncStorage.getItem(QUEUE_KEY);
      if (!raw) {
        return;
      }
      const parsed = JSON.parse(raw) as QueuedRequest[];
      if (Array.isArray(parsed)) {
        this.items = parsed.filter(
          item =>
            item &&
            typeof item.key === 'string' &&
            typeof item.path === 'string' &&
            typeof item.createdAt === 'number',
        );
      }
    } catch {
      this.items = [];
    }
  }

  async save(): Promise<void> {
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(this.items));
  }

  list(): QueuedRequest[] {
    return [...this.items].sort((a, b) => a.createdAt - b.createdAt);
  }

  size(): number {
    return this.items.length;
  }

  /** True when older items had to be discarded to respect the cap. */
  hadToDrop(): boolean {
    return this.lastDrop > 0;
  }

  /** Forget everything in memory and storage (used by Delete my data). */
  async reset(): Promise<void> {
    this.items = [];
    this.loaded = false;
    this.lastDrop = 0;
    try {
      await AsyncStorage.removeItem(QUEUE_KEY);
    } catch {
      // Best effort; Delete my data also clears AsyncStorage.
    }
  }

  takeDropCount(): number {
    const n = this.lastDrop;
    this.lastDrop = 0;
    return n;
  }

  async enqueue(
    request: Omit<QueuedRequest, 'createdAt' | 'attempts' | 'nextAt'>,
  ): Promise<void> {
    await this.load();
    if (this.items.some(item => item.key === request.key)) {
      return;
    }
    // Monotonic timestamps keep "close the old session" ahead of "open the
    // new one" even when both are queued inside the same millisecond.
    const newest = this.items.reduce(
      (max, item) => Math.max(max, item.createdAt),
      0,
    );
    this.items.push({
      ...request,
      createdAt: Math.max(Date.now(), newest + 1),
      attempts: 0,
      nextAt: 0,
    });
    if (this.items.length > this.max) {
      const overflow = this.items.length - this.max;
      this.items.sort((a, b) => a.createdAt - b.createdAt);
      this.items.splice(0, overflow);
      this.lastDrop += overflow;
    }
    await this.save();
  }

  async remove(key: string): Promise<void> {
    const before = this.items.length;
    this.items = this.items.filter(item => item.key !== key);
    if (this.items.length !== before) {
      await this.save();
    }
  }

  async defer(key: string, attempts: number, nextAt: number): Promise<void> {
    const item = this.items.find(entry => entry.key === key);
    if (!item) {
      return;
    }
    item.attempts = attempts;
    item.nextAt = nextAt;
    await this.save();
  }

  async clear(): Promise<void> {
    this.items = [];
    await this.save();
  }
}

export const outbox = new OfflineQueue();

export function backoffMs(attempts: number): number {
  const base = Math.min(15_000 * Math.pow(2, Math.max(0, attempts - 1)), 15 * 60_000);
  return base + Math.floor(Math.random() * 3_000);
}
