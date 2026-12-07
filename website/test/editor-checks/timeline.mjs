import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
import {PNG} from '../../../tests/node_modules/pngjs/lib/png.js';
import {record,saved,snap} from './helpers.mjs';

async function brightPixels(preview) {
  const {data} = PNG.sync.read(await preview.screenshot());
  let count = 0;
  for (let pixel=0; pixel<data.length; pixel+=4) {
    if (data[pixel]>240 && data[pixel+1]>240 && data[pixel+2]>240) count++;
  }
  return count;
}

export async function timelineChecks(page,site) {
  await page.goto(site+'/editor/new?example=BokehCircles');
  await saved(page);
  const project = await record(page);
  const [base,title] = project.scenes[0].layers;
  const preview = page.getByLabel('Scene preview');
  const timeline = page.getByRole('region',{name:'Timeline'});
  const label = name=>timeline.getByRole('button',{name,exact:true});
  const clip = name=>timeline.getByRole('button',{name:'Select '+name+' on timeline',exact:true});
  const names = timeline.locator('.ms-track-name');
  const back = page.getByRole('link',{name:'Back to gallery'});
  const nav = page.getByRole('navigation',{name:'Primary'});
  const undo = page.getByRole('button',{name:'Undo',exact:true});
  const redo = page.getByRole('button',{name:'Redo',exact:true});
  const menu = page.getByRole('menu');

  await expect(nav).toHaveCount(0);
  await expect(back).toBeVisible();
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await expect(preview).toHaveAttribute('data-frame',String(project.playhead));
  await label(title.name).click({button:'right'});
  await expect(menu).toBeVisible();
  await snap(page,'timeline-layer-menu');
  await page.keyboard.press('Escape');
  const titlePixels = await brightPixels(preview);
  assert.ok(titlePixels > 100,'The title starts in front of the bokeh background');
  await clip(title.name).dragTo(label(base.name),{steps:8});
  await expect(names).toHaveText([title.name,base.name]);
  await expect(timeline.locator('.ms-lane button')).toHaveText([title.name,base.name]);
  await saved(page);
  assert.deepEqual((await record(page)).scenes[0].layers,[title,base]);
  await expect.poll(()=>brightPixels(preview)).toBeLessThan(titlePixels/10);

  await page.reload();
  await expect(names).toHaveText([title.name,base.name]);
  await label(title.name).dragTo(clip(base.name),{steps:8});
  await expect(names).toHaveText([base.name,title.name]);
  await label(title.name).press('ControlOrMeta+z');
  await expect(names).toHaveText([title.name,base.name]);
  await redo.click();
  await expect(names).toHaveText([base.name,title.name]);
  await label(title.name).press('ControlOrMeta+z');
  await expect(names).toHaveText([title.name,base.name]);
  await label(title.name).press('Shift+F10');
  await menu.getByRole('menuitem',{name:'Move down'}).click();
  await expect(names).toHaveText([base.name,title.name]);
  await expect(redo).toBeDisabled();
  await expect.poll(()=>brightPixels(preview)).toBeGreaterThan(titlePixels*.75);

  await label(base.name).click();
  await clip(title.name).click({button:'right'});
  await expect(label(title.name)).toHaveAttribute('data-selected','true');
  await menu.getByRole('menuitem',{name:'Rename layer'}).click();
  const rename = page.getByRole('dialog',{name:'Rename layer'});
  const input = rename.getByRole('textbox',{name:'Layer name'});
  await expect(input).toHaveValue(title.name);
  await expect(input).toBeFocused();
  const newName = 'Opening title';
  await input.fill(newName);
  await rename.getByRole('button',{name:'Rename',exact:true}).click();
  await expect(names).toHaveText([base.name,newName]);
  await saved(page);
  assert.deepEqual((await record(page)).scenes[0].layers,[base,{...title,name:newName}]);
  await expect(preview.getByText(title.text,{exact:true})).toBeVisible();

  const deletion = page.getByRole('dialog',{name:'Delete layer'});
  async function openDelete() {
    await label(newName).click({button:'right'});
    await menu.getByRole('menuitem',{name:'Delete layer'}).click();
    await expect(deletion).toContainText(newName);
  }
  await openDelete();
  await deletion.getByRole('button',{name:'Cancel'}).click();
  await expect(names).toHaveText([base.name,newName]);
  await openDelete();
  await deletion.getByRole('button',{name:'Delete layer'}).click();
  await expect(names).toHaveText([base.name]);
  await expect.poll(()=>brightPixels(preview)).toBeLessThan(titlePixels/10);
  await undo.click();
  await expect(names).toHaveText([base.name,newName]);
  await saved(page);
  await page.reload();
  await expect(clip(newName)).toBeVisible();

  const trim = timeline.getByRole('slider',{name:'Duration of '+newName});
  const startTrim = timeline.getByRole('slider',{name:'Start frame of '+newName});
  const playhead = timeline.getByRole('slider',{name:'Playhead'});
  const renderedTitle = preview.getByText(title.text,{exact:true});
  const sceneDuration = project.scenes[0].duration;
  const shortened = Math.floor(project.playhead/2);
  async function dragTrim(handle,from,to,cancel = false) {
    const box = await handle.boundingBox();
    const width = await handle.evaluate(node=>node.closest('.ms-lane').getBoundingClientRect().width);
    const x = box.x+box.width/2, y = box.y+box.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+width*(to-from)/sceneDuration,y,{steps:8});
    await expect(handle).toHaveAttribute('aria-valuenow',String(to));
    await expect(undo).toBeDisabled();
    if (cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
  }

  await expect(renderedTitle).toBeVisible();
  await dragTrim(trim,title.duration,shortened,true);
  await expect(trim).toHaveAttribute('aria-valuenow',String(title.duration));
  await expect(undo).toBeDisabled();
  await dragTrim(trim,title.duration,shortened);
  await expect(renderedTitle).toBeHidden();
  await playhead.fill(String(shortened-1));
  await expect(renderedTitle).toBeVisible();
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await expect(renderedTitle).toBeHidden();
  await playhead.fill(String(shortened));
  await expect(renderedTitle).toBeHidden();
  await undo.click();
  await expect(renderedTitle).toBeVisible();
  await expect(trim).toHaveAttribute('aria-valuenow',String(title.duration));
  await expect(undo).toBeDisabled();
  await playhead.fill(String(shortened+1));
  await playhead.press('ControlOrMeta+Shift+z');
  await expect(trim).toHaveAttribute('aria-valuenow',String(shortened));
  await expect(playhead).toHaveValue(String(shortened+1));
  await expect(renderedTitle).toBeHidden();
  await playhead.press('ControlOrMeta+z');
  await expect(renderedTitle).toBeVisible();
  await playhead.press('Control+y');
  await expect(trim).toHaveAttribute('aria-valuenow',String(shortened));
  await saved(page);
  await page.reload();
  await expect(trim).toHaveAttribute('aria-valuenow',String(shortened));
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();

  const movedStart = 12;
  await dragTrim(startTrim,title.from,movedStart);
  await expect(trim).toHaveAttribute('aria-valuenow',String(shortened-movedStart));
  await playhead.fill(String(movedStart-1));
  await expect(renderedTitle).toBeHidden();
  await playhead.fill(String(movedStart));
  await expect(renderedTitle).toBeVisible();
  await playhead.fill(String(shortened-1));
  await expect(renderedTitle).toBeVisible();
  await playhead.fill(String(shortened));
  await expect(renderedTitle).toBeHidden();
  await undo.click();
  await expect(startTrim).toHaveAttribute('aria-valuenow',String(title.from));
  await expect(trim).toHaveAttribute('aria-valuenow',String(shortened));
  await expect(undo).toBeDisabled();
  await redo.click();
  await saved(page);
  await page.reload();
  await expect(startTrim).toHaveAttribute('aria-valuenow',String(movedStart));
  await expect(trim).toHaveAttribute('aria-valuenow',String(shortened-movedStart));

  await label(newName).press('Shift+F10');
  await menu.getByRole('menuitem',{name:'Layer timing…'}).click();
  const timing = page.getByRole('dialog',{name:'Layer timing'});
  await expect(timing.getByLabel('Start frame')).toHaveValue(String(movedStart));
  await expect(timing.getByLabel('Duration (frames)')).toHaveValue(String(shortened-movedStart));
  const start = 10;
  await timing.getByLabel('Start frame').fill(String(start));
  await timing.getByLabel('Duration (frames)').fill(String(shortened+1));
  await timing.getByRole('button',{name:'Apply',exact:true}).click();
  await expect(trim).toHaveAttribute('aria-valuenow',String(shortened+1));
  await trim.press('End');
  await expect(trim).toHaveAttribute('aria-valuenow',String(sceneDuration-start));
  await trim.press('ArrowLeft');
  await expect(trim).toHaveAttribute('aria-valuenow',String(sceneDuration-start-1));
  await trim.press('Home');
  await expect(trim).toHaveAttribute('aria-valuenow','1');
  const [left,right] = await Promise.all([startTrim.boundingBox(),trim.boundingBox()]);
  assert.ok(left.x+left.width<=right.x+1,'Both handles remain reachable on a one-frame clip');
  await startTrim.press('Home');
  await expect(startTrim).toHaveAttribute('aria-valuenow','0');
  await expect(trim).toHaveAttribute('aria-valuenow',String(start+1));
  await startTrim.press('End');
  await expect(startTrim).toHaveAttribute('aria-valuenow',String(start));
  await expect(trim).toHaveAttribute('aria-valuenow','1');
  await saved(page);
  const editedScene = (await record(page)).scenes[0];
  assert.equal(editedScene.duration,sceneDuration);
  assert.deepEqual(editedScene.layers,[base,{...title,name:newName,from:start,duration:1}]);

  const desktop = page.viewportSize();
  await page.setViewportSize({width:390,height:844});
  await expect(nav).toHaveCount(0);
  await expect(back).toBeVisible();
  assert.equal(await page.locator('.ms-toolbar').evaluate(toolbar=>toolbar.getBoundingClientRect().top),0);
  await page.setViewportSize(desktop);
  await back.click();
  await expect(nav).toBeVisible();
  console.log('Timeline reorder, both trim handles, preview timing, rename, confirmed delete, undo, redo, reload and navigation checks passed');
}
