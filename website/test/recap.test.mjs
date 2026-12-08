import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import test from 'node:test';
import {finishRecapLogin,recapActivity,signOutRecap,startRecapLogin} from '../lib/apps/recap-auth.mjs';
import {recapDefaults,recapDefaultsForLocale,recapFieldsForLocale,recapPalettes,recapProject,recapStats,sampleActivity} from '../lib/apps/recap-template.mjs';
import {applySceneOperations} from '../lib/apps/recap-agent.mjs';
import {clearLocalRecap,loadLocalRecap,saveLocalRecap} from '../lib/apps/recap-storage.mjs';
import {recapMessages} from '../lib/i18n/recap.mjs';
import {locales} from '../lib/i18n/routing.mjs';

test('recap authorizes the browser, then uses the verified GitHub identity for calendar requests',async t => {
  const origin = 'https://recap.example';
  const vars = {EDITOR_SITE_URL:origin,EDITOR_SESSION_KEY:randomBytes(32).toString('base64'),GITHUB_CLIENT_ID:'test',GITHUB_CLIENT_SECRET:'fixture'};
  for (const [key,value] of Object.entries(vars)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {if (previous === undefined) delete process.env[key];else process.env[key]=previous;});
  }
  const request = (path,cookie) => new Request(origin+'/api/github-recap/'+path,{headers:cookie ? {cookie} : {}});
  const start = startRecapLogin(request('sign-in?locale=ja'));
  const url = new URL(start.headers.get('location'));
  assert.equal(url.origin,'https://github.com');
  assert.equal(url.searchParams.get('redirect_uri'),origin+'/api/github-recap/callback');
  const browser = start.headers.getSetCookie()[0].split(';')[0];
  const invalid = await finishRecapLogin(request('callback?state=wrong&code=ignore',browser));
  assert.match(invalid.headers.get('location'),/expired/);
  const state = url.searchParams.get('state');
  const cancelled = await finishRecapLogin(request('callback?state='+state+'&error=access_denied',browser));
  assert.equal(cancelled.headers.get('location'),'/ja/examples/github-recap?login=cancelled');
  let calls = 0;
  t.mock.method(globalThis,'fetch',async (address,options) => {
    calls++;
    if (address === 'https://github.com/login/oauth/access_token') {
      assert.equal(options.body.get('code'),'fixture-code');
      assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'),url.searchParams.get('code_challenge'));
      return Response.json({access_token:'visitor-only-token'});
    }
    assert.equal(new Headers(options.headers).get('authorization'),'Bearer visitor-only-token');
    if (address === 'https://api.github.com/user') return Response.json({login:'recap-user'});
    const {variables,query} = JSON.parse(options.body);
    assert.equal(variables.login,'recap-user');
    assert.match(query,/repos_commitDays:commitContributionsByRepository/);
    assert.match(query,/repos_pullRequests:pullRequestContributionsByRepository/);
    const repository = {nameWithOwner:'recap-user/atlas',visibility:'PUBLIC',primaryLanguage:{name:'Swift',color:'#f05138'},stargazerCount:23};
    const group = {repository,contributions:{totalCount:3}};
    return Response.json({data:{user:{contributionsCollection:{commits:7,reviews:1,issues:0,pullRequests:3,
      repos_commitDays:[group,{...group,repository:{...repository,visibility:'PRIVATE',nameWithOwner:'org/private'}}],
      repos_pullRequests:[group],contributionCalendar:{weeks:[{contributionDays:[
        {date:'2024-02-29',contributionCount:11,contributionLevel:'THIRD_QUARTILE'}]}]}}}}});
  });
  const finish = await finishRecapLogin(request('callback?state='+state+'&code=fixture-code',browser));
  assert.equal(finish.headers.get('location'),'/ja/examples/github-recap');
  const sessionHeader = finish.headers.getSetCookie()[1];
  assert.ok(!sessionHeader.includes('visitor-only-token'));
  assert.match(sessionHeader,/HttpOnly/);
  const session = sessionHeader.split(';')[0];
  assert.equal((await recapActivity(request('activity?year=2024'))).status,401);
  assert.equal((await recapActivity(request('activity?year=bad',session))).status,400);
  const result = await recapActivity(request('activity?year=2024&username=someone-else',session));
  assert.equal(result.status,200);
  assert.match(result.headers.get('cache-control'),/no-store/);
  const data = await result.json();
  assert.equal(data.username,'recap-user');
  assert.equal(data.cells.length,366);
  assert.equal(data.total,11);
  assert.equal(data.cells.find(cell => cell.date==='2024-02-29').level,3);
  assert.deepEqual(data.mix,{commits:7,reviews:1,issues:0,pullRequests:3});
  assert.deepEqual(data.repositories,[{name:'recap-user/atlas',language:'Swift',color:'#f05138',stars:23,commitDays:3,pullRequests:3}]);
  assert.equal(data.languages[0].name,'Swift');
  assert.equal(data.impact.totalStars,23);
  assert.equal(calls,3);
  assert.equal(signOutRecap(new Request(origin,{headers:{origin:'https://different.example'}})).status,403);
  assert.match(signOutRecap(new Request(origin,{headers:{origin}})).headers.get('set-cookie'),/Max-Age=0/);
});

