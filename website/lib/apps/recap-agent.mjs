import {formatMessage} from '../i18n/messages.mjs';
import {defaultOpeningTitles,normalizeRecapLocale,recapMessages,resolveVideoLocale} from '../i18n/recap.mjs';
import {localeNames,locales} from '../i18n/routing.mjs';
import {finishTool} from '../editor/flowcy-tools.mjs';
import {requestFrameTurn} from '../editor/video-review.mjs';
import {generateFlowcyAudio,generateFlowcyImage,generateFlowcyVideo,listMediaModels} from '../flowcy/media.mjs';
import {recapMonoFont,recapSansFont} from './recap-graphics.mjs';
import {recapDefaultsForLocale,recapPalettes,recapProject,recapStats} from './recap-template.mjs';

const validHex = value => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
const validTransitions = new Set(['none','magic-move','crossfade','zoom-through','slide-up','slide-left','wipe-reveal']);
const validEntrances = new Set(['none','rise','grow-up','grow-right','expand','scale-pop','slide-right','fade','count-up']);

export const recapTools = [
  {
    kind:'custom',
    name:'update_recap_settings',
    description:'Update high-level GitHub Recap settings (title, closing tagline, video language auto/en/zh-CN/zh-TW/ja, color palette or custom hex palette, video format 16:9 or 9:16, length 30/60/90s, transition style, or default soundtrack on/off). Rebuilds the base template with these settings while preserving custom media layers when possible.',
    inputSchema:{
      type:'object',
      properties:{
        title:{type:'string',maxLength:32},
        tagline:{type:'string',maxLength:64},
        language:{type:'string',enum:['auto',...locales]},
        theme:{type:'string',enum:['lime','orchid','glacier']},
        customPalette:{
          type:'array',
          description:'Optional [accentHex, darkHex, mutedHex] custom 6-digit hex palette.',
          items:{type:'string'},
          minItems:3,maxItems:3,
        },
        format:{type:'string',enum:['landscape','portrait']},
        length:{type:'string',enum:['30','60','90']},
        transitions:{type:'string',enum:['magic','cinematic','snappy']},
        music:{type:'string',enum:['on','off']},
      },
      additionalProperties:false,
    },
  },
  {
    kind:'custom',
    name:'edit_recap_scenes',
    description:'Directly edit scenes, transitions, timing, colors, or layers in the current recap video project.',
    inputSchema:{
      type:'object',
      properties:{
        operations:{
          type:'array',
          minItems:1,maxItems:30,
          items:{
            type:'object',
            properties:{
              op:{type:'string',enum:['set_scene','set_layer','add_text','remove_layer','add_scene','remove_scene','reorder_scenes']},
              sceneId:{type:'string'},
              afterSceneId:{type:'string'},
              layerId:{type:'string'},
              layerName:{type:'string'},
              name:{type:'string'},
              background:{type:'string'},
              duration:{type:'number'},
              transitionType:{type:'string',enum:['none','magic-move','crossfade','zoom-through','slide-up','slide-left','wipe-reveal']},
              transitionDuration:{type:'number'},
              text:{type:'string'},
              color:{type:'string'},
              x:{type:'number'},
              y:{type:'number'},
              width:{type:'number'},
              height:{type:'number'},
              fontSize:{type:'number'},
              opacity:{type:'number'},
              entrance:{type:'string',enum:['none','rise','grow-up','grow-right','expand','scale-pop','slide-right','fade','count-up']},
              from:{type:'number'},
              eyebrow:{type:'string'},
              headline:{type:'string'},
              subtitle:{type:'string'},
              order:{type:'array',items:{type:'string'}},
            },
            required:['op'],
            additionalProperties:false,
          },
        },
      },
      required:['operations'],
      additionalProperties:false,
    },
  },
  {
    kind:'custom',
    name:'generate_image',
    description:'Generate an AI image using a Flowcy image model and place it into one or more recap scenes (as a full-bleed atmospheric backdrop or framed card). Stored locally in the browser.',
    inputSchema:{
      type:'object',
      properties:{
        prompt:{type:'string',minLength:3,maxLength:1000},
        model:{type:'string',description:'Optional Flowcy image model ID.'},
        sceneIds:{type:'array',items:{type:'string'},minItems:1,maxItems:8},
        placement:{type:'string',enum:['background','card'],default:'background'},
        opacity:{type:'number',minimum:0.1,maximum:1},
        fit:{type:'string',enum:['cover','contain']},
      },
      required:['prompt','sceneIds'],
      additionalProperties:false,
    },
  },
  {
    kind:'custom',
    name:'generate_audio',
    description:'Generate speech narration or voiceover audio using a Flowcy audio/TTS model and apply it to the recap video. Can either mix cleanly over the background music (ducking the soundtrack) or replace the soundtrack completely.',
    inputSchema:{
      type:'object',
      properties:{
        text:{type:'string',minLength:2,maxLength:2000},
        model:{type:'string',description:'Optional Flowcy audio/TTS model ID.'},
        voice:{type:'string',description:'Optional voice name or ID.'},
        mode:{type:'string',enum:['mix','replace'],default:'mix'},
        name:{type:'string',maxLength:80},
      },
      required:['text'],
      additionalProperties:false,
    },
  },
  {
    kind:'custom',
    name:'generate_video',
    description:'Generate an AI video clip using a Flowcy video model and add it as a looping motion background or visual layer in one or more recap scenes. Stored locally in the browser.',
    inputSchema:{
      type:'object',
      properties:{
        prompt:{type:'string',minLength:3,maxLength:1000},
        model:{type:'string',description:'Optional Flowcy video model ID.'},
        sceneIds:{type:'array',items:{type:'string'},minItems:1,maxItems:6},
        durationSeconds:{type:'number',minimum:2,maximum:10},
        opacity:{type:'number',minimum:0.15,maximum:1},
        fit:{type:'string',enum:['cover','contain']},
      },
      required:['prompt','sceneIds'],
      additionalProperties:false,
    },
  },
  {
    kind:'custom',
    name:'reset_recap',
    description:'Reset all local customizations, edits, and generated media back to the default GitHub Recap.',
    inputSchema:{type:'object',properties:{},additionalProperties:false},
  },
  finishTool,
];

