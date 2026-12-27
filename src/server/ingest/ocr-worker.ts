type Terminable = { terminate(): Promise<unknown> };

// Keep at most one idle worker per process. Never share a worker between
// owners, concurrent requests, or jobs following a failed recognition.
export function createOcrCache<T extends Terminable>(
  start: () => Promise<T>,
  idleMs = 30_000,
  maxDocuments = 8,
) {
  type Entry = { worker: T; owner: string | undefined; uses: number };
  let idle: Entry | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function dispose() {
    const entry = idle;
    idle = undefined;
    clearTimeout(timer);
    await entry?.worker.terminate();
  }

  async function acquire(owner?: string) {
    let entry: Entry;
    if (idle && owner && idle.owner === owner) {
      clearTimeout(timer);
      entry = idle;
      idle = undefined;
    } else {
      entry = { worker: await start(), owner, uses: 0 };
    }
    let released = false;
    return {
      worker: entry.worker,
      async release(success: boolean) {
        if (released) return;
        released = true;
        if (!success || !owner || ++entry.uses >= maxDocuments || idle) {
          await entry.worker.terminate();
          return;
        }
        idle = entry;
        timer = setTimeout(() => {
          void dispose().catch(() => undefined);
        }, idleMs);
        timer.unref();
      },
    };
  }
  return { acquire, dispose };
}
