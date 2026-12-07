import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {expect} from '@playwright/test';
import {BufferSource,Input,MP4,WEBM} from 'mediabunny';
import {apply,dialog,draw,fixture,openExample,record,saved,snap} from './helpers.mjs';

async function downloadVideo(page, panel, {width,height,fps,seconds}) {
  await panel.getByRole('button',{name:'Export video',exact:true}).click();
  const link = panel.getByRole('link',{name:'Download video'});
  await expect(link).toBeVisible({timeout:60000});
  const downloading = page.waitForEvent('download');
  await link.click();
  const file = await downloading;
  assert.match(file.suggestedFilename(), /\.(mp4|webm)$/);
  const input = new Input({formats:[MP4,WEBM],source:new BufferSource(await readFile(await file.path()))});
  try {
    const video = await input.getPrimaryVideoTrack();
    assert.ok(video,'A video track was downloaded');
    assert.equal(await video.getDisplayWidth(),width);
    assert.equal(await video.getDisplayHeight(),height);
    assert.ok(Math.abs(await video.computeDuration()-seconds) < 0.002);
    const stats = await video.computePacketStats();
    assert.equal(stats.packetCount,seconds*fps);
    assert.ok(Math.abs(stats.averagePacketRate-fps) < 0.02);
  } finally {
    input.dispose();
  }
  return link;
}

async function sampleRed(link) {
  return link.evaluate(async element => {
    const video = document.createElement('video');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    const wait = event => new Promise((resolve,reject) => {
      video.addEventListener(event,resolve,{once:true});
      video.addEventListener('error',reject,{once:true});
    });
    const loaded = wait('loadeddata');
    video.src = element.href;
    await loaded;
    const red = () => {
      ctx.drawImage(video,200,200,1,1,0,0,1,1);
      return ctx.getImageData(0,0,1,1).data[0];
    };
    const start = red();
    const seeked = wait('seeked');
    video.currentTime = 2;
    await seeked;
    return [start,red()];
  });
}

export async function exportChecks(page,site) {
  await openExample(page,site,'Blank');
  let panel = await dialog(page,'Add layer');
  await panel.getByLabel('Layer type').selectOption('video');
  await panel.getByLabel('Video file').setInputFiles(path.join(fixture,'media','A.mp4'));
  await apply(panel);
  await draw(page,60);
  await saved(page);
  const before = await record(page);
  panel = await dialog(page,'Export video');
  await expect(panel.getByLabel('Resolution')).toHaveValue('Original');
  await expect(panel.getByLabel('Frame rate')).toHaveValue('30');
  await panel.getByLabel('Resolution').selectOption('720p');
  await panel.getByLabel('Frame rate').selectOption('24');
  await snap(page,'export-settings');
  const link = await downloadVideo(page,panel,{width:1280,height:720,fps:24,seconds:3});
  const [first,last] = await sampleRed(link);
  assert.ok(first < 20 && last > 230,'Export contains the imported video from the start of the timeline');
  await panel.getByRole('button',{name:'Close dialog'}).click();
  assert.deepEqual(await record(page),before);

  await page.goto(site+'/editor/new?example=ShapeCircularProgress');
  await expect(page.locator('.ms-showcase-viewport')).toHaveAttribute('data-frame','65');
  panel = await dialog(page,'Export video');
  await panel.getByLabel('Resolution').selectOption('480p');
  await panel.getByLabel('Frame rate').selectOption('25');
  await downloadVideo(page,panel,{width:854,height:480,fps:25,seconds:3});
  console.log('Studio video downloads preserve timeline timing, imported clips, and selected output settings');
}
