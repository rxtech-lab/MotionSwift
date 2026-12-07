export function frameWorker(url) {
  const worker = new Worker(url);
  const requests = new Map();
  let next = 0, failure;
  function stop(reason) {
    failure = Error(reason);
    worker.terminate();
    for (const wait of requests.values()) wait.reject(failure);
    requests.clear();
  }
  worker.onerror = () => stop('Could not load MotionRuntime worker ' + url);
  worker.onmessage = ({data}) => {
    const wait = requests.get(data.id);
    if (!wait) return;
    requests.delete(data.id);
    if (Object.hasOwn(data, 'error')) wait.reject(Error(data.error));
    else wait.resolve(data.result ?? data.frames);
  };
  return {
    request(payload) {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        const id = next++;
        requests.set(id, {resolve, reject});
        try { worker.postMessage({...payload, id}); }
        catch (error) { requests.delete(id); reject(error); }
      });
    },
    release() { stop('Renderer released'); },
  };
}
