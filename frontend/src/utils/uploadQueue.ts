export interface QueuedTask<T> {
  run: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

export function createUploadQueue<T>(maxConcurrent: number) {
  let running = 0;
  const queue: QueuedTask<T>[] = [];

  function processNext() {
    if (running >= maxConcurrent || queue.length === 0) return;
    const task = queue.shift();
    if (!task) return;
    running++;
    task
      .run()
      .then((value) => {
        task.resolve(value);
      })
      .catch((err) => {
        task.reject(err);
      })
      .finally(() => {
        running--;
        processNext();
      });
  }

  function enqueue(run: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push({ run, resolve, reject });
      processNext();
    });
  }

  return { enqueue };
}
