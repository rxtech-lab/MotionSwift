import {openShowcaseWasm} from './showcase-wasm.mjs';

let render;

self.onmessage = async ({data}) => {
  try {
    if (data.binary) {
      render = await openShowcaseWasm(data);
      self.postMessage({ready:true});
      return;
    }
    // Copy out of the WASM heap before transferring the pixels to the canvas.
    const pixels = render(data.scene).slice();
    self.postMessage({frame:data.frame,pixels}, [pixels.buffer]);
  } catch (error) {
    self.postMessage({error:error.message});
  }
};