test('the template binds title, palette, orientation and actual activity across all three cut lengths',() => {
  const activity = sampleActivity(2024);
  activity.cells.forEach(cell => {cell.count = cell.date === '2024-03-01' ? 9 : 0;});
  activity.total = 9;
  const project = recapProject(activity,{...recapDefaults,title:'Shipped it',format:'portrait',theme:'orchid'});
  assert.equal(project.width/project.height,9/16);
  assert.equal(project.frames/project.fps,60);
  for (const [length,clips] of [['30',11],['60',17],['90',27]]) {
    const cut = recapProject(activity,{...recapDefaults,length});
    assert.equal(cut.scenes.length,clips);
    assert.equal(cut.frames,cut.scenes.reduce((sum,scene) => sum+scene.duration,0));
    assert.equal(cut.frames/cut.fps,Number(length));
    assert.ok(cut.scenes.every(scene => scene.layers.every(layer => layer.duration > 0 && layer.from+layer.duration <= scene.duration)));
  }
  const [opening,stats] = project.scenes;
  const highlight = project.scenes.find(s => s.id === 'highlight');
  assert.equal(opening.layers.find(l => l.name === 'Title').text,'Shipped it');
  assert.equal(stats.background,'#efb6ff');
  assert.equal(stats.layers.find(l => l.name === 'Total').text,'9');
  assert.equal(highlight.layers.find(l => l.name === 'Days').text,'1 active day');
  assert.equal(highlight.layers.find(l => l.name === 'Month').text,'March');
  const empty = recapProject({...activity,total:0,cells:[]},recapDefaults);
  assert.equal(empty.scenes.find(s => s.id === 'highlight').layers.find(l => l.name === 'Month').text,'No activity');
});

test('extended recaps calculate weekday, week, bookends and contribution milestones from the year calendar',() => {
  const activity = sampleActivity(2024);
  const counts = {'2024-01-01':2,'2024-01-07':1,'2024-01-08':5};
  activity.cells.forEach(cell => {cell.count = counts[cell.date] ?? 0;});
  activity.total = 8;
  const cut = recapProject(activity,{...recapDefaults,length:'90'});
  const value = (clip,layer) => cut.scenes.find(scene => scene.id === clip).layers.find(item => item.name === layer).text;
  assert.equal(value('weekdays','Peak weekday'),'Monday');
  assert.equal(value('peak-week','Week total'),'6');
  assert.equal(value('bookends','First day'),'Jan 1');
  assert.equal(value('bookends','Last day'),'Jan 8');
  assert.equal(value('milestones','Reached 0'),'Jan 1');
  assert.equal(value('milestones','Reached 3'),'Jan 8');
  assert.equal(cut.scenes.find(scene => scene.id === 'heatmap').layers.filter(layer => /^2024-/.test(layer.name)).length,366);
  const empty = recapProject({...activity,total:0,cells:[]},{...recapDefaults,length:'90'});
  assert.ok(empty.scenes.find(scene => scene.id === 'milestones').layers.some(layer => layer.name === 'Empty'));
});

