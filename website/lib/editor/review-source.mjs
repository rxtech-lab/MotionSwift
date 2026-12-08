import {loadProject,sceneAt,totalFrames} from '@motionswift/wasm';
import {showcaseExportRenderer} from './showcase-export.mjs';

export function projectReviewSource(session,project,signal) {
  let native,showcase;
  return {
    project,frames:totalFrames(project),
    async render(canvas,frame) {
      const {scene,local}=sceneAt(project,frame);
      if (scene.bindings) {
        showcase ??= showcaseExportRenderer(project,id=>session.blobs.get(id),signal);
        await showcase.renderFrame(canvas,scene,local);
      } else {
        native ??= await loadProject(project,{signal,resolveAsset:session.resolveAsset});
        if (!await native.renderFrame(canvas,frame)) throw Error('Could not render frame '+frame+'.');
      }
    },
    release() {native?.release();showcase?.release();},
  };
}
