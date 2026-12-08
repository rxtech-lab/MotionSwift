import {z} from 'zod';

const label = z.string().trim().min(1).max(100);
const id = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/).refine(value => !['constructor','prototype','__proto__'].includes(value));
const orientation = z.enum(['portrait','landscape']);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const fieldBase = {id,label,required:z.boolean().optional()};
export const controlSchemas = {
  TextField:z.strictObject({...fieldBase,type:z.literal('TextField'),initial:z.string().max(120)}),
  Choice:z.strictObject({...fieldBase,type:z.literal('Choice'),initial:label,
    options:z.array(z.strictObject({value:label,label,description:z.string().max(180).optional()})).min(2).max(20)}),
  Slider:z.strictObject({...fieldBase,type:z.literal('Slider'),initial:z.number(),min:z.number().min(0),
    max:z.number().max(240),step:z.number().positive().max(100)}),
};
const field = z.discriminatedUnion('type',Object.values(controlSchemas));
const target = z.enum(['text','caption','glow','color','background','fontSize','orientation']);
const step = z.strictObject({id,title:label,fields:z.array(field).max(8),next:id.nullable(),
  lookup:z.strictObject({type:z.enum(['github-profile','github-year']),username:id,year:id.optional()}).optional()});
const scene = z.strictObject({kind:z.enum(['neon','github-wrap']),text:z.string().max(120),caption:z.string().max(120),
  color:hex,background:hex,glow:z.number().min(0).max(100),fontSize:z.number().min(16).max(240),
  motion:z.enum(['steady','pulse','rise'])});
const soundtrack = z.strictObject({bucket:z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/),assetId:z.string().min(1).max(1000),version:z.string().min(1).max(1024).refine(value => value.trim().length && value !== 'null'),
  start:z.number().min(0).max(90),trimStart:z.number().min(0).max(3600),trimEnd:z.number().positive().max(3600),
  fadeIn:z.number().min(0).max(90),fadeOut:z.number().min(0).max(90)}).refine(music => music.trimEnd > music.trimStart);
export const definitionSchema = z.strictObject({
  schemaVersion:z.literal(1),title:label,description:z.string().trim().min(1).max(400),
  orientations:z.array(orientation).min(1).max(2),fps:z.number().int().min(12).max(60),
  seconds:z.number().int().min(2).max(20),scene,steps:z.array(step).min(1).max(8),
  bindings:z.array(z.strictObject({field:id,target})).max(7),soundtrack:soundtrack.optional(),
});

export const initialAnswers = definition => Object.fromEntries(definition.steps.flatMap(step =>
  step.fields.map(field => [field.id,field.initial])));

export function validValue(field,value) {
  if (field.type === 'TextField') return typeof value === 'string' && value.length <= 120 && (!field.required || !!value.trim());
  if (field.type === 'Choice') return field.options.some(option => option.value === value);
  const steps = (value - field.min) / field.step;
  return typeof value === 'number' && Number.isFinite(value) && value >= field.min && value <= field.max &&
    Math.abs(steps - Math.round(steps)) < 1e-6;
}

const loginPattern = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
export const githubUsername = value => typeof value === 'string' && loginPattern.test(value.trim()) ? value.trim().toLowerCase() : null;
export const githubYear = value => /^\d{4}$/.test(String(value)) && Number(value) >= 2008 && Number(value) <= new Date().getUTCFullYear() ? Number(value) : null;

export function validateDefinition(raw,{allowSoundtrack=false}={}) {
  const definition = definitionSchema.parse(raw);
  const fail = message => {throw Error(message);};
  const {steps,orientations,bindings} = definition;
  if (definition.soundtrack && !allowSoundtrack) fail('Soundtracks must be provisioned by MotionSwift.');
  if (new Set(orientations).size !== orientations.length) fail('Choose distinct video orientations.');
  if (new Set(steps.map(step => step.id)).size !== steps.length) fail('Every step needs a unique ID.');
  const fields = new Map();
  let profile, activity;
  for (const [i,step] of steps.entries()) {
    if (step.next !== (steps[i+1]?.id ?? null)) fail('Step destinations must follow the saved step order.');
    for (const field of step.fields) {
      if (fields.has(field.id)) fail('Every field needs a unique ID.');
      fields.set(field.id,field);
      if (field.type === 'Choice' && new Set(field.options.map(option => option.value)).size !== field.options.length) fail('Choice values must be distinct.');
      if (!validValue({...field,required:false},field.initial)) fail('A control has an invalid default value.');
      if (field.type === 'Slider' && (field.min >= field.max || field.step > field.max-field.min)) fail('A slider needs an increasing range and a step within that range.');
    }
    const lookup = step.lookup;
    if (lookup?.type === 'github-profile') {
      const username = step.fields.find(field => field.id === lookup.username);
      if (profile || lookup.year || username?.type !== 'TextField') fail('A profile lookup needs a username text field on its step.');
      if (username.initial.trim() && !githubUsername(username.initial)) fail('Enter a valid default GitHub username.');
      profile = lookup.username;
    }
    if (lookup?.type === 'github-year') {
      const year = step.fields.find(field => field.id === lookup.year);
      if (activity || !profile || lookup.username !== profile || !year || year.type === 'Slider') {
        fail('A calendar lookup needs the earlier profile and a year field on its step.');
      }
      if (year.type === 'Choice' && year.options.some(option => githubYear(option.value) === null)) fail('Every GitHub year choice must be a valid year.');
      if (year.type === 'TextField' && year.initial.trim() && githubYear(year.initial) === null) fail('Enter a valid default GitHub year.');
      activity = lookup.year;
    }
  }
  if (definition.scene.kind === 'github-wrap' && !activity) fail('The Year Wrap scene needs account and year lookup steps.');
  if ((profile || activity) && steps.at(-1).lookup) fail('Add a final preview step after the lookup.');
  const wired = new Set();
  for (const binding of bindings) {
    const field = fields.get(binding.field);
    if (!field || wired.has(binding.target)) fail('Every property binding needs an existing control and a unique target.');
    wired.add(binding.target);
    const choices = field.type === 'Choice' && field.options.map(option => option.value);
    const valid = {
      text:field.type !== 'Slider',
      caption:field.type !== 'Slider',
      glow:field.type === 'Slider' && field.max <= 100,
      fontSize:field.type === 'Slider' && field.min >= 16,
      orientation:choices && choices.every(value => orientations.includes(value)),
      color:choices && choices.every(value => hex.safeParse(value).success),
      background:choices && choices.every(value => hex.safeParse(value).success),
    };
    if (!valid[binding.target]) fail('A control is incompatible with '+binding.target+'.');
    if (definition.scene.kind === 'github-wrap' && ['text','glow'].includes(binding.target)) fail('That property belongs to the neon template.');
  }
  if (orientations.length > 1 && !wired.has('orientation')) fail('Provide an orientation choice for both video shapes.');
  return definition;
}

export function appProject(definition,answers) {
  const values = {orientation:definition.orientations[0],...definition.scene};
  for (const {field,target} of definition.bindings) values[target] = answers[field];
  const portrait = values.orientation === 'portrait';
  return {name:definition.title, width:portrait ? 720 : 1280, height:portrait ? 1280 : 720,
    fps:definition.fps,frames:definition.seconds * definition.fps,values};
}