test('the opening and calendar clips show the entire year in the selected palette',() => {
  // This leap year starts on Saturday and occupies 54 calendar columns.
  const activity = sampleActivity(2028);
  for (const cell of activity.cells) cell.count = 0;
  Object.assign(activity.cells[0],{count:4,level:4});
  Object.assign(activity.cells.at(-1),{count:12,level:1});
  activity.total = 16;
  for (const format of ['landscape','portrait']) {
    for (const [theme,[accent]] of Object.entries(recapPalettes)) {
      const project = recapProject(activity,{...recapDefaults,format,theme,length:'30'});
      const opening = project.scenes[0];
      const calendar = project.scenes.find(scene => scene.id === 'heatmap');
      for (const scene of [opening,calendar]) {
        const panel = scene.layers.find(layer => layer.name === 'Calendar panel');
        const tiles = scene.layers.filter(layer => layer.name.startsWith('2028-'));
        assert.deepEqual(tiles.map(layer => layer.name),activity.cells.map(cell => cell.date));
        assert.equal(tiles[0].color,accent);
        assert.equal(tiles.at(-1).color,scene.layers.find(layer => layer.name === 'Intensity 1').color);
        assert.equal(tiles[1].color,scene.layers.find(layer => layer.name === 'Intensity 0').color);
        assert.ok(tiles.every(({x,y,width,height}) => x >= panel.x && x+width <= panel.x+panel.width &&
          y >= panel.y && y+height <= panel.y+panel.height));
        assert.ok(panel.y+panel.height <= project.height);
        const firstSunday = tiles.find(layer => layer.name === '2028-01-02');
        const julySunday = tiles.find(layer => layer.name === '2028-07-02');
        assert.equal(julySunday.y > firstSunday.y,format === 'portrait');
        assert.ok(tiles.every(layer => layer.from === 0));
        const pulses = scene.layers.filter(layer => layer.name.startsWith('Highlight '));
        assert.deepEqual(pulses.map(layer => layer.name.slice(10)),tiles.map(layer => layer.name));
        assert.ok(pulses.every((layer,i) => (i === 0 || layer.from > pulses[i-1].from) &&
          Math.ceil(layer.from) < layer.from+layer.duration));
      }
    }
  }
});

test('streak and highlights calendars mark the actual endpoints, active days and peak month',() => {
  const activity = sampleActivity(2024);
  const counts = {'2024-01-30':1,'2024-01-31':2,'2024-02-01':1,'2024-02-03':3,'2024-06-05':10,'2024-06-07':2};
  activity.cells.forEach(cell => {cell.count = counts[cell.date] ?? 0;});
  activity.total = 19;
  for (const format of ['landscape','portrait']) {
    const project = recapProject(activity,{...recapDefaults,format,theme:'glacier'});
    const streak = project.scenes.find(scene => scene.id === 'streak');
    const closing = project.scenes.find(scene => scene.id === 'highlight');
    const layer = (scene,name) => scene.layers.find(item => item.name === name);
    const pulses = scene => scene.layers.filter(item => item.name.startsWith('Highlight ')).map(item => item.name.slice(10));
    assert.equal(layer(streak,'Streak').text,'3 days');
    assert.equal(layer(streak,'Start date').text,'Start · Jan 30');
    assert.equal(layer(streak,'End date').text,'End · Feb 1');
    for (const date of ['2024-01-30','2024-02-01']) {
      assert.equal(layer(streak,date).color,layer(streak,'Legend swatch Start / end').color);
    }
    assert.equal(layer(streak,'2024-01-31').color,layer(streak,'Legend swatch Streak day').color);
    assert.deepEqual(pulses(streak),['2024-01-30','2024-01-31','2024-02-01']);
    assert.equal(layer(closing,'Month').text,'June');
    assert.equal(layer(closing,'Days').text,'6 active days');
    assert.equal(layer(closing,'2024-06-05').color,layer(closing,'Legend swatch Peak month').color);
    assert.equal(layer(closing,'2024-02-03').color,layer(closing,'Legend swatch Active day').color);
    assert.deepEqual(pulses(closing),Object.keys(counts));

    const empty = recapProject({...activity,total:0,cells:[]},{...recapDefaults,format});
    const emptyStreak = empty.scenes.find(scene => scene.id === 'streak');
    assert.equal(layer(emptyStreak,'Streak status').text,'No contributions this year');
    assert.deepEqual(pulses(emptyStreak),[]);
  }
});

