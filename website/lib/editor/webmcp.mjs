import {sceneAt,totalFrames} from '@motionswift/wasm';
import {sceneContext} from './chat.mjs';
import {editTool} from './edits.mjs';

const target = {
  projectId:{type:'string',description:'Project ID returned by motionswift_get_project.'},
  expectedRevision:{type:'integer',minimum:0,description:'Revision returned by the latest project read or edit.'},
};

function objectSchema(properties,required=[]) {
  return {type:'object',additionalProperties:false,properties,required};
}

function projectStatus(session) {
  return {projectId:session.project.id,revision:session.project.revision,
    saveStatus:session.status,canUndo:session.history.length > 0};
}

function projectDetails(session,playhead,sceneId) {
  const {project} = session;
  const {name,width,height,fps} = project;
  const frames = totalFrames(project);
  const scene = sceneId === undefined
    ? (frames > 0 ? sceneAt(project,playhead).scene : null)
    : project.scenes.find(scene => scene.id === sceneId);
  if (sceneId !== undefined && !scene) throw Error('Unknown scene ID. Use a scene ID from this project.');

  let startFrame = 0;
  const scenes = project.scenes.map(scene => {
    const {id,name,duration,composition,layers} = scene;
    const summary = {id,name,startFrame,duration,composition,layerCount:layers.length};
    startFrame += duration;
    return summary;
  });
  return {...projectStatus(session),name,width,height,fps,frames,playhead,scenes,
    scene:scene ? {...sceneContext(project,scene).scene,background:scene.background} : null};
}

export function registerStudioWebMCP(session,{readWorkspace,seek,editApplied,undo}) {
  const context = document.modelContext;
  if (typeof context?.registerTool !== 'function') return;

  function checkWorkspace() {
    if (readWorkspace().dialogOpen) throw Error('Close the open Studio dialog before changing the project or playhead.');
  }

  function checkRevision({projectId,expectedRevision}) {
    if (projectId !== session.project.id || expectedRevision !== session.project.revision) {
      throw Error('The open project or revision has changed. Read it again with motionswift_get_project.');
    }
    checkWorkspace();
  }

  const tools = [
    {
      name:'motionswift_get_project',
      description:'Inspect the open MotionSwift Studio project, its timeline, save status, and layers in one scene.',
      inputSchema:objectSchema({sceneId:{type:'string',description:'Scene to inspect. Defaults to the scene at the playhead.'}}),
      annotations:{readOnlyHint:true},
      execute({sceneId}) {
        if (sceneId !== undefined && typeof sceneId !== 'string') throw Error('Use a scene ID from this project.');
        return projectDetails(session,readWorkspace().playhead,sceneId);
      },
    },
    {
      name:'motionswift_seek',
      description:'Pause playback and move the Studio preview and playhead to a project frame.',
      inputSchema:objectSchema({frame:{type:'integer',minimum:0,description:'Zero-based frame on the entire project timeline.'}},['frame']),
      execute({frame}) {
        const frames = totalFrames(session.project);
        if (!Number.isInteger(frame) || frame < 0 || frame >= frames) {
          throw Error(`Choose a whole project frame from 0 to ${frames-1}.`);
        }
        checkWorkspace();
        seek(frame);
        return {...projectStatus(session),playhead:session.project.playhead};
      },
    },
    {
      name:'motionswift_apply_scene_edit',
      description:editTool.description,
      inputSchema:objectSchema({...target,...editTool.inputSchema.properties},
        [...Object.keys(target),...editTool.inputSchema.required]),
      execute(input) {
        checkRevision(input);
        session.edit(input.operations);
        editApplied();
        return projectStatus(session);
      },
    },
    {
      name:'motionswift_undo',
      description:'Undo the latest edit in the open Studio tab. An edit batch is one undo step.',
      inputSchema:objectSchema(target,Object.keys(target)),
      execute(input) {
        checkRevision(input);
        if (!session.history.length) throw Error('There is no edit to undo in this tab.');
        undo();
        return projectStatus(session);
      },
    },
  ];

  const scope = new AbortController();
  const ready = Promise.all(tools.map(async ({execute,...tool}) => context.registerTool({...tool,
    async execute(input = {},{signal} = {}) {
      scope.signal.throwIfAborted();
      signal?.throwIfAborted();
      try {
        const {properties,required} = tool.inputSchema;
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Pass a JSON object.');
        if (Object.keys(input).some(key => !Object.hasOwn(properties,key))) throw Error('Unknown input property.');
        if (required.some(key => !Object.hasOwn(input,key))) throw Error('Missing required input property.');
        return execute(input);
      } catch (error) {
        return {error:error.message};
      }
    },
  },{signal:scope.signal}))).catch(error => {
    if (!scope.signal.aborted) console.warn('Could not register MotionSwift Studio WebMCP tools',error);
    scope.abort();
  });
  context.waitForToolsUntil?.(ready);
  return () => scope.abort();
}