function summarizeProject(project,answers,activity,soundtrack,videoLocale) {
  const stats = recapStats(activity,videoLocale);
  return {
    username:activity.username,
    year:activity.year,
    videoLocale,
    totalContributions:activity.total,
    activeDays:stats.activeDays,
    longestStreak:stats.longestStreak,
    peakMonth:stats.peak,
    persona:stats.persona.title,
    topLanguages:stats.languages.slice(0,3).map(l => `${l.name} (${Math.round(l.share*100)}%)`),
    answers,
    soundtrack:soundtrack ? {type:soundtrack.type,name:soundtrack.name,mode:soundtrack.mode} : {type:answers.music === 'on' ? 'default' : 'off'},
    dimensions:{width:project.width,height:project.height,fps:project.fps,frames:project.frames},
    scenes:project.scenes.map(scene => ({
      id:scene.id,
      name:scene.name,
      duration:scene.duration,
      background:scene.background,
      transition:scene.transition?.type || 'none',
      editableLayers:scene.layers
        .filter(layer => !/^\d{4}-\d{2}-\d{2}$/.test(layer.name) && !/^(Highlight|Fade|Tail) /.test(layer.name))
        .slice(0,18)
        .map(layer => ({id:layer.id,name:layer.name,kind:layer.kind,
          ...(layer.text !== undefined ? {text:layer.text} : {}),
          ...(layer.color ? {color:layer.color} : {}),
          ...(layer.opacity !== undefined ? {opacity:layer.opacity} : {})})),
    })),
  };
}