test('recap includes Magic Move anchors, enriched insights, and persona & language scenes',() => {
  const activity = sampleActivity(2025);
  const stats = recapStats(activity);
  assert.ok(stats.persona?.title);
  assert.ok(stats.languages.length > 0);
  assert.equal(stats.weekdayPct + stats.weekendPct,100);
  assert.ok(stats.consistencyPct > 0 && stats.consistencyPct <= 100);
  assert.ok(stats.momentumLabel.length > 0);

  const magicCut = recapProject(activity,{...recapDefaults,transitions:'magic',length:'30'});
  assert.ok(magicCut.scenes.some(s => s.id === 'languages'));
  assert.ok(magicCut.scenes.some(s => s.id === 'persona'));
  assert.ok(magicCut.scenes.some(s => s.transition?.type === 'magic-move'));
  const streak = magicCut.scenes.find(s => s.id === 'streak');
  const highlight = magicCut.scenes.find(s => s.id === 'highlight');
  assert.equal(highlight.transition?.type,'magic-move');
  assert.ok(streak.layers.some(l => l.magicId === 'cal-panel'));
  assert.ok(highlight.layers.some(l => l.magicId === 'cal-panel'));

  const snappyCut = recapProject(activity,{...recapDefaults,transitions:'snappy',length:'30'});
  assert.ok(snappyCut.scenes.slice(1).every(s => s.transition?.type === 'crossfade'));
});

test('recap video, stats, and customization fields support all site locales and explicit video language override',() => {
  const activity = sampleActivity(2025);
  for (const locale of locales) {
    const messages = recapMessages(locale);
    assert.ok(Object.values(messages).every(value => typeof value === 'string' && value.length > 0),`Missing messages for ${locale}`);
    const fields = recapFieldsForLocale(locale);
    const defaults = recapDefaultsForLocale(locale);
    assert.equal(fields.find(f => f.id === 'title').label,messages.fieldTitle);
    assert.equal(defaults.title,messages.defaultOpeningTitle);
    const stats = recapStats(activity,locale);
    assert.equal(stats.persona.badge,messages.personaBadge);
    for (const format of ['landscape','portrait']) {
      const cut = recapProject(activity,{...defaults,format,length:'90'},locale);
      assert.equal(cut.locale,locale);
      assert.equal(cut.scenes[0].name,messages.sceneOpening);
      assert.equal(cut.scenes[0].layers.find(l => l.name === 'Title').text,messages.defaultOpeningTitle);
      assert.equal(cut.scenes[0].layers.find(l => l.name === 'Calendar caption').text,messages.contributionCalendar);
      assert.equal(cut.scenes[0].layers.find(l => l.name === 'Legend low').text,messages.less);
      assert.equal(cut.scenes[0].layers.find(l => l.name === 'Legend high').text,messages.more);
      const activityScene = cut.scenes.find(s => s.id === 'activity');
      assert.equal(activityScene.layers.find(l => l.name === 'Total').countLocale,locale);
      assert.equal(activityScene.layers.find(l => l.name === 'Metric').text,messages.contributionsLower);
      const streak = cut.scenes.find(s => s.id === 'streak');
      assert.equal(streak.layers.find(l => l.name === 'Heading').text,messages.longestStreakHeading);
      assert.ok(streak.layers.find(l => l.name === 'Legend swatch Start / end'));
      assert.equal(streak.layers.find(l => l.name === 'Legend Start / end').text,messages.legendStartEnd);
      const persona = cut.scenes.find(s => s.id === 'persona');
      assert.equal(persona.layers.find(l => l.name === 'Persona title').text,stats.persona.title);
      for (const scene of cut.scenes) {
        for (const layer of scene.layers) {
          if (layer.kind === 'text') {
            assert.ok(layer.x >= 0 && layer.x < cut.width,`Text layer ${scene.id}/${layer.name} out of bounds in ${locale} ${format}: x=${layer.x}`);
            assert.ok(layer.fontSize > 0,`Text layer ${scene.id}/${layer.name} invalid fontSize in ${locale} ${format}`);
          }
        }
      }
    }
  }
  // Explicit video language override takes precedence over page locale.
  const jaInEn = recapProject(activity,{...recapDefaults,title:'',language:'ja',length:'30'},'en');
  assert.equal(jaInEn.locale,'ja');
  assert.equal(jaInEn.scenes[0].name,recapMessages('ja').sceneOpening);
  assert.equal(jaInEn.scenes[0].layers.find(l => l.name === 'Title').text,recapMessages('ja').defaultOpeningTitle);
});

