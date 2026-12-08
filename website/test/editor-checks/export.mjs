import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {expect} from '@playwright/test';
import {BufferSource,Input,MP4,WEBM} from 'mediabunny';
import {apply,dialog,draw,fixture,openExample,record,saved,snap} from './helpers.mjs';

async function downloadVideo(page, panel, {width,height,fps,seconds,transparent=false}) {
  await panel.getByRole('button',{name:'Export video',exact:true}).click();
  const link = panel.getByRole('link',{name:'Download video'});
  await expect(link).toBeVisible({timeout:60000});
  const downloading = page.waitForEvent('download');
  await link.click();
  const file = await downloading;
  assert.match(file.suggestedFilename(), transparent ? /\.webm$/ : /\.(mp4|webm)$/);
  const input = new Input({formats:[MP4,WEBM],source:new BufferSource(await readFile(await file.path()))});
  try {
    const video = await input.getPrimaryVideoTrack();
    assert.ok(video,'A video track was downloaded');
    assert.equal(await video.canBeTransparent(),transparent);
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

async function sampleVideo(link, {x,y,width,height,time}) {
  return link.evaluate(async (element, {x,y,width,height,time}) => {
    const video = document.createElement('video');
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(width,32);
    canvas.height = Math.min(height,18);
    const ctx = canvas.getContext('2d');
    const wait = event => new Promise((resolve,reject) => {
      video.addEventListener(event,resolve,{once:true});
      video.addEventListener('error',reject,{once:true});
    });
    const loaded = wait('loadeddata');
    video.src = element.href;
    await loaded;
    const pixels = () => {
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(video,x,y,width,height,0,0,canvas.width,canvas.height);
      return Array.from(ctx.getImageData(0,0,canvas.width,canvas.height).data);
    };
    async function seek(time) {
      const seeking = wait('seeked');
      video.currentTime = time;
      await seeking;
    }
    await seek(0.02);
    const start = pixels();
    await seek(time);
    return [start,pixels()];
  }, {x,y,width,height,time});
}

const previewSample = canvas => canvas.evaluate(source => {
  const sample = document.createElement('canvas');
  sample.width = 32;
  sample.height = 18;
  const ctx = sample.getContext('2d');
  ctx.drawImage(source,0,0,sample.width,sample.height);
  return Array.from(ctx.getImageData(0,0,sample.width,sample.height).data);
});

export async function sourceExportCheck(page) {
  let panel = await dialog(page,'Export video');
  const link = await downloadVideo(page,panel,{width:640,height:360,fps:30,seconds:3});
  const [first,later] = await sampleVideo(link,{x:300,y:200,width:1,height:1,time:1.5});
  assert.ok(first[2]>first[0]+20 && later[0]>later[2]+50,'Source-based export follows the changed Remotion frame');
  await panel.getByRole('button',{name:'Close dialog'}).click();

  panel = await dialog(page,'Export video');
  await panel.getByLabel('Format').selectOption({label:'Transparent WebM'});
  const transparent = await downloadVideo(page,panel,{width:640,height:360,fps:30,seconds:3,transparent:true});
  const [caption] = await sampleVideo(transparent,{x:0,y:0,width:240,height:36,time:1.5});
  const [background] = await sampleVideo(transparent,{x:300,y:200,width:1,height:1,time:1.5});
  assert.ok(caption.some((value,index) => index % 4 === 3 && value > 60),'The source caption remains visible');
  assert.ok(background[3] < 10,'The Remotion scene backdrop becomes transparent');
  await panel.getByRole('button',{name:'Close dialog'}).click();
}

export async function crystalOrbitChecks(page,site) {
  await page.goto(site+'/examples');
  await page.getByRole('link',{name:'Edit Crystal Orbit in Studio',exact:true}).click();
  const preview = page.locator('.ms-showcase-viewport');
  await expect(preview).toHaveAttribute('data-frame','45',{timeout:15000});
  await saved(page);
  await snap(page,'crystal-orbit');
  const canvas = preview.locator('.ms-showcase-frame canvas');
  const map = preview.getByRole('img',{name:'Camera path, top view'});
  await expect(map).toBeVisible();
  await expect(map).toHaveAttribute('data-frame','45');
  const originalMap = await map.evaluate(node => node.toDataURL());
  const position = preview.getByLabel('Camera position');
  const slider = page.getByRole('slider',{name:'Playhead'});
  const initial = await canvas.evaluate(node => node.toDataURL());
  const original = await previewSample(canvas);
  const originalPosition = /X 7\.50.*Y 1\.75.*Z -0\.50/;
  await expect(position).toHaveText(originalPosition);
  await slider.fill('0');
  await expect(preview).toHaveAttribute('data-frame','0');
  await expect(map).toHaveAttribute('data-frame','0');
  assert.notEqual(await map.evaluate(node => node.toDataURL()),originalMap,'The camera marker follows the playhead');
  await expect(position).toHaveText(/X 0\.00.*Y 3\.50.*Z 13\.00/);
  assert.notEqual(await canvas.evaluate(node => node.toDataURL()),initial,'Scrubbing should render a different 3D frame');
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await expect(preview).toHaveAttribute('data-frame','89',{timeout:15000});
  await slider.fill('45');
  await expect(preview).toHaveAttribute('data-frame','45');
  let camera = await dialog(page,'Edit camera');
  await apply(camera);
  await expect(page.locator('[data-camera-keyframe="45"]')).toHaveCount(0);
  camera = await dialog(page,'Edit camera');
  const axes = camera.getByRole('group',{name:'Camera position'});
  await axes.getByLabel('X',{exact:true}).fill('0');
  await axes.getByLabel('Y',{exact:true}).fill('4');
  await axes.getByLabel('Z',{exact:true}).fill('10');
  await camera.getByRole('group',{name:'Look-at target'}).getByLabel('Y',{exact:true}).fill('0.25');
  await camera.getByLabel('Field of view (°)').fill('54');
  await camera.getByLabel('Roll (°)').fill('0');
  await snap(page,'crystal-orbit-camera');
  await apply(camera);
  const editedPosition = /X 0\.00.*Y 4\.00.*Z 10\.00/;
  await expect(position).toHaveText(editedPosition);
  await expect.poll(() => map.evaluate(node => node.toDataURL())).not.toBe(originalMap);
  await expect(page.locator('[data-camera-keyframe="45"]')).toBeVisible();
  assert.notEqual(await canvas.evaluate(node => node.toDataURL()),initial);
  await saved(page);
  await page.reload();
  await expect(position).toHaveText(editedPosition);
  await expect(map).toHaveAttribute('data-frame','45');
  await snap(page,'crystal-orbit-minimap');

  await preview.getByRole('button',{name:'Orbit camera'}).click();
  const {x,y,width,height} = await preview.boundingBox();
  await page.mouse.move(x+width/2,y+height/2);
  await page.mouse.down();
  await page.mouse.move(x+width*0.68,y+height*0.6,{steps:6});
  await expect(position).not.toHaveText(editedPosition);
  await page.mouse.up();
  await saved(page);
  assert.notDeepEqual((await record(page)).scenes[0].layers[0].cameraKeys[0].position,[0,4,10]);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(position).toHaveText(editedPosition);

  camera = await dialog(page,'Edit camera');
  await expect(camera.getByRole('group',{name:'Look-at target'}).getByLabel('Y',{exact:true})).toHaveValue('0.25');
  await expect(camera.getByLabel('Field of view (°)')).toHaveValue('54');
  await expect(camera.getByLabel('Roll (°)')).toHaveValue('0');
  await camera.getByRole('button',{name:'Reset keyframe'}).click();
  await page.getByRole('dialog',{name:'Reset keyframe'}).getByRole('button',{name:'Reset keyframe'}).click();
  await expect(position).toHaveText(originalPosition);
  await expect(page.locator('[data-camera-keyframe="45"]')).toHaveCount(0);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(position).toHaveText(editedPosition);
  const edited = await previewSample(canvas);
  const panel = await dialog(page,'Export video');
  const link = await downloadVideo(page,panel,{width:640,height:360,fps:30,seconds:3});
  const [first,later] = await sampleVideo(link,{x:0,y:0,width:640,height:360,time:1.5});
  assert.ok(first.some((value,index) => index % 4 !== 3 && value > 100),'The exported scene has lit geometry');
  assert.ok(first.filter((value,index) => index % 4 !== 3 && Math.abs(value-later[index]) > 10).length > first.length / 8,
    'The export contains the changing camera and orbit');
  const difference = reference => later.reduce((sum,value,index) => sum + Math.abs(value-reference[index]),0);
  assert.ok(difference(edited) < difference(original) / 2,'The exported frame uses the edited camera');
  await panel.getByRole('button',{name:'Close dialog'}).click();
}

async function transparentExportChecks(page,site) {
  await openExample(page,site,'Pulse');
  const before = await record(page);
  let panel = await dialog(page,'Export video');
  await expect(panel.getByLabel('Format')).toHaveValue('auto');
  await panel.getByLabel('Format').selectOption({label:'Transparent WebM'});
  let link = await downloadVideo(page,panel,{width:640,height:360,fps:30,seconds:3,transparent:true});
  const [square,cleared] = await sampleVideo(link,{x:56,y:56,width:1,height:1,time:2});
  assert.ok(square.every(value => value > 220),'The light square remains opaque');
  assert.ok(cleared[3] < 10,'The area behind the moving square becomes transparent');
  const [edge] = await sampleVideo(link,{x:300,y:160,width:20,height:20,time:2});
  assert.ok(edge.some((value,index) => index % 4 === 3 && value > 20 && value < 230),
    'Antialiased shape edges retain partial alpha');
  await panel.getByRole('button',{name:'Close dialog'}).click();
  assert.deepEqual(await record(page),before);

  await page.goto(site+'/editor/new?example=ShapeCircularProgress');
  await expect(page.locator('.ms-showcase-viewport')).toHaveAttribute('data-frame','65');
  panel = await dialog(page,'Export video');
  await panel.getByLabel('Format').selectOption({label:'Transparent WebM'});
  await panel.getByLabel('Resolution').selectOption('480p');
  await panel.getByLabel('Frame rate').selectOption('25');
  link = await downloadVideo(page,panel,{width:854,height:480,fps:25,seconds:3,transparent:true});
  const [,backdrop] = await sampleVideo(link,{x:0,y:0,width:1,height:1,time:2});
  const [,ring] = await sampleVideo(link,{x:417,y:180,width:20,height:16,time:2});
  assert.ok(backdrop[3] < 10,'The composition backdrop becomes transparent');
  assert.ok(ring.some((value,index) => index % 4 === 3 && value > 180),'The progress ring remains visible');
  await panel.getByRole('button',{name:'Close dialog'}).click();
  console.log('Transparent WebM downloads retain moving artwork, partial alpha and clear scene backdrops');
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
  const [[first],[last]] = await sampleVideo(link,{x:200,y:200,width:1,height:1,time:2});
  assert.ok(first < 20 && last > 230,'Export contains the imported video from the start of the timeline');
  await panel.getByRole('button',{name:'Close dialog'}).click();
  assert.deepEqual(await record(page),before);

  await transparentExportChecks(page,site);
  await crystalOrbitChecks(page,site);
  console.log('Studio video downloads preserve timeline timing, imported clips, selected output settings and the animated 3D scene');
}