function recalcFrames(project) {
  const frames = project.scenes.reduce((sum,scene) => sum+scene.duration,0);
  return {...project,frames,revision:(project.revision ?? 0)+1};
}

export function applySceneOperations(project,operations,accent='#d6ff61') {
  const scenes = project.scenes.map(scene => ({...scene,layers:scene.layers.map(layer => ({...layer}))}));
  const findScene = id => scenes.find(scene => scene.id === id);

  for (const op of operations) {
    if (op.op === 'set_scene') {
      const scene = findScene(op.sceneId);
      if (!scene) continue;
      if (typeof op.name === 'string' && op.name.trim()) scene.name = op.name.trim().slice(0,60);
      if (validHex(op.background)) scene.background = op.background;
      if (Number.isFinite(op.duration) && op.duration >= 18 && op.duration <= 600) {
        const nextDur = Math.round(op.duration);
        scene.duration = nextDur;
        for (const layer of scene.layers) {
          if (layer.from >= nextDur) layer.from = Math.max(0,nextDur-1);
          layer.duration = Math.min(layer.duration,Math.max(1,nextDur-layer.from));
        }
      }
      if (op.transitionType && validTransitions.has(op.transitionType)) {
        scene.transition = op.transitionType === 'none'
          ? {type:'none',duration:0}
          : {type:op.transitionType,duration:Math.min(36,Math.max(4,Math.round(op.transitionDuration ?? 14))),accent};
      }
    } else if (op.op === 'set_layer') {
      const scene = findScene(op.sceneId);
      if (!scene) continue;
      const layer = scene.layers.find(item => (op.layerId && item.id === op.layerId) ||
        (op.layerName && item.name.toLowerCase() === op.layerName.toLowerCase()));
      if (!layer) continue;
      if (typeof op.text === 'string' && layer.kind === 'text') {
        layer.text = op.text.slice(0,200);
        if (layer.entrance === 'count-up') delete layer.countTo;
      }
      if (validHex(op.color)) layer.color = op.color;
      if (Number.isFinite(op.x)) layer.x = op.x;
      if (Number.isFinite(op.y)) layer.y = op.y;
      if (Number.isFinite(op.width) && op.width > 0) layer.width = op.width;
      if (Number.isFinite(op.height) && op.height > 0) layer.height = op.height;
      if (Number.isFinite(op.fontSize) && op.fontSize >= 10 && op.fontSize <= 220) {
        layer.fontSize = Math.round(op.fontSize);
        if (layer.font) layer.font = layer.font.replace(/\b\d+(?:\.\d+)?px\b/,layer.fontSize+'px');
      }
      if (Number.isFinite(op.opacity)) layer.opacity = Math.min(1,Math.max(0,op.opacity));
      if (op.entrance && validEntrances.has(op.entrance)) layer.entrance = op.entrance;
      if (Number.isFinite(op.from) && op.from >= 0 && op.from < scene.duration) layer.from = Math.round(op.from);
      if (Number.isFinite(op.duration) && op.duration >= 1) {
        layer.duration = Math.min(scene.duration-layer.from,Math.round(op.duration));
      }
    } else if (op.op === 'add_text') {
      const scene = findScene(op.sceneId);
      if (!scene || typeof op.text !== 'string' || !op.text.trim()) continue;
      const fontSize = Math.min(120,Math.max(12,Math.round(op.fontSize ?? 32)));
      const from = Math.min(scene.duration-1,Math.max(0,Math.round(op.from ?? 4)));
      scene.layers.push({
        id:scene.id+'-custom-'+crypto.randomUUID().slice(0,8),
        name:(op.name || 'Custom text').slice(0,48),
        kind:'text',
        text:op.text.slice(0,200),
        x:Number.isFinite(op.x) ? op.x : Math.round(project.width*.065),
        y:Number.isFinite(op.y) ? op.y : Math.round(project.height*.84),
        fontSize,
        font:'bold '+fontSize+'px '+recapSansFont,
        color:validHex(op.color) ? op.color : '#f8f8ed',
        opacity:Number.isFinite(op.opacity) ? Math.min(1,Math.max(0,op.opacity)) : 1,
        from,
        duration:Math.max(1,scene.duration-from),
        entrance:op.entrance && validEntrances.has(op.entrance) ? op.entrance : 'rise',
        maxWidth:Math.round(project.width*.87),
        expressions:{},
      });
    } else if (op.op === 'remove_layer') {
      const scene = findScene(op.sceneId);
      if (!scene) continue;
      scene.layers = scene.layers.filter(item => !((op.layerId && item.id === op.layerId) ||
        (op.layerName && item.name.toLowerCase() === op.layerName.toLowerCase())));
    } else if (op.op === 'add_scene') {
      const id = 'custom-'+crypto.randomUUID().slice(0,8);
      const duration = Math.min(240,Math.max(36,Math.round(op.duration ?? project.fps*4)));
      const margin = Math.round(project.width*.065);
      const bg = validHex(op.background) ? op.background : '#0d1117';
      const titleSize = project.height > project.width ? 56 : 72;
      const layers = [];
      if (op.eyebrow) {
        layers.push({id:id+'-eyebrow',name:'Eyebrow',kind:'text',text:op.eyebrow.slice(0,60),
          x:margin,y:Math.round(project.height*.16),fontSize:20,font:'bold 20px '+recapMonoFont,color:accent,
          from:0,duration,entrance:'fade',expressions:{}});
      }
      if (op.headline) {
        layers.push({id:id+'-headline',name:'Headline',kind:'text',text:op.headline.slice(0,120),
          x:margin,y:Math.round(project.height*.28),fontSize:titleSize,font:'bold '+titleSize+'px '+recapSansFont,
          color:'#f8f8ed',maxWidth:project.width-margin*2,from:3,duration:duration-3,entrance:'scale-pop',expressions:{}});
      }
      if (op.subtitle) {
        layers.push({id:id+'-subtitle',name:'Subtitle',kind:'text',text:op.subtitle.slice(0,160),
          x:margin,y:Math.round(project.height*.56),fontSize:26,font:'500 26px '+recapSansFont,
          color:'#a7b1bc',maxWidth:project.width-margin*2,from:8,duration:duration-8,entrance:'rise',expressions:{}});
      }
      const nextScene = {
        id,
        name:(op.name || op.headline || 'Custom scene').slice(0,48),
        composition:'Blank',
        background:bg,
        duration,
        transition:{type:validTransitions.has(op.transitionType) ? op.transitionType : 'magic-move',duration:14,accent},
        layers,
      };
      const idx = op.afterSceneId ? scenes.findIndex(s => s.id === op.afterSceneId) : -1;
      if (idx >= 0) scenes.splice(idx+1,0,nextScene);
      else scenes.push(nextScene);
    } else if (op.op === 'remove_scene') {
      if (scenes.length <= 1) continue;
      const idx = scenes.findIndex(s => s.id === op.sceneId);
      if (idx >= 0) scenes.splice(idx,1);
    } else if (op.op === 'reorder_scenes' && Array.isArray(op.order)) {
      const byId = new Map(scenes.map(scene => [scene.id,scene]));
      const reordered = [];
      for (const id of op.order) {
        const match = byId.get(id);
        if (match) { reordered.push(match); byId.delete(id); }
      }
      for (const remaining of byId.values()) reordered.push(remaining);
      scenes.splice(0,scenes.length,...reordered);
    }
  }
  return recalcFrames({...project,scenes});
}

