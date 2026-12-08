import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
import {record,saved,snap} from './helpers.mjs';
import {sourceExportCheck} from './export.mjs';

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
  await expect.poll(names).toEqual(['motionswift_edit_files','motionswift_get_project','motionswift_read_files','motionswift_seek','motionswift_undo']);
  const project = await call(page,'motionswift_get_project');
  assert.equal(project.name,'Title study');
  assert.equal(project.frames,90);
  assert.equal(project.scenes[0].startFrame,0);
  const source = await call(page,'motionswift_read_files',{sceneId:project.scene.id});
  assert.equal(source.entry,'index.tsx');
  assert.match(source.files['Scene.tsx'],/Frame Study/);
  const match = {projectId:project.projectId,expectedRevision:project.revision};
  const text='Edited by WebMCP';
  const files=[{path:'Scene.tsx',source:`import {AbsoluteFill,useCurrentFrame} from 'remotion';
    import {Caption} from './caption';
    if (self.origin !== 'null') throw Error('Expected an opaque source worker');
    export const Scene = () => <AbsoluteFill style={{backgroundColor:useCurrentFrame()<30?'#102070':'#882012',color:'#ffffff'}}>{Caption}</AbsoluteFill>;`},
  {path:'caption.ts',source:`export const Caption = ${JSON.stringify(text)};`}];
  const edit = args => call(page,'motionswift_edit_files',{...match,files,...args});

  assert.match((await call(page,'motionswift_seek',{frame:90})).error,/0 to 89/);
  assert.equal((await call(page,'motionswift_seek',{frame:15})).playhead,15);
  await expect(page.getByRole('slider',{name:'Playhead'})).toHaveValue('15');
  await expect(page.locator('canvas')).toHaveAttribute('data-frame','15');

  await page.getByRole('button',{name:'Rename project'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  assert.match((await edit()).error,/Close the open Studio dialog/);
  await page.getByRole('button',{name:'Close dialog'}).click();
  assert.match((await edit({projectId:'other-project'})).error,/project or revision has changed/);
  const rejected = await edit({files:[files[0],{path:'caption.ts',source:'const = ;'}]});
  assert.match(rejected.error,/caption\.ts/);
  assert.match((await edit({files:[{path:'../outside.ts',source:'export {}'}]})).error,/project-relative/);
  const unchanged = await call(page,'motionswift_read_files',{sceneId:project.scene.id});
  assert.equal(unchanged.revision,project.revision);
  assert.deepEqual(unchanged.files,source.files);

  const edited = await edit();
  assert.equal(edited.revision,project.revision+1);
  assert.equal(edited.canUndo,true);
  assert.match((await edit()).error,/project or revision has changed/);
  const preview=page.getByLabel('Scene preview',{exact:true});
  await expect(preview.getByText(text,{exact:true})).toBeVisible();
  await expect(preview).toHaveAttribute('data-revision',String(edited.revision));
  await saved(page);
  assert.equal((await record(page)).scenes[0].source.files['caption.ts'],files[1].source);
  await page.getByRole('button',{name:'Remotion source files'}).click();
  await page.getByLabel('Source file',{exact:true}).selectOption('caption.ts');
  await expect(page.getByRole('dialog').getByText(files[1].source,{exact:true})).toBeVisible();
  await snap(page,'remotion-source-files');
  await page.getByRole('button',{name:'Close dialog'}).click();
  await sourceExportCheck(page);

  const undone = await call(page,'motionswift_undo',{...match,expectedRevision:edited.revision});
  assert.equal(undone.revision,edited.revision+1);
  assert.equal(undone.canUndo,false);
  await expect.poll(async()=> (await record(page)).revision).toBe(undone.revision);
  await saved(page);
  await page.reload();
  await saved(page);
  await expect.poll(names).toHaveLength(5);
  const restored = await call(page,'motionswift_get_project');
  assert.equal(restored.revision,undone.revision);
  assert.equal(restored.playhead,15);
  const restoredSource=await call(page,'motionswift_read_files',{paths:['Scene.tsx']});
  assert.deepEqual(restoredSource.files,{'Scene.tsx':source.files['Scene.tsx']});

  await page.getByRole('link',{name:'Back to gallery'}).click();
  await expect(page.getByRole('heading',{name:'Your studio'})).toBeVisible();
  assert.deepEqual(await names(),[]);
  console.log('Native WebMCP tool discovery, preview seeking, atomic edits, undo, and local persistence passed');
}
