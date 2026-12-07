import {catalog, totalFrames} from '@motionswift/wasm';

export const textStyleDefaults = {fontSize:32, color:'#f5f4e9'};

const id = {type:'string', pattern:'^[a-zA-Z0-9_-]{1,80}$'};
const name = {type:'string', minLength:1, maxLength:100};
const text = {type:'string', maxLength:240, pattern:'^[^\\r\\n]*$'};
const position = {type:'integer', minimum:-2048, maximum:2048};
const start = {type:'integer', minimum:0, maximum:17999};
const duration = {type:'integer', minimum:1, maximum:18000};
const color = {type:'string', pattern:'^#[0-9a-fA-F]{6}$'};
const entrance = {type:'string', enum:['none','rise']};
function operation(op, fields, required = Object.keys(fields)) {
  return {type:'object', additionalProperties:false, properties:{op:{const:op}, ...fields}, required:['op',...required]};
}
const operations = [
  operation('create_scene',{sceneId:id, name, duration, background:color},['sceneId','name','duration']),
  operation('create_text',{sceneId:id, layerId:id, text, x:position, y:position, from:start, duration, entrance},
    ['sceneId','layerId','text','x','y','from','duration']),
  operation('set_text',{layerId:id, text}),
  operation('set_position',{layerId:id, x:position, y:position},['layerId']),
  operation('set_timing',{layerId:id, from:start, duration}),
  operation('set_entrance',{layerId:id, entrance}),
  operation('set_scene',{sceneId:id, name, duration, background:color},['sceneId']),
  operation('rename_layer',{layerId:id, name}),
  operation('reorder_layer',{layerId:id, targetLayerId:id, placement:{type:'string',enum:['before','after']}}),
  operation('remove_layer',{layerId:id}),
];

function batchSchema(items) {
  return {type:'object', additionalProperties:false, required:['operations'], properties:{
    operations:{type:'array', minItems:1, maxItems:32, items},
  }};
}

export const editTool = {kind:'custom', name:'apply_scene_edit',
  description:'Apply one atomic batch of local scene edits. Frame bounds are inclusive at the start and exclusive at the end. Use the supplied IDs. Choose fresh IDs for new scenes and layers. Omit expression-driven coordinates.',
  inputSchema:batchSchema({oneOf:operations})};

const operationNames = operations.map(({properties}) => properties.op.const);
const operationFields = Object.assign({}, ...operations.map(({properties}) => properties));

// Give the model a flat schema with an explicit operation enum. Studio checks each operation's fields.
export const flowcyEditTool = {
  ...editTool,
  description:[
    editTool.description,
    'Set op to one of the exact names below. Include only the fields listed for that operation.',
    ...operations.map(({properties, required}) => {
      const fields = Object.keys(properties).filter(key => key !== 'op')
        .map(key => required.includes(key) ? key : key + ' (optional)');
      return properties.op.const + ' uses ' + fields.join(', ') + '.';
    }),
    'Use set_text for an existing title. Use create_text to add a title and choose entrance "rise" to animate it.',
  ].join('\n'),
  inputSchema:batchSchema({type:'object', additionalProperties:false, required:['op'], properties:{
    ...operationFields, op:{type:'string', enum:operationNames},
  }}),
};

function checkInput(input, schema) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid edit');
  if (Object.keys(input).some(key => !Object.hasOwn(schema.properties,key))) throw Error('Unknown edit property');
  if (schema.required.some(key => !Object.hasOwn(input,key))) throw Error('Missing edit property');
  for (const [key, value] of Object.entries(input)) {
    if (key === 'op') continue;
    const rule = schema.properties[key];
    const valid = rule.type === 'integer'
      ? Number.isInteger(value) && value >= rule.minimum && value <= rule.maximum
      : typeof value === 'string' && value.length <= (rule.maxLength ?? 240) && value.length >= (rule.minLength ?? 0)
        && (!rule.pattern || new RegExp(rule.pattern).test(value)) && (!rule.enum || rule.enum.includes(value));
    if (!valid) throw Error('Invalid ' + key);
  }
}

