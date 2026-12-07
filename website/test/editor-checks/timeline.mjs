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
  const menu = page.getByRole('menu');

  await expect(nav).toHaveCount(0);
  await expect(back).toBeVisible();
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
  await undo.click();
  await expect(names).toHaveText([title.name,base.name]);
  await label(title.name).press('Shift+F10');
  await menu.getByRole('menuitem',{name:'Move down'}).click();
  await expect(names).toHaveText([base.name,title.name]);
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
  const desktop = page.viewportSize();
  await page.setViewportSize({width:390,height:844});
  await expect(nav).toHaveCount(0);
  await expect(back).toBeVisible();
  assert.equal(await page.locator('.ms-toolbar').evaluate(toolbar=>toolbar.getBoundingClientRect().top),0);
  await page.setViewportSize(desktop);
  await back.click();
  await expect(nav).toBeVisible();
  console.log('Timeline drag, preview stacking, rename, confirmed delete, undo, reload and editor navigation checks passed');
}
