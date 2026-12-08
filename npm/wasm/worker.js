function requests(channel, dispose, onFailure, timeout) {
  const requests = new Map();
  let next = 0, failure;
  function stop(reason = 'Renderer released') {
    if (failure) return;
    failure = Error(reason);
    dispose();
    for (const wait of requests.values()) {
      clearTimeout(wait.timer);
      wait.reject(failure);
    }
    requests.clear();
  }
  channel.onmessageerror = () => stop(onFailure);
  channel.onmessage = ({data}) => {
    if (!data || data.workerFailed) return stop(onFailure);
    const wait = requests.get(data.id);
    if (!wait) return;
    requests.delete(data.id);
    clearTimeout(wait.timer);
    if (Object.hasOwn(data, 'error')) wait.reject(Error(data.error));
    else wait.resolve(data.result ?? data.frames);
  };
  return {
    request(payload) {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        const id = next++;
        const timer = timeout && setTimeout(() => stop('Composition took too long to compile or render'), timeout);
        requests.set(id, {resolve, reject, timer});
        try { channel.postMessage({...payload, id}); }
        catch (error) { requests.delete(id); clearTimeout(timer); reject(error); }
      });
    },
    release: stop,
  };
}

export function frameWorker(url) {
  const worker = new Worker(url);
  const message = 'Could not load MotionRuntime worker ' + url;
  const renderer = requests(worker, () => worker.terminate(), message);
  worker.onerror = () => renderer.release(message);
  return renderer;
}

// The frame receives only the compiler bundle and a private message port. User code runs in
// its blob worker with an opaque origin and a policy that blocks network requests.
const isolatedHost = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'">
<script>
addEventListener('message', function connect(event) {
  if (event.source !== parent || !event.ports.length) return;
  removeEventListener('message', connect);
  const port = event.ports[0];
  try {
    const url = URL.createObjectURL(new Blob([event.data], {type:'text/javascript'}));
    const worker = new Worker(url);
    port.onmessage = event => worker.postMessage(event.data);
    worker.onmessage = event => port.postMessage(event.data);
    worker.onerror = worker.onmessageerror = () => port.postMessage({workerFailed:true});
  } catch { port.postMessage({workerFailed:true}); }
});
</script>`;

export async function isolatedFrameWorker(url, signal) {
  const response = await fetch(url, {signal});
  if (!response.ok) throw Error('Could not load MotionRuntime compiler (HTTP ' + response.status + ')');
  const bundle = await response.text();
  signal?.throwIfAborted();
  const frame = document.createElement('iframe');
  const {port1,port2} = new MessageChannel();
  frame.hidden = true;
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.srcdoc = isolatedHost;
  frame.onload = () => frame.contentWindow.postMessage(bundle, '*', [port2]);
  document.body.append(frame);
  return requests(port1, () => {port1.close();frame.remove();}, 'Could not start the isolated MotionRuntime compiler', 10000);
}