function checkOperation(change) {
  const schema = operations.find(s => s.properties.op.const === change?.op);
  if (!schema) throw Error('Unsupported scene operation');
  checkInput(change,schema);
}

export function isSceneOperation(change) {
  try { checkOperation(change); return true; }
  catch { return false; }
}

function inside(scene, from, length) {
  if (from + length > scene.duration) throw Error('Layer ends after the scene');
}

export function applyOperations(project, batch) {
  if (!Array.isArray(batch) || !batch.length || batch.length > 32) throw Error('Expected 1–32 scene operations');
  const next = structuredClone(project);
  const ids = new Set(next.scenes.flatMap(s => [s.id,...s.layers.map(l => l.id)]));
  function fresh(value) {
    if (ids.has(value)) throw Error('This ID is already in use');
    ids.add(value);
  }
  for (const change of batch) {
    checkOperation(change);
    if (change.op === 'create_scene') {
      if (next.scenes.length >= 64 || totalFrames(next) + change.duration > 18000) throw Error('Project duration or scene limit reached');
      fresh(change.sceneId);
      next.scenes.push({id:change.sceneId, name:change.name, duration:change.duration, composition:'Blank',
        background:change.background ?? catalog.Blank.background,layers:[]});
      continue;
    }
    const scene = change.sceneId ? next.scenes.find(s => s.id === change.sceneId)
      : next.scenes.find(s => s.layers.some(l => l.id === change.layerId));
    if (!scene) throw Error('Unknown scene or layer ID');
    if (change.op === 'set_scene') {
      const {op, sceneId, ...fields} = change;
      if (!Object.keys(fields).length) throw Error('Choose a scene property');
      if (fields.duration !== undefined && (scene.layers.some(l => l.from + l.duration > fields.duration)
          || totalFrames(next) - scene.duration + fields.duration > 18000)) throw Error('Duration would cut off a layer or exceed the project limit');
      Object.assign(scene,fields);
      continue;
    }
    if (change.op === 'create_text') {
      if (scene.layers.length >= 128) throw Error('Scene layer limit reached');
      fresh(change.layerId);
      inside(scene,change.from,change.duration);
      scene.layers.push({id:change.layerId, name:'Text', kind:'text', text:change.text, ...textStyleDefaults,
        x:change.x,y:change.y,from:change.from,duration:change.duration,entrance:change.entrance ?? 'none', expressions:{}});
      continue;
    }
    const layer = scene.layers.find(l => l.id === change.layerId);
    switch (change.op) {
    case 'set_text':
      if (layer.kind !== 'text') throw Error('Select a text layer');
      layer.text = change.text;
      break;
    case 'set_position':
      if (change.x === undefined && change.y === undefined) throw Error('Choose a coordinate');
      for (const axis of ['x','y']) {
        if (change[axis] === undefined) continue;
        if (Object.hasOwn(layer.expressions,axis)) throw Error('Position ' + axis + ' is expression-driven');
        layer[axis] = change[axis];
      }
      break;
    case 'set_timing':
      inside(scene, change.from, change.duration);
      Object.assign(layer,{from:change.from,duration:change.duration});
      break;
    case 'set_entrance':
      if (layer.kind !== 'text') throw Error('Select a text layer');
      layer.entrance = change.entrance;
      break;
    case 'rename_layer': {
      const name = change.name.trim();
      if (!name) throw Error('Enter a layer name');
      layer.name = name;
      break;
    }
    case 'reorder_layer': {
      const target = scene.layers.find(item => item.id === change.targetLayerId);
      if (!target || target === layer) throw Error('Choose another layer in this scene');
      scene.layers.splice(scene.layers.indexOf(layer),1);
      const index = scene.layers.indexOf(target) + (change.placement === 'after' ? 1 : 0);
      scene.layers.splice(index,0,layer);
      break;
    }
    case 'remove_layer':
      scene.layers = scene.layers.filter(l => l !== layer);
      break;
    }
  }
  const used = new Set(next.scenes.flatMap(s => s.layers.map(l => l.assetId)));
  next.assets = next.assets.filter(a => used.has(a.id));
  next.playhead = Math.min(next.playhead,totalFrames(next)-1);
  next.revision++;
  return next;
}
