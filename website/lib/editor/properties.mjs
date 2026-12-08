import {catalog} from '@motionswift/wasm';
import showcaseStyles from '../../public/examples/properties.json' with {type:'json'};
import {textStyleDefaults} from './edits.mjs';

const styles = new Map();
const define = (keys, group, control, settings) => {
  for (const key of keys.split(' ')) {
    const name = key.replace(/[A-Z]/g, letter => ' ' + letter.toLowerCase());
    styles.set(key, {key, label:name[0].toUpperCase() + name.slice(1), group, control, ...settings});
  }
};
define('left top right bottom inset margin marginTop marginRight marginBottom marginLeft', 'Layout', 'length');
define('width height minWidth minHeight maxWidth maxHeight padding paddingTop paddingRight paddingBottom paddingLeft gap rowGap columnGap flexBasis',
  'Layout', 'length', {min:0});
define('flexGrow flexShrink', 'Layout', 'number', {min:0});
define('borderRadius', 'Appearance', 'length', {min:0});
define('borderWidth borderTopWidth borderRightWidth borderBottomWidth borderLeftWidth', 'Appearance', 'number', {min:0});
define('background backgroundColor borderColor borderTopColor borderRightColor borderBottomColor borderLeftColor', 'Appearance', 'color');
define('opacity', 'Appearance', 'opacity', {min:0, max:1, initial:1});
define('color', 'Text', 'color');
define('fontSize', 'Text', 'number', {min:0, initial:16});
define('letterSpacing', 'Text', 'number');
define('fontFamily', 'Text', 'text', {initial:'sans-serif'});
define('transform', 'Transform', 'text', {initial:'none'});

const options = (key, group, choices) => define(key, group, 'options', {choices:choices.split(' ')});
options('position', 'Layout', 'relative absolute');
options('display', 'Layout', 'flex inline-flex none');
options('flexDirection', 'Layout', 'row column row-reverse column-reverse');
options('flexWrap', 'Layout', 'nowrap wrap');
options('justifyContent', 'Layout', 'flex-start center flex-end space-between space-around space-evenly');
options('alignItems alignSelf', 'Layout', 'stretch flex-start center flex-end baseline');
options('objectFit', 'Layout', 'fill contain cover');
options('overflow', 'Layout', 'visible hidden');
options('borderStyle borderTopStyle borderRightStyle borderBottomStyle borderLeftStyle', 'Appearance', 'none solid hidden');
options('fontWeight', 'Text', 'normal bold 100 200 300 400 500 600 700 800 900');
options('fontStyle', 'Text', 'normal italic');
options('textAlign', 'Text', 'left center right start end justify');
options('whiteSpace', 'Text', 'normal nowrap pre pre-wrap');
options('textTransform', 'Text', 'none uppercase lowercase');

const dimensions = ['width','height'].map(key => ({...styles.get(key), control:'number', max:8192}));
const opaqueColor = {...styles.get('color'), opaque:true};
const builtin = {
  shape:[...dimensions, {key:'radius', label:'Corner radius', group:'Appearance', control:'number', min:0, max:8192},
    {...opaqueColor, label:'Fill color', group:'Appearance'}],
  text:[{...styles.get('fontSize'), min:1, max:1024}, opaqueColor],
  video:dimensions,
};

export function builtinPropertyDefault(project, scene, layer, key) {
  const template = layer.source && catalog[scene.composition]?.layers?.find(item => item.source === layer.source);
  if (template && Object.hasOwn(template, key)) return template[key];
  if (layer.kind === 'video') return project[key];
  return textStyleDefaults[key] ?? 0;
}

function sourceStyles(scene, layer) {
  if (scene.bindings && layer.binding && Object.hasOwn(showcaseStyles, layer.stamp)) return showcaseStyles[layer.stamp];
}

