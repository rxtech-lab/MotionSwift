import React, {useEffect, useState} from 'react';
import {Composition, cancelRender, continueRender, delayRender, registerRoot} from 'remotion';

function errorMessage(action: () => string) {
  try { action(); return 'accepted'; } catch (error) { return (error as Error).message; }
}

function WebGlobals() {
  const [result, setResult] = useState('');
  useEffect(() => {
    const handle = delayRender('decode response bodies');
    const bytes = Uint8Array.of(0, 65, 195, 169, 240, 159, 140, 141, 0).subarray(1, 8);
    Promise.all([new Response(bytes).text(), new Response('{"label":"雪"}').json()]).then(([text, json]) => {
      setResult(JSON.stringify({
        encoded: Array.from(new TextEncoder().encode('Aé🌍')).join(','),
        decoded: new TextDecoder().decode(bytes),
        malformed: new TextDecoder().decode(Uint8Array.of(255)),
        responseText: text,
        responseJSON: json.label,
        base64: btoa(String.fromCharCode(0, 128, 255)),
        binary: Array.from(atob('AID/'), ch => ch.charCodeAt(0)).join(','),
        invalidAtob: errorMessage(() => atob('***')),
        invalidBtoa: errorMessage(() => btoa('雪')),
      }));
      continueRender(handle);
    }).catch(cancelRender);
  }, []);
  return <span>{result}</span>;
}

registerRoot(() => <Composition id="WebGlobals" component={WebGlobals} width={32} height={32} fps={1} durationInFrames={1}/>);
