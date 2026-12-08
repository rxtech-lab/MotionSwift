'use client';
import {createContext,useContext,useId} from 'react';
import {defineCatalog} from '@json-render/core';
import {JSONUIProvider,Renderer,defineRegistry} from '@json-render/react';
import {schema} from '@json-render/react/schema';
import {z} from 'zod';

const Runtime = createContext(null);
const field = {id:z.string(),label:z.string()};
const components = {
  TextField:{props:z.object({...field,maxLength:z.number().int().positive().optional()})},
  Choice:{props:z.object({...field,options:z.array(z.object({label:z.string(),value:z.string(),description:z.string().optional()}))})},
  Slider:{props:z.object({...field,min:z.number(),max:z.number(),step:z.number().positive()})},
  Controls:{props:z.object({}),slots:['default']},
  StepNavigation:{props:z.object({})},
};
const catalog = defineCatalog(schema,{components,actions:{}});

function TextField({props}) {
  const {answers,change} = useContext(Runtime);
  return <label>{props.label}<input type="text" maxLength={props.maxLength ?? 120} value={answers[props.id]} onChange={event => change(props.id,event.target.value)}/></label>;
}

function Choice({props}) {
  const {answers,change} = useContext(Runtime);
  const group = useId();
  return <fieldset className="ms-app-choices"><legend>{props.label}</legend>
    {props.options.map(option => <label key={option.value}>
      <input type="radio" name={group} checked={answers[props.id] === option.value} onChange={() => change(props.id,option.value)}/>
      <span>{option.label}{option.description && <small>{option.description}</small>}</span>
    </label>)}
  </fieldset>;
}

function Slider({props}) {
  const {answers,change} = useContext(Runtime);
  const id = useId();
  return <div className="grid gap-2">
    <div className="flex items-center justify-between"><label htmlFor={id}>{props.label}</label><output htmlFor={id}>{answers[props.id]}</output></div>
    <input id={id} type="range" min={props.min} max={props.max} step={props.step} value={answers[props.id]}
      onChange={event => change(props.id,event.target.valueAsNumber)}/>
  </div>;
}

function StepNavigation() {
  const {final,step,back,busy,canExport,exportVideo,multiStep} = useContext(Runtime);
  return <div className="ms-app-actions">
    {multiStep && <button type="button" onClick={back} disabled={step === 0 && !busy}>Back</button>}
    {final ? <button type="button" className="ms-primary" disabled={!canExport} onClick={exportVideo}>Export video</button>
      : <button type="submit" className="ms-primary" disabled={busy}>{busy ? 'Looking up…' : 'Continue'}</button>}
  </div>;
}

const {registry} = defineRegistry(catalog,{components:{
  TextField,Choice,Slider,StepNavigation,Controls:({children}) => <>{children}</>,
}});

export function RenderControls({fields:controls,runtime,navigation=false}) {
  const fields = controls.map(({type,initial,required,...props}) => ['field-'+props.id,{type,props}]);
  const spec = {root:'controls',elements:{
    controls:{type:'Controls',props:{},children:[...fields.map(([id]) => id),...(navigation ? ['navigation'] : [])]},
    ...Object.fromEntries(fields),
    ...(navigation && {navigation:{type:'StepNavigation',props:{}}}),
  }};
  return <Runtime.Provider value={runtime}><JSONUIProvider registry={registry}>
    <Renderer spec={spec} registry={registry}/>
  </JSONUIProvider></Runtime.Provider>;
}