function insertMediaLayer(project,asset,sceneIds,{kind,placement='background',opacity,fit='cover'}) {
  const assets = [...(project.assets ?? []),asset];
  const scenes = project.scenes.map(scene => {
    if (!sceneIds.includes(scene.id)) return scene;
    const isCard = placement === 'card';
    const margin = Math.round(project.width*.065);
    const cardW = isCard ? Math.round(project.width*(project.height > project.width ? .87 : .42)) : project.width;
    const cardH = isCard ? Math.round(project.height*(project.height > project.width ? .28 : .52)) : project.height;
    const x = isCard ? (project.height > project.width ? margin : project.width-margin-cardW) : 0;
    const y = isCard ? Math.round(project.height*(project.height > project.width ? .58 : .24)) : 0;
    const mediaLayer = {
      id:scene.id+'-media-'+asset.id.slice(0,8),
      name:(kind === 'video' ? 'AI Video' : 'AI Image')+' · '+asset.name.slice(0,28),
      kind,
      assetId:asset.id,
      x,y,width:cardW,height:cardH,
      radius:isCard ? 18 : 0,
      fit,
      loop:kind === 'video',
      opacity:opacity ?? (isCard ? 0.96 : 0.36),
      from:0,
      duration:scene.duration,
      entrance:'fade',
      expressions:{},
    };
    // Remove prior AI background layer on this scene when replacing background.
    const filtered = !isCard
      ? scene.layers.filter(layer => !((layer.kind === 'image' || layer.kind === 'video') && layer.x === 0 && layer.y === 0 && layer.width === project.width))
      : scene.layers;
    // Place background media right at the bottom (below text & charts) so legibility stays crisp!
    const layers = isCard ? [...filtered,mediaLayer] : [mediaLayer,...filtered];
    return {...scene,layers};
  });
  return {...project,assets,scenes,revision:(project.revision ?? 0)+1};
}

