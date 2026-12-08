import {z} from 'zod';
import {applyOperations} from './edits.mjs';
import {applyLayerProperty,layerProperties,propertyInput,propertyValue} from './properties.mjs';

const boundedText = z.string().trim().min(1).max(100);
const base = {
  id:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  label:boundedText,
  target:z.strictObject({layerId:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).optional(),property:boundedText}),
};
const option = z.strictObject({value:z.string().min(1).max(240),label:boundedText,
  description:z.string().max(180).optional()});
const setting = z.discriminatedUnion('type',[
  z.strictObject({...base,type:z.literal('TextField')}),
  z.strictObject({...base,type:z.literal('Choice'),options:z.array(option).min(2).max(20)}),
  z.strictObject({...base,type:z.literal('Slider'),min:z.number(),max:z.number(),step:z.number().positive()}),
]);
const spec = z.strictObject({version:z.literal(1),settings:z.array(setting).max(24)});
export const emptyInspectorSettings = {version:1,settings:[]};

export function inspectorSettings(scene) {
  const parsed = spec.safeParse(scene.inspectorSettings);
  return parsed.success ? parsed.data : emptyInspectorSettings;
}

export function editableTargets(scene) {
  return [
    {property:{key:'background',label:'Background',kind:'static',control:'color',opaque:true,value:scene.background}},
    ...scene.layers.flatMap(layer => [
      ...(layer.kind === 'text' ? [{layer,property:{key:'text',label:'Text',control:'text',value:layer.text}}] : []),
      ...layerProperties(scene,layer).filter(property => property.kind === 'static' && property.control)
        .map(property => ({layer,property})),
    ]),
  ];
}

function targetKey(layerId,property) {
  return (layerId ?? '')+':'+property;
}

function indexedTargets(scene) {
  return new Map(editableTargets(scene).map(target => [targetKey(target.layer?.id,target.property.key),target]));
}

export function suggestedSetting({layer,property},label,used) {
  const slug = (property.key.replace(/[^a-zA-Z0-9_-]/g,'-') || 'setting').slice(0,60);
  let id = slug;
  for (let i=2;used.has(id);i++) id = slug+'-'+i;
  const base = {id,label,target:{...(layer && {layerId:layer.id}),property:property.key}};
  if (property.control === 'options') return {...base,type:'Choice',options:property.choices.map(value => ({label:value,value}))};
  if (property.control === 'opacity') return {...base,type:'Slider',min:0,max:1,step:.01};
  return {...base,type:'TextField'};
}

export function readInspectorControls(scene,configuration=inspectorSettings(scene)) {
  const targets = indexedTargets(scene);
  return configuration.settings.map(({target,...control}) => {
    const resolved = targets.get(targetKey(target.layerId,target.property));
    if (!resolved || !allows(resolved.property,control)) return {control};
    const {property,layer} = resolved;
    const input = propertyInput(property);
    const value = control.type === 'Slider' ? Number(input.value) : input.value;
    return {control:control.type === 'TextField' ? {...control,maxLength:240} : control,value,property,layer,unit:input.unit};
  });
}

function allows(property,control) {
  if (control.type === 'Slider') {
    return ['length','number','opacity'].includes(property.control) &&
      control.min >= (property.min ?? -8192) && control.max <= (property.max ?? 8192) &&
      control.min < control.max && control.step <= control.max-control.min;
  }
  if (control.type === 'TextField') return property.control !== 'options';
  if (property.control === 'options') return control.options.every(option => property.choices.includes(option.value));
  return true;
}

export function validateInspectorSettings(scene,input) {
  const parsed = spec.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw Error((first.path.join('.') || 'Settings')+' · '+first.message);
  }
  const targets = new Set(), ids = new Set();
  const config = parsed.data;
  for (const [index,entry] of readInspectorControls(scene,config).entries()) {
    const {id,label,target} = config.settings[index];
    const key = targetKey(target.layerId,target.property);
    if (targets.has(key) || ids.has(id)) throw Error('Each setting needs a unique ID and target.');
    if (!entry.property) throw Error(label+' · Choose an editable target compatible with this control.');
    if (entry.control.type === 'Choice') {
      const options = entry.control.options;
      if (new Set(options.map(option => option.value)).size !== options.length) throw Error(label+' · Choice values must be distinct.');
      if (entry.layer?.kind !== 'text' || entry.property.key !== 'text') {
        for (const option of options) propertyValue(entry.property,option.value,entry.unit);
      }
    }
    targets.add(key);
    ids.add(id);
  }
  return config;
}

function validSliderValue({min,max,step},value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return false;
  const increments = (value-min)/step;
  return Number.isFinite(increments) && Math.abs(increments-Math.round(increments)) < 1e-6;
}

export function applyInspectorValues(project,sceneId,changes) {
  const scene = project.scenes.find(item => item.id === sceneId);
  if (!scene) throw Error('This scene is no longer in the project.');
  const current = new Map(readInspectorControls(scene).map(entry => [entry.control.id,entry]));
  const operations = [];
  const styles = [];
  for (const [id,value] of changes) {
    const entry = current.get(id);
    if (!entry?.property) throw Error('A setting target is no longer editable.');
    const {control,property,layer,unit} = entry;
    if (value === entry.value) continue;
    if (control.type === 'Slider' && !validSliderValue(control,value)) throw Error(control.label+' · Choose a value in range.');
    if (control.type === 'Choice' && !control.options.some(option => option.value === value)) throw Error(control.label+' · Choose an available option.');
    if (!layer) operations.push({op:'set_scene',sceneId,background:propertyValue(property,value,unit)});
    else if (property.key === 'text' && layer.kind === 'text') operations.push({op:'set_text',layerId:layer.id,text:value});
    else styles.push({layerId:layer.id,key:property.key,input:value,unit});
  }
  if (!operations.length && !styles.length) return project;
  const next = operations.length ? applyOperations(project,operations) : structuredClone(project);
  const targetScene = next.scenes.find(item => item.id === sceneId);
  let changed = operations.length > 0;
  for (const {layerId,key,input,unit} of styles) {
    const layer = targetScene.layers.find(item => item.id === layerId);
    changed = applyLayerProperty(next,targetScene,layer,key,{input,unit}) || changed;
  }
  if (!changed) return project;
  next.revision = project.revision+1;
  return next;
}
