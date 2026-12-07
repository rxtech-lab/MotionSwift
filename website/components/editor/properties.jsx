'use client';
import {useState} from 'react';
import {ChevronRight, Pencil, Plus, Trash2} from 'lucide-react';
import {ContextMenu} from 'radix-ui';
import {addableProperties, layerProperties, propertyInput} from '../../lib/editor/properties.mjs';
import {Dialog, openKeyboardMenu} from './shell';

const readOnlyLabels = {animated:'Animated', bound:'Bound', computed:'Computed', static:'Code'};

function PropertyRow({property, onOpen}) {
  const {key, label, value, raw, control, kind} = property;
  const shown = value ?? raw;
  const row = <><span className="ms-property-label">{label}</span>
    {shown !== undefined && <span className="ms-property-value" title={String(shown)}>{shown}</span>}</>;
  if (!control || kind !== 'static') {
    return <div className="ms-property-row" title={raw}>{row}<span className="ms-property-kind">{readOnlyLabels[kind]}</span></div>;
  }
  const edit = () => onOpen('property', key);
  return <ContextMenu.Root modal={false}>
    <ContextMenu.Trigger asChild>
      <button className="ms-property-row" type="button" aria-label={'Edit ' + label} aria-keyshortcuts="Shift+F10"
        onClick={edit} onKeyDown={openKeyboardMenu}>{row}<ChevronRight size={12} aria-hidden="true"/></button>
    </ContextMenu.Trigger>
    <ContextMenu.Portal>
      <ContextMenu.Content className="ms-layer-menu" aria-label={'Actions for ' + label} collisionPadding={8}>
        <ContextMenu.Item onSelect={edit}><Pencil size={14} aria-hidden="true"/>Edit property</ContextMenu.Item>
        <ContextMenu.Separator/>
        <ContextMenu.Item className="ms-layer-menu-delete" onSelect={() => onOpen('deleteProperty', key)}>
          <Trash2 size={14} aria-hidden="true"/>Delete property
        </ContextMenu.Item>
      </ContextMenu.Content>
    </ContextMenu.Portal>
  </ContextMenu.Root>;
}

export function LayerProperties({scene, layer, onOpen}) {
  const groups = new Map();
  for (const property of layerProperties(scene, layer)) {
    if (!groups.has(property.group)) groups.set(property.group, []);
    groups.get(property.group).push(property);
  }
  const canAdd = addableProperties(scene, layer).length > 0;
  if (!groups.size && !canAdd) return null;

  return <section className="ms-section ms-layer-properties" aria-label="Layer properties">
    <div className="ms-section-head">
      <h3>Properties</h3>
      {canAdd && <button className="ms-tool" aria-label="Add property" title="Add property" onClick={() => onOpen('property')}>
        <Plus size={14} aria-hidden="true"/>
      </button>}
    </div>
    {[...groups].map(([group, properties]) => <div className="ms-property-group" key={group}>
      <h4>{group}</h4>
      {properties.map(property => <PropertyRow key={property.key} property={property} onOpen={onOpen}/>)}
    </div>)}
  </section>;
}

function pickerHex(value) {
  if (/^#[\da-f]{6}([\da-f]{2})?$/i.test(value)) return value.slice(0,7);
  if (/^#[\da-f]{3,4}$/i.test(value)) return '#' + [...value.slice(1,4)].map(channel => channel.repeat(2)).join('');
  const rgb = /^rgba?\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})(?:,|\))/i.exec(value);
  if (rgb) return '#' + rgb.slice(1).map(channel => Math.min(255, Number(channel)).toString(16).padStart(2,'0')).join('');
  return '#ffffff';
}

function ValueFields({property}) {
  const initial = propertyInput(property);
  const [value, setValue] = useState(initial.value);
  const {control, min, max, choices} = property;

  if (control === 'color') return <div className="ms-property-fields ms-property-color">
    <label>Color<input type="color" value={pickerHex(value)} onChange={event => setValue(event.target.value)}/></label>
    <label>Color value<input name="value" value={value} onChange={event => setValue(event.target.value)} required maxLength={240}/></label>
  </div>;
  if (control === 'options') return <label>Value<select name="value" defaultValue={initial.value} required>
    {!choices.includes(initial.value) && <option value={initial.value} disabled>{initial.value}</option>}
    {choices.map(choice => <option key={choice}>{choice}</option>)}
  </select></label>;
  if (control === 'text') return <label>Value<input name="value" defaultValue={initial.value} required maxLength={240}/></label>;

  const number = <label>{control === 'opacity' ? 'Opacity (0–1)' : 'Value'}
    <input name="value" type="number" min={min} max={max} step="any" value={value}
      onChange={event => setValue(event.target.value)} required/>
  </label>;
  if (control === 'length') return <div className="ms-property-fields">
    {number}<label>Unit<select name="unit" defaultValue={initial.unit}>
      <option value="px">Pixels (px)</option><option value="%">Percent (%)</option>
    </select></label>
  </div>;
  if (control === 'opacity') return <>{number}
    <input aria-label="Opacity slider" type="range" min={0} max={1} step="0.01" value={value === '' ? 1 : value}
      onChange={event => setValue(event.target.value)}/>
  </>;
  return number;
}

export function PropertyDialog({scene, layer, propertyKey, session, close, notify}) {
  const adding = propertyKey === undefined;
  const choices = adding ? addableProperties(scene, layer) : layerProperties(scene, layer);
  const [key, select] = useState(propertyKey ?? '');
  const [error, setError] = useState('');
  const property = choices.find(choice => choice.key === key);

  function submit(event) {
    event.preventDefault();
    if (!property) return;
    const form = new FormData(event.currentTarget);
    try {
      if (session.changeLayerProperty(scene.id, layer.id, key, {input:form.get('value'), unit:form.get('unit')})) {
        notify(adding ? 'Property added' : 'Property updated');
      }
      close();
    } catch (error) { setError(error.message); }
  }

  return <Dialog title={adding ? 'Add property' : 'Edit ' + (property?.label ?? 'property')} onClose={close}>
    <form onSubmit={submit}>
      {adding && <label>Property<select required value={key} onChange={event => {select(event.target.value);setError('');}}>
        <option value="" disabled>Choose a property</option>
        {choices.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}
      </select></label>}
      {property && <ValueFields key={key} property={property}/>}
      {error && <p role="alert">{error}</p>}
      <div className="ms-dialog-actions">
        <button type="button" onClick={close}>Cancel</button>
        <button className="ms-primary" disabled={!property}>{adding ? 'Add property' : 'Apply'}</button>
      </div>
    </form>
  </Dialog>;
}

export function DeletePropertyDialog({scene, layer, propertyKey, session, close, notify}) {
  const [error, setError] = useState('');
  const property = layerProperties(scene, layer).find(item => item.key === propertyKey);

  function submit(event) {
    event.preventDefault();
    try {
      session.changeLayerProperty(scene.id, layer.id, propertyKey, null);
      notify('Property deleted');
      close();
    } catch (error) { setError(error.message); }
  }

  return <Dialog title={'Delete ' + (property?.label ?? 'property') + '?'} onClose={close}>
    <form onSubmit={submit}>
      <p>{layer.binding ? 'Undo restores this property.' : 'The layer will use its default value.'}</p>
      {error && <p role="alert">{error}</p>}
      <div className="ms-dialog-actions">
        <button type="button" onClick={close}>Cancel</button>
        <button className="ms-danger">Delete property</button>
      </div>
    </form>
  </Dialog>;
}
