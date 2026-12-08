import {sceneAt,totalFrames} from '@motionswift/wasm';
import {compileSourceEdit,readSceneSource,sourceEditTool} from './sources.mjs';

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

function chooseScene(project,playhead,sceneId) {
  const scene = sceneId === undefined
    ? sceneAt(project,playhead).scene
    : project.scenes.find(scene => scene.id === sceneId);
  if (!scene) throw Error('Unknown scene ID. Use a scene ID from this project.');
  return scene;
}

function projectDetails(session,playhead,scene) {
  const {project} = session;
  const {name,width,height,fps} = project;
  let startFrame = 0;
  const scenes = project.scenes.map(scene => {
    const {id,name,duration,composition,layers} = scene;
    const summary = {id,name,startFrame,duration,composition,layerCount:layers.length};
    startFrame += duration;
    return summary;
  });
  return {...projectStatus(session),name,width,height,fps,frames:totalFrames(project),playhead,scenes,
    scene:{id:scene.id,name:scene.name,duration:scene.duration,composition:scene.composition}};
}

const sceneId = {type:'string',description:'Scene ID. Defaults to the scene at the playhead.'};

export function registerStudioWebMCP(session,{readWorkspace,seek,editApplied,undo}) {
  const context = document.modelContext;
  if (typeof context?.registerTool !== 'function') return;

  function checkWorkspace() {
    if (readWorkspace().dialogOpen || document.querySelector('.ms-dialog[open]')) {
      throw Error('Close the open Studio dialog before changing the project or playhead.');
    }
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
      description:'Inspect the open MotionSwift Studio project, its revision, save status and scene timeline.',
      inputSchema:objectSchema({sceneId}),
      annotations:{readOnlyHint:true},
      execute({sceneId}) {
        const {playhead} = readWorkspace();
        return projectDetails(session,playhead,chooseScene(session.project,playhead,sceneId));
      },
    },
    {
      name:'motionswift_read_files',
      description:'Read the selected scene’s Remotion source map, entry module and composition ID. Optionally request individual files.',
      inputSchema:objectSchema({sceneId,paths:{type:'array',items:{type:'string'},minItems:1,maxItems:32}}),
      annotations:{readOnlyHint:true,untrustedContentHint:true},
      async execute({sceneId,paths},signal) {
        const project = session.project;
        const scene = chooseScene(project,readWorkspace().playhead,sceneId);
        const {files,...source} = await readSceneSource(project,scene,signal);
        if (paths !== undefined && (!Array.isArray(paths) || !paths.length || paths.length>32 || paths.some(path=>typeof path!=='string'))) {
          throw Error('Pass up to 32 source file paths.');
        }
        const entries = (paths ?? Object.keys(files)).map(path=>{
          if (!Object.hasOwn(files,path)) throw Error('File not found: '+path);
          return [path,files[path]];
        });
        return {projectId:project.id,revision:project.revision,sceneId:scene.id,...source,files:Object.fromEntries(entries)};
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
      name:'motionswift_edit_files',
      description:'Replace, add or delete Remotion source files and compile the selected scene. Commit the batch as one undoable edit when it compiles.',
      inputSchema:objectSchema({...target,sceneId,...sourceEditTool.inputSchema.properties},
        [...Object.keys(target),...sourceEditTool.inputSchema.required]),
      async execute(input,signal) {
        checkRevision(input);
        const {projectId,expectedRevision,sceneId,...edit}=input;
        const project = session.project;
        const scene = chooseScene(project,readWorkspace().playhead,sceneId);
        const source = await readSceneSource(project,scene,signal);
        const {next,changed} = await compileSourceEdit(project,scene,source,[edit],signal);
        signal.throwIfAborted();
        checkRevision({projectId,expectedRevision});
        session.accept(next);
        editApplied();
        return {...projectStatus(session),sceneId:scene.id,files:changed};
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
        return await execute(input,signal?AbortSignal.any([scope.signal,signal]):scope.signal);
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