export function layerProperties(scene, layer) {
  const source = sourceStyles(scene, layer);
  if (!source) {
    const definitions = layer.binding ? [] : builtin[layer.kind] ?? [];
    return definitions.filter(({key}) => !layer.removedProperties?.includes(key)).map(definition => {
      const raw = layer.expressions?.[definition.key];
      const computed = Object.hasOwn(layer.expressions ?? {}, definition.key);
      return {...definition, kind:computed ? 'computed' : 'static', raw, value:computed ? undefined : layer[definition.key]};
    });
  }

  const overrides = scene.styleOverrides?.[layer.stamp] ?? {};
  const declarations = new Map(source.declarations.map(declaration => [declaration.key, declaration]));
  const properties = new Map(source.properties.map(property => [property.key, property]));
  for (const [key, value] of Object.entries(overrides)) {
    if (value === null) properties.delete(key);
    else if (properties.has(key)) properties.set(key, {...properties.get(key), value});
    else properties.set(key, {key, kind:'static', value});
  }
  return [...properties.values()].map(property => {
    const definition = styles.get(property.key);
    const declaration = declarations.get(property.key);
    const field = {...definition, ...property, label:declaration?.label ?? definition?.label ?? property.key,
      group:declaration?.group ?? definition?.group ?? 'Style'};
    if (field.group === 'Component Props' || (field.key === 'background' && /gradient\(|url\(/i.test(field.value))) {
      field.control = undefined;
    } else if (['length','number'].includes(field.control) && !Number.isFinite(Number(propertyInput(field).value))) {
      field.control = 'text';
    }
    return field;
  });
}

export function addableProperties(scene, layer) {
  if (!layer.binding) {
    return (builtin[layer.kind] ?? []).filter(({key}) => layer.removedProperties?.includes(key))
      .map(property => ({...property, value:layer[property.key]}));
  }
  if (!sourceStyles(scene, layer)?.editable) return [];
  const existing = new Set(layerProperties(scene, layer).map(property => property.key));
  return [...styles.values()].filter(property => !existing.has(property.key))
    .sort((a,b) => a.label.localeCompare(b.label));
}

export function propertyInput(property) {
  const value = String(property.value ?? property.initial ?? property.choices?.[0] ?? (property.control === 'color' ? '#ffffff' : 0));
  const unit = property.control === 'length' && value.endsWith('%') ? '%' : 'px';
  return {unit, value:property.control === 'length' ? value.replace(/(?:px|%)$/, '') : value};
}

export function propertyValue(property, input, unit) {
  const value = String(input ?? '').trim();
  if (!value || value.length > 240) throw Error('Enter a property value');
  const {control, min, max} = property;
  if (control === 'length' || control === 'number' || control === 'opacity') {
    const number = Number(value);
    if (!Number.isFinite(number) || number < (min ?? -8192) || number > (max ?? 8192)) {
      throw Error(`Enter a number between ${min ?? -8192} and ${max ?? 8192}`);
    }
    return control === 'length' && unit === '%' ? `${number}%` : number;
  }
  if (control === 'options') {
    if (!property.choices.includes(value)) throw Error('Choose an available value');
    return value;
  }
  if (control === 'color') {
    const valid = property.opaque ? /^#[\da-f]{6}$/i.test(value) : CSS.supports('color', value);
    if (!valid) throw Error(property.opaque ? 'Enter a six-digit hex color' : 'Enter a valid CSS color');
    return value;
  }
  const cssKey = property.key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
  if (!CSS.supports(cssKey, value)) {
    throw Error(`Enter a valid ${property.label.toLowerCase()}`);
  }
  return value;
}

export function applyLayerProperty(next, scene, layer, key, draft) {
  const removing = draft === null;
  const existing = layerProperties(scene, layer).find(item => item.key === key);
  const property = existing ?? (!removing && addableProperties(scene, layer).find(item => item.key === key));
  if (!property?.control || (property.kind && property.kind !== 'static')) throw Error('This property is controlled by code');
  const value = removing ? null : propertyValue(property, draft.input, draft.unit);
  if (!removing && value === existing?.value) return false;
  if (layer.binding) {
    scene.styleOverrides ??= {};
    (scene.styleOverrides[layer.stamp] ??= {})[key] = value;
  } else if (removing) {
    // The renderer needs concrete geometry and colours for built-in layers.
    layer[key] = builtinPropertyDefault(next, scene, layer, key);
    (layer.removedProperties ??= []).push(key);
  } else {
    layer[key] = value;
    if (layer.removedProperties) {
      layer.removedProperties = layer.removedProperties.filter(removed => removed !== key);
      if (!layer.removedProperties.length) delete layer.removedProperties;
    }
  }
  return true;
}
