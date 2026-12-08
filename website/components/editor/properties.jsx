'use client';
import {useState} from 'react';
import {ChevronRight, Pencil, Plus, Trash2} from 'lucide-react';
import {ContextMenu} from 'radix-ui';
import {addableProperties, layerProperties, propertyInput} from '../../lib/editor/properties.mjs';
import {Dialog, openKeyboardMenu} from './shell';

import {formatMessage} from '@/lib/i18n/messages.mjs';
import {useLocale} from '@/components/locale';

const readOnlyLabels = {animated:'readOnlyAnimated', bound:'readOnlyBound', computed:'readOnlyComputed', static:'readOnlyStatic'};
const groupLabels = {Layout:'layout',Appearance:'appearance',Text:'text',Transform:'transform'};

function propertyLabel(copy, property) {
  return property ? copy.propertyLabels[property.label] ?? property.label : copy.property.toLowerCase();
}

function PropertyRow({property, onOpen}) {
  const {copy} = useLocale();
  const {key, value, raw, control, kind} = property;
  const label = propertyLabel(copy, property);
  const shown = value ?? raw;
  const row = <><span className="ms-property-label">{label}</span>
    {shown !== undefined && <span className="ms-property-value" title={String(shown)}>{shown}</span>}</>;
  if (!control || kind !== 'static') {
    return <div className="ms-property-row" title={raw}>{row}<span className="ms-property-kind">{copy[readOnlyLabels[kind]]}</span></div>;
  }
  const edit = () => onOpen('property', key);
  return <ContextMenu.Root modal={false}>
    <ContextMenu.Trigger asChild>
      <button className="ms-property-row" type="button" aria-label={formatMessage(copy.editName,{name:label})} aria-keyshortcuts="Shift+F10"
        onClick={edit} onKeyDown={openKeyboardMenu}>{row}<ChevronRight size={12} aria-hidden="true"/></button>
    </ContextMenu.Trigger>
    <ContextMenu.Portal>
      <ContextMenu.Content className="ms-layer-menu" aria-label={formatMessage(copy.actionsFor,{name:label})} collisionPadding={8}>
        <ContextMenu.Item onSelect={edit}><Pencil size={14} aria-hidden="true"/>{copy.editProperty}</ContextMenu.Item>
        <ContextMenu.Separator/>
        <ContextMenu.Item className="ms-layer-menu-delete" onSelect={() => onOpen('deleteProperty', key)}>
          <Trash2 size={14} aria-hidden="true"/>{copy.deleteProperty}
        </ContextMenu.Item>
      </ContextMenu.Content>
    </ContextMenu.Portal>
  </ContextMenu.Root>;
}

export function LayerProperties({scene, layer, onOpen}) {
  const {copy} = useLocale();
  const groups = new Map();
  for (const property of layerProperties(scene, layer)) {
    if (!groups.has(property.group)) groups.set(property.group, []);
    groups.get(property.group).push(property);
  }
  const canAdd = addableProperties(scene, layer).length > 0;
  if (!groups.size && !canAdd) return null;

  return <section className="ms-section ms-layer-properties" aria-label={copy.layerProperties}>
    <div className="ms-section-head">
      <h3>{copy.properties}</h3>
      {canAdd && <button className="ms-tool" aria-label={copy.addProperty} title={copy.addProperty} onClick={() => onOpen('property')}>
        <Plus size={14} aria-hidden="true"/>
      </button>}
    </div>
    {[...groups].map(([group, properties]) => <div className="ms-property-group" key={group}>
      <h4>{copy[groupLabels[group]] ?? group}</h4>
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
  const {copy} = useLocale();
  const initial = propertyInput(property);
  const [value, setValue] = useState(initial.value);
  const {control, min, max, choices} = property;

  if (control === 'color') return <div className="ms-property-fields ms-property-color">
    <label>{copy.color}<input type="color" value={pickerHex(value)} onChange={event => setValue(event.target.value)}/></label>
    <label>{copy.colorValue}<input name="value" value={value} onChange={event => setValue(event.target.value)} required maxLength={240}/></label>
  </div>;
  if (control === 'options') return <label>{copy.value}<select name="value" defaultValue={initial.value} required>
    {!choices.includes(initial.value) && <option value={initial.value} disabled>{initial.value}</option>}
    {choices.map(choice => <option key={choice}>{choice}</option>)}
  </select></label>;
  if (control === 'text') return <label>{copy.value}<input name="value" defaultValue={initial.value} required maxLength={240}/></label>;

  const number = <label>{control === 'opacity' ? copy.opacityRange : copy.value}
    <input name="value" type="number" min={min} max={max} step="any" value={value}
      onChange={event => setValue(event.target.value)} required/>
  </label>;
  if (control === 'length') return <div className="ms-property-fields">
    {number}<label>{copy.unit}<select name="unit" defaultValue={initial.unit}>
      <option value="px">{copy.pixels}</option><option value="%">{copy.percent}</option>
    </select></label>
  </div>;
  if (control === 'opacity') return <>{number}
    <input aria-label={copy.opacitySlider} type="range" min={0} max={1} step="0.01" value={value === '' ? 1 : value}
      onChange={event => setValue(event.target.value)}/>
  </>;
  return number;
}

export function PropertyDialog({scene, layer, propertyKey, session, close, notify}) {
  const {copy} = useLocale();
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
        notify(adding ? copy.propertyAdded : copy.propertyUpdated);
      }
      close();
    } catch (error) { setError(error.message); }
  }

  return <Dialog title={adding ? copy.addProperty : formatMessage(copy.editName,{name:propertyLabel(copy,property)})} onClose={close}>
    <form onSubmit={submit}>
      {adding && <label>{copy.property}<select required value={key} onChange={event => {select(event.target.value);setError('');}}>
        <option value="" disabled>{copy.chooseProperty}</option>
        {choices.map(choice => <option key={choice.key} value={choice.key}>{propertyLabel(copy,choice)}</option>)}
      </select></label>}
      {property && <ValueFields key={key} property={property}/>}
      {error && <p role="alert">{error}</p>}
      <div className="ms-dialog-actions">
        <button type="button" onClick={close}>{copy.cancel}</button>
        <button className="ms-primary" disabled={!property}>{adding ? copy.addProperty : copy.apply}</button>
      </div>
    </form>
  </Dialog>;
}

export function DeletePropertyDialog({scene, layer, propertyKey, session, close, notify}) {
  const {copy} = useLocale();
  const [error, setError] = useState('');
  const property = layerProperties(scene, layer).find(item => item.key === propertyKey);

  function submit(event) {
    event.preventDefault();
    try {
      session.changeLayerProperty(scene.id, layer.id, propertyKey, null);
      notify(copy.propertyDeleted);
      close();
    } catch (error) { setError(error.message); }
  }

  return <Dialog title={formatMessage(copy.deletePropertyConfirm,{name:propertyLabel(copy,property)})} onClose={close}>
    <form onSubmit={submit}>
      <p>{layer.binding ? copy.restoreProperty : copy.propertyDefault}</p>
      {error && <p role="alert">{error}</p>}
      <div className="ms-dialog-actions">
        <button type="button" onClick={close}>{copy.cancel}</button>
        <button className="ms-danger">{copy.deleteProperty}</button>
      </div>
    </form>
  </Dialog>;
}