export async function runRecapTurn({
  locale='en',prompt,history,activity,answers,project,blobs,soundtrack,soundtrackBlob,
  modelId,onText,onCalls,onStatus,reviewSource,signal,
}) {
  const uiLocale = normalizeRecapLocale(locale);
  const videoLocale = resolveVideoLocale(uiLocale,answers?.language);
  const t = recapMessages(uiLocale);
  const mediaCatalog = await listMediaModels(signal).catch(() => ({image:[],video:[],audio:[]}));
  const snapshot = summarizeProject(project,answers,activity,soundtrack,videoLocale);
  const systemPrompt = `You are Flowcy, the creative director agent for MotionSwift’s GitHub Recap video.
You edit the user’s GitHub Recap video using the declared tools.
Active UI locale: ${uiLocale} (${localeNames[uiLocale]}). Active video locale: ${videoLocale} (${localeNames[videoLocale]}).
Speak concisely in the user’s language (defaulting to ${localeNames[uiLocale]} if ambiguous), and write any new/edited video text in ${localeNames[videoLocale]} unless the user asks for another language.
Capabilities:
- update_recap_settings: change title, closing tagline, video language (auto/en/zh-CN/zh-TW/ja), palette/customPalette, aspect ratio (landscape/portrait), duration (30/60/90s), transition style (magic/cinematic/snappy), or music on/off.
- edit_recap_scenes: edit specific scenes, transitions (magic-move, zoom-through, slide-up, slide-left, wipe-reveal, crossfade), text layers, colors, timing, or add/remove/reorder scenes.
- generate_image: generate AI imagery using Flowcy image models (${mediaCatalog.image.map(m => m.id).join(', ') || 'default image model'}) and apply as scene backdrop or card.
- generate_audio: generate voiceover narration using Flowcy audio/TTS models (${mediaCatalog.audio.map(m => m.id).join(', ') || 'default audio model'}), either mixing over the background music or replacing it.
- generate_video: generate an AI motion clip using Flowcy video models (${mediaCatalog.video.map(m => m.id).join(', ') || 'default video model'}) and loop it in target scenes.
- reset_recap: revert all local edits back to default.
- review_frame: inspect any rendered frame (0–${Math.max(0,project.frames-1)}) if you want visual verification.
Always execute requested changes with tools, then call finish (or reply concisely) explaining what changed.
Current recap state: ${JSON.stringify(snapshot)}`;

  const messages = [
    {role:'user',content:systemPrompt},
    ...history.slice(-12),
    {role:'user',content:prompt},
  ];

  const turn = await requestFrameTurn({
    messages,
    modelId,
    tools:recapTools,
    onText,
    onCalls,
    signal,
  },reviewSource);

  let nextAnswers = {...answers};
  let nextProject = project;
  const nextBlobs = new Map(blobs);
  let nextSoundtrack = soundtrack;
  let nextSoundtrackBlob = soundtrackBlob;
  let resetRequested = false;
  let changed = false;
  const appliedSummaries = [];
  const palette = nextAnswers.customPalette ?? recapPalettes[nextAnswers.theme] ?? recapPalettes.lime;
  const aspectRatio = nextProject.width >= nextProject.height ? '16:9' : '9:16';

  for (const call of turn.calls) {
    signal?.throwIfAborted();
    const args = call.arguments ?? {};
    if (call.name === 'reset_recap') {
      resetRequested = true;
      nextAnswers = recapDefaultsForLocale(uiLocale);
      nextProject = recapProject(activity,nextAnswers,uiLocale);
      nextBlobs.clear();
      nextSoundtrack = null;
      nextSoundtrackBlob = null;
      changed = true;
      appliedSummaries.push(t.summaryReset);
      continue;
    }
    if (call.name === 'update_recap_settings') {
      onStatus?.(t.statusUpdatingSettings);
      if (args.language && (args.language === 'auto' || locales.includes(args.language))) {
        nextAnswers.language = args.language;
        const targetVideoLocale = resolveVideoLocale(uiLocale,args.language);
        if (!args.title && (!nextAnswers.title || defaultOpeningTitles.has(nextAnswers.title.trim()))) {
          nextAnswers.title = recapMessages(targetVideoLocale).defaultOpeningTitle;
        }
      }
      if (typeof args.title === 'string') nextAnswers.title = args.title.slice(0,32);
      if (typeof args.tagline === 'string') nextAnswers.tagline = args.tagline.slice(0,64);
      if (args.theme && recapPalettes[args.theme]) {
        nextAnswers.theme = args.theme;
        delete nextAnswers.customPalette;
      }
      if (Array.isArray(args.customPalette) && args.customPalette.length === 3 && args.customPalette.every(validHex)) {
        nextAnswers.customPalette = args.customPalette;
      }
      if (args.format) nextAnswers.format = args.format;
      if (args.length) nextAnswers.length = args.length;
      if (args.transitions) nextAnswers.transitions = args.transitions;
      if (args.music) nextAnswers.music = args.music;
      const rebuilt = recapProject(activity,nextAnswers,uiLocale);
      // Preserve previously generated media assets on matching scene IDs if dimensions didn't break layout.
      if (nextProject.assets?.length) {
        rebuilt.assets = [...nextProject.assets];
        for (const oldScene of nextProject.scenes) {
          const mediaLayers = oldScene.layers.filter(l => l.kind === 'image' || l.kind === 'video');
          if (!mediaLayers.length) continue;
          const target = rebuilt.scenes.find(s => s.id === oldScene.id);
          if (!target) continue;
          const adapted = mediaLayers.map(layer => ({
            ...layer,
            width:layer.x === 0 && layer.y === 0 ? rebuilt.width : Math.min(layer.width,rebuilt.width),
            height:layer.x === 0 && layer.y === 0 ? rebuilt.height : Math.min(layer.height,rebuilt.height),
            duration:target.duration,
          }));
          target.layers = [...adapted.filter(l => l.x === 0 && l.y === 0),...target.layers,...adapted.filter(l => !(l.x === 0 && l.y === 0))];
        }
      }
      rebuilt.revision = (nextProject.revision ?? 0)+1;
      nextProject = rebuilt;
      changed = true;
      appliedSummaries.push(t.summaryUpdatedSettings);
    } else if (call.name === 'edit_recap_scenes' && Array.isArray(args.operations)) {
      onStatus?.(t.statusApplyingEdits);
      nextProject = applySceneOperations(nextProject,args.operations,palette[0]);
      changed = true;
      appliedSummaries.push(formatMessage(args.operations.length === 1 ? t.summarySceneEditsOne : t.summarySceneEditsMany,{count:args.operations.length}));
    } else if (call.name === 'generate_image' && typeof args.prompt === 'string') {
      onStatus?.(t.statusGeneratingImage);
      const generated = await generateFlowcyImage({
        prompt:args.prompt,
        model:args.model,
        aspectRatio,
        signal,
      });
      const id = 'img-'+crypto.randomUUID().slice(0,10);
      const asset = {id,name:args.prompt.slice(0,40),type:generated.mimeType,model:generated.model};
      nextBlobs.set(id,generated.blob);
      const targetIds = Array.isArray(args.sceneIds) && args.sceneIds.length ? args.sceneIds : [nextProject.scenes[0].id];
      nextProject = insertMediaLayer(nextProject,asset,targetIds,{
        kind:'image',placement:args.placement || 'background',opacity:args.opacity,fit:args.fit || 'cover',
      });
      changed = true;
      appliedSummaries.push(formatMessage(t.summaryGeneratedImage,{model:generated.model}));
    } else if (call.name === 'generate_audio' && typeof args.text === 'string') {
      onStatus?.(t.statusGeneratingAudio);
      const generated = await generateFlowcyAudio({
        text:args.text,
        model:args.model,
        voice:args.voice,
        signal,
      });
      nextSoundtrack = {
        type:'custom',
        name:args.name || `Flowcy Audio (${generated.model})`,
        mimeType:generated.mimeType,
        mode:args.mode === 'replace' ? 'replace' : 'mix',
        model:generated.model,
        start:0,trimStart:0,trimEnd:90,fadeIn:.08,fadeOut:.6,
      };
      nextSoundtrackBlob = generated.blob;
      nextAnswers.music = 'on';
      changed = true;
      appliedSummaries.push(formatMessage(t.summaryGeneratedAudio,{model:generated.model}));
    } else if (call.name === 'generate_video' && typeof args.prompt === 'string') {
      onStatus?.(t.statusGeneratingVideo);
      const generated = await generateFlowcyVideo({
        prompt:args.prompt,
        model:args.model,
        aspectRatio,
        durationSeconds:args.durationSeconds ?? 5,
        onStatus,
        signal,
      });
      const id = 'vid-'+crypto.randomUUID().slice(0,10);
      const asset = {id,name:args.prompt.slice(0,40),type:generated.mimeType,model:generated.model};
      nextBlobs.set(id,generated.blob);
      const targetIds = Array.isArray(args.sceneIds) && args.sceneIds.length ? args.sceneIds : [nextProject.scenes[0].id];
      nextProject = insertMediaLayer(nextProject,asset,targetIds,{
        kind:'video',placement:'background',opacity:args.opacity ?? 0.42,fit:args.fit || 'cover',
      });
      changed = true;
      appliedSummaries.push(formatMessage(t.summaryGeneratedVideo,{model:generated.model}));
    }
  }

  const reply = turn.message?.trim() || (appliedSummaries.length ? appliedSummaries.join(' · ') + '.' : t.done);
  return {
    reply,
    calls:turn.calls,
    usage:turn.usage,
    appliedSummaries,
    changed,
    resetRequested,
    answers:nextAnswers,
    project:nextProject,
    blobs:nextBlobs,
    soundtrack:nextSoundtrack,
    soundtrackBlob:nextSoundtrackBlob,
  };
}
