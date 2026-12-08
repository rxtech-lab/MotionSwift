'use client';
import {useState} from 'react';
import {Settings2} from 'lucide-react';
import {RenderControls} from '@/components/apps/controls';
import {useLocale} from '@/components/locale';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {editableTargets,inspectorSettings,readInspectorControls,suggestedSetting} from '@/lib/editor/inspector-settings.mjs';
import {Dialog} from './shell';

export function InspectorSettings({scene,open,apply}) {
  const {copy} = useLocale();
  const configuration = inspectorSettings(scene);
  return <section className="ms-section ms-inspector-settings" aria-label={copy.customSettings}>
    <div className="ms-section-head">
      <h3>{copy.customSettings}</h3>
      <button type="button" className="ms-tool" aria-label={copy.configureSettings} title={copy.configureSettings}
        onClick={() => open('inspectorSettings')}><Settings2 size={14} aria-hidden="true"/></button>
    </div>
    {configuration.settings.length > 0 &&
      <SettingValues key={scene.id+JSON.stringify(configuration)} scene={scene} configuration={configuration} apply={apply}/>}
  </section>;
}

function SettingValues({scene,configuration,apply}) {
  const {copy} = useLocale();
  const [draft,setDraft] = useState(new Map());
  const [error,setError] = useState('');
  const resolved = readInspectorControls(scene,configuration);
  const available = resolved.filter(entry => entry.property);
  const answers = Object.fromEntries(available.map(({control,value}) => [control.id,draft.get(control.id) ?? value]));
  const changes = available.filter(({control,value}) => draft.has(control.id) && draft.get(control.id) !== value)
    .map(({control}) => [control.id,draft.get(control.id)]);

  function submit(event) {
    event.preventDefault();
    if (!changes.length) return;
    try {
      apply(scene.id,changes);
      setDraft(new Map());
      setError('');
    } catch (error) {setError(error.message);}
  }

  return <form onSubmit={submit}>
    <RenderControls fields={available.map(entry => entry.control)} runtime={{answers,change:(id,value) => {
      setDraft(previous => new Map(previous).set(id,value));
      setError('');
    }}}/>
    {resolved.filter(entry => !entry.property).map(({control}) =>
      <p key={control.id} className="ms-settings-missing">{formatMessage(copy.settingUnavailable,{label:control.label})}</p>)}
    {error && <p role="alert">{error}</p>}
    {available.length > 0 && <button type="submit" className="ms-primary" disabled={!changes.length}>{copy.applySettings}</button>}
  </form>;
}

export function InspectorSettingsDialog({scene,session,close,notify}) {
  const {copy} = useLocale();
  const [text,setText] = useState(() => JSON.stringify(inspectorSettings(scene),null,2));
  const [target,setTarget] = useState('');
  const [error,setError] = useState('');
  const targets = editableTargets(scene);
  const labelOf = property => copy.propertyLabels[property.label] ?? property.label;
  const details = item => (item.layer?.name ?? copy.scene)+' · '+labelOf(item.property);

  function parse() {
    try {return JSON.parse(text);}
    catch {throw Error(copy.invalidSettingsJson);}
  }

  function insert() {
    try {
      const config = parse();
      if (config?.version !== 1 || !Array.isArray(config.settings)) throw Error(copy.invalidSettingsJson);
      if (config.settings.length >= 24) throw Error(copy.settingLimit);
      const item = targets[Number(target)];
      const candidate = suggestedSetting(item,labelOf(item.property),new Set(config.settings.map(setting => setting?.id)));
      if (config.settings.some(setting => setting?.target?.layerId === candidate.target.layerId && setting?.target?.property === candidate.target.property)) {
        throw Error(copy.settingPresent);
      }
      config.settings.push(candidate);
      setText(JSON.stringify(config,null,2));
      setTarget('');
      setError('');
    } catch (error) {setError(error.message);}
  }

  function submit(event) {
    event.preventDefault();
    try {
      if (session.setInspectorSettings(scene.id,parse())) notify(copy.settingsSaved);
      close();
    } catch (error) {setError(error.message);}
  }

  return <Dialog title={copy.configureSettings} onClose={close}><form className="ms-settings-config" onSubmit={submit}>
    <label>{copy.insertSetting}<select value={target} onChange={event => {setTarget(event.target.value);setError('');}}>
      <option value="">{copy.chooseProperty}</option>
      {targets.map((item,index) => <option key={index} value={index}>{details(item)}</option>)}
    </select></label>
    <button type="button" disabled={target === ''} onClick={insert}>{copy.addToJson}</button>
    <label>{copy.settingsJson}<textarea rows={12} value={text} maxLength={64000} spellCheck={false}
      onChange={event => {setText(event.target.value);setError('');}}/></label>
    {error && <p role="alert">{error}</p>}
    <div className="ms-dialog-actions">
      <button type="button" onClick={close}>{copy.cancel}</button>
      <button type="submit" className="ms-primary">{copy.apply}</button>
    </div>
  </form></Dialog>;
}