test('applySceneOperations edits scenes, layers, transitions, and recalculates frame totals',() => {
  const activity = sampleActivity(2025);
  const base = recapProject(activity,{...recapDefaults,length:'30'});
  const project = applySceneOperations(base,[
    {op:'set_scene',sceneId:'intro',background:'#101420',transitionType:'zoom-through',transitionDuration:12},
    {op:'set_layer',sceneId:'intro',layerName:'Title',text:'Code Odyssey',color:'#ffdd66'},
    {op:'add_text',sceneId:'intro',name:'Subtitle',text:'Built with MotionSwift',x:60,y:210,fontSize:28,color:'#ffffff'},
    {op:'add_scene',name:'Thank you',background:'#080c14',duration:48,transitionType:'magic-move',
      eyebrow:'OUTRO',headline:'See you next year',subtitle:'Keep shipping'},
  ]);
  const intro = project.scenes.find(s => s.id === 'intro');
  assert.equal(intro.background,'#101420');
  assert.equal(intro.transition.type,'zoom-through');
  assert.equal(intro.layers.find(l => l.name === 'Title').text,'Code Odyssey');
  assert.equal(intro.layers.find(l => l.name === 'Subtitle').text,'Built with MotionSwift');
  assert.ok(project.scenes.some(s => s.name === 'Thank you'));
  assert.equal(project.frames,project.scenes.reduce((sum,s) => sum+s.duration,0));
});

test('local recap storage saves, loads, and clears per (username, year) cleanly',async t => {
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    get length() { return store.size; },
    key:i => [...store.keys()][i] ?? null,
    getItem:k => store.has(k) ? store.get(k) : null,
    setItem:(k,v) => store.set(k,String(v)),
    removeItem:k => store.delete(k),
  };
  t.after(() => {
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  });
  const blob = new Blob([new Uint8Array([1,2,3,4])],{type:'image/png'});
  const blobs = new Map([['img-1',blob]]);
  const project = {assets:[{id:'img-1',kind:'image',name:'Backdrop'}],scenes:[]};
  await saveLocalRecap('octocat',2025,{answers:{...recapDefaults,theme:'orchid'},project,customized:true,chat:[{prompt:'Hi',reply:'Done'}]},blobs,null);
  const loaded = await loadLocalRecap('octocat',2025);
  assert.equal(loaded.record.answers.theme,'orchid');
  assert.equal(loaded.record.customized,true);
  assert.equal(loaded.blobs.size,1);
  assert.equal(loaded.blobs.get('img-1').size,4);
  await clearLocalRecap('octocat',2025);
  assert.equal(await loadLocalRecap('octocat',2025),null);
});
