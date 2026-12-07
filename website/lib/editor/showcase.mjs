import examples from '../../public/examples/catalog.json' with {type:'json'};

export const showcaseExamples = examples;
export const crystalOrbitExample = showcaseExamples.find(item => item.id === 'CrystalOrbit');

export async function createShowcaseProject(example, id) {
  const response = await fetch('/examples/' + example.id + '.json');
  if (!response.ok) throw Error('Could not load ' + example.title);
  const layers = (await response.json()).map(layer => ({...layer, id:crypto.randomUUID()}));
  const {title:name, width, height, fps, previewFrame:playhead, durationInFrames:duration} = example;
  return {version:1, id, name, width, height, fps, playhead, revision:0, assets:[],
    scenes:[{id:crypto.randomUUID(), name, duration, composition:example.id, background:'#000000', layers,
      // Preserve original bindings after a layer is removed, so its source node stays hidden.
      bindings:Object.fromEntries(layers.map(layer => [layer.binding, {id:layer.id, stamp:layer.stamp}]))}]};
}
