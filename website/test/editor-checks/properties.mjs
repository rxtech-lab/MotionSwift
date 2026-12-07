import {expect} from '@playwright/test';
import {apply, dialog, openExample, saved, snap} from './helpers.mjs';

export async function propertyChecks(page, site) {
  const inspector = page.getByRole('complementary', {name:'Scene inspector'});
  const properties = inspector.getByRole('region', {name:'Layer properties'});
  const overlay = page.getByRole('dialog');
  const undo = page.getByRole('button', {name:'Undo', exact:true});
  const width = properties.getByRole('button', {name:'Edit Width', exact:true});

  await openExample(page, site, 'Pulse');
  await expect(inspector.getByRole('button', {name:/^(Remove|Delete) layer$/})).toHaveCount(0);
  await inspector.getByRole('button', {name:'Spring', exact:true}).click();
  await expect(properties.getByText('Width', {exact:true})).toBeVisible();
  await expect(width).toHaveCount(0);
  await inspector.getByRole('button', {name:'Light square', exact:true}).click();

  await width.click();
  const field = overlay.getByLabel('Value', {exact:true});
  await expect(field).toHaveValue('48');
  await field.fill('80');
  await apply(overlay);
  await saved(page);
  const pixel = () => page.locator('canvas').evaluate(canvas =>
    Array.from(canvas.getContext('2d').getImageData(90,40,1,1).data));
  await expect.poll(pixel).toEqual([241,250,238,255]);

  await width.press('Shift+F10');
  await page.getByRole('menuitem', {name:'Delete property'}).click();
  await expect(overlay).toHaveAccessibleName('Delete Width?');
  await overlay.getByRole('button', {name:'Delete property'}).click();
  await expect(width).toHaveCount(0);
  await expect.poll(pixel).toEqual([29,53,87,255]);
  await undo.click();
  await expect(width).toContainText('80');
  await expect.poll(pixel).toEqual([241,250,238,255]);

  await page.goto(site + '/editor/new?example=BackgroundAurora');
  const text = page.locator('.ms-showcase-frame').getByText('AURORA', {exact:true});
  const fontSize = properties.getByRole('button', {name:'Edit Font size', exact:true});
  await expect(text).toHaveCSS('font-size', '60px');
  await expect(properties.getByText('Opacity', {exact:true})).toBeVisible();
  await expect(properties.getByRole('button', {name:'Edit Opacity'})).toHaveCount(0);
  await snap(page, 'property-inspector');
  await fontSize.click();
  await expect(field).toHaveValue('60');
  await snap(page, 'property-editor');
  await field.fill('72');
  await apply(overlay);
  await expect(text).toHaveCSS('font-size', '72px');

  const form = await dialog(page, 'Add property');
  await form.getByRole('combobox', {name:'Property', exact:true}).selectOption('letterSpacing');
  await field.fill('2');
  await form.getByRole('button', {name:'Add property'}).click();
  await expect(text).toHaveCSS('letter-spacing', '2px');

  await fontSize.click({button:'right'});
  const menu = page.getByRole('menu', {name:'Actions for Font size'});
  await expect(menu.getByRole('menuitem', {name:'Edit property'})).toBeVisible();
  await snap(page, 'property-context-menu');
  await menu.getByRole('menuitem', {name:'Delete property'}).click();
  await overlay.getByRole('button', {name:'Cancel'}).click();
  await expect(fontSize).toContainText('72');
  await fontSize.click({button:'right'});
  await menu.getByRole('menuitem', {name:'Delete property'}).click();
  await overlay.getByRole('button', {name:'Delete property'}).click();
  await expect(fontSize).toHaveCount(0);
  await expect(text).not.toHaveCSS('font-size', '72px');
  await saved(page);
  await page.reload();
  await expect(text).toHaveCSS('letter-spacing', '2px');
  await expect(fontSize).toHaveCount(0);
  console.log('Layer property edits, right-click and keyboard deletion, undo and saved showcase overrides passed');
}
