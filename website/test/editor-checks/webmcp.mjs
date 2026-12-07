import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
import {record,saved} from './helpers.mjs';

function call(page,name,input={}) {
  return page.evaluate(async ({name,input}) => {
    const context = document.modelContext;
    const tool = (await context.getTools()).find(tool => tool.name === name);
    const result = await context.executeTool(tool,input);
    return typeof result === 'string' ? JSON.parse(result) : result;
  },{name,input});
}

export async function webmcpChecks(page,site) {
  const names = () => page.evaluate(async () => (await document.modelContext.getTools()).map(tool => tool.name).sort());
  await page.goto(site+'/editor/new?example=Title');
  await saved(page);
  await expect.poll(names).toEqual(['motionswift_apply_scene_edit','motionswift_get_project','motionswift_seek','motionswift_undo']);
  const project = await call(page,'motionswift_get_project');
  assert.equal(project.name,'Title study');
  assert.equal(project.frames,90);
  assert.equal(project.scenes[0].startFrame,0);
  const {id:layerId,text:originalText} = project.scene.layers.find(layer => layer.kind === 'text');
  const match = {projectId:project.projectId,expectedRevision:project.revision};
  const operation = {op:'set_text',layerId,text:'Edited by WebMCP'};
  const edit = args => call(page,'motionswift_apply_scene_edit',{...match,operations:[operation],...args});

  assert.match((await call(page,'motionswift_seek',{frame:90})).error,/0 to 89/);
  assert.equal((await call(page,'motionswift_seek',{frame:15})).playhead,15);
  await expect(page.getByRole('slider',{name:'Playhead'})).toHaveValue('15');
  await expect(page.locator('canvas')).toHaveAttribute('data-frame','15');

  await page.getByRole('button',{name:'Rename project'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  assert.match((await edit()).error,/Close the open Studio dialog/);
  await page.getByRole('button',{name:'Close dialog'}).click();
  assert.match((await edit({projectId:'other-project'})).error,/project or revision has changed/);
  const rejected = await edit({operations:[operation,{op:'set_text',layerId:'missing-layer',text:'Invalid'}]});
  assert.match(rejected.error,/Unknown scene or layer ID/);
  const unchanged = await call(page,'motionswift_get_project',{sceneId:project.scene.id});
  assert.equal(unchanged.revision,project.revision);
  assert.equal(unchanged.scene.layers.find(layer => layer.id === layerId).text,originalText);

  const edited = await edit();
  assert.equal(edited.revision,project.revision+1);
  assert.equal(edited.canUndo,true);
  assert.match((await edit()).error,/project or revision has changed/);
  await expect(page.getByRole('button',{name:/Edit text/})).toHaveText('Edit text Edited by WebMCP');
  await expect(page.locator('canvas')).toHaveAttribute('data-revision',String(edited.revision));
  await saved(page);
  assert.equal((await record(page)).scenes[0].layers.find(layer => layer.id === layerId).text,operation.text);

  const undone = await call(page,'motionswift_undo',{...match,expectedRevision:edited.revision});
  assert.equal(undone.revision,edited.revision+1);
  assert.equal(undone.canUndo,false);
  await saved(page);
  await page.reload();
  await saved(page);
  await expect.poll(names).toHaveLength(4);
  const restored = await call(page,'motionswift_get_project');
  assert.equal(restored.revision,undone.revision);
  assert.equal(restored.playhead,15);
  assert.equal(restored.scene.layers.find(layer => layer.id === layerId).text,originalText);

  await page.getByRole('link',{name:'Back to gallery'}).click();
  await expect(page.getByRole('heading',{name:'Your studio'})).toBeVisible();
  assert.deepEqual(await names(),[]);
  console.log('Native WebMCP tool discovery, preview seeking, atomic edits, undo, and local persistence passed');
}
