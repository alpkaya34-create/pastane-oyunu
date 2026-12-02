const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const output = path.join(__dirname, 'artifacts');
fs.mkdirSync(output, {recursive: true});
const server = http.createServer((req, res) => {
  let file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', ({'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css'})[path.extname(file)] || 'application/octet-stream');
  res.end(fs.readFileSync(file));
});

const firebaseMock = `(() => {
const listeners = []; const data = {}; let user = null;
window.__cloudWrites = []; window.__authCalls = []; window.__cloudData = data;
const auth = {
 get currentUser() { return user; },
 onAuthStateChanged(fn) { listeners.push(fn); setTimeout(() => fn(user), 0); },
 async createUserWithEmailAndPassword(email) { window.__authCalls.push('register'); user = {uid: 'test-user'}; listeners.forEach(fn => fn(user)); return {user}; },
 async signInWithEmailAndPassword(email) { window.__authCalls.push('login'); user = {uid: 'test-user'}; listeners.forEach(fn => fn(user)); return {user}; },
 async signOut() { user = null; listeners.forEach(fn => fn(null)); },
 async sendPasswordResetEmail() {}
};
function database() { return {ref(key) { return {
 async once() { if(window.__failCloud) throw Error('mock failure'); if(window.__cloudDelay) await new Promise(r=>setTimeout(r, window.__cloudDelay)); return {exists: () => !!data[key], val: () => data[key]}; },
 async update(snapshot) { window.__cloudWrites.push({key, snapshot}); data[key] = JSON.parse(JSON.stringify(snapshot)); }
}; }}; } database.ServerValue = {TIMESTAMP: 1};
window.firebase = {apps: [{}], auth: () => auth, database, initializeApp() {}};
})();`;

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/pastane.html`;
  const browser = await chromium.launch({executablePath: process.env.BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args:['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox']});
  const context = await browser.newContext({viewport:{width:390,height:844}, deviceScaleFactor:1});
  const errors = [];
  async function pageWithMock(mock = true) {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://www.gstatic.com/**', route => route.fulfill({contentType:'application/javascript',body:''}));
    if (mock) await page.addInitScript(firebaseMock);
    await page.goto(url); await page.waitForSelector('#auth-guest', {state:'visible'});
    return page;
  }
  let page = await pageWithMock();
  await page.screenshot({path:path.join(output,'login-mobile.png')});
  await page.locator('#auth-guest').click();
  await page.waitForFunction(() => isGameActive());
  const coopBoard = await page.evaluate(() => {
    openCoopModal();
    const first = getCoopOffers().map(offer => offer.id);
    coopBoardPeriod = -1;
    const regenerated = getCoopOffers().map(offer => offer.id);
    const nextPeriod = Math.floor(Date.now() / COOP_ROTATION_MS) + 1;
    let rotated;
    let weeklyRotation;
    const originalNow = Date.now;
    try {
      Date.now = () => nextPeriod * COOP_ROTATION_MS + 1000;
      coopBoardPeriod = -1;
      rotated = getCoopOffers().map(offer => offer.id);
      const currentPeriod = Math.floor(originalNow() / COOP_ROTATION_MS);
      const weekStart = Math.floor(currentPeriod / COOP_ROTATION_SLOTS) * COOP_ROTATION_SLOTS;
      const seenByDifficulty = Object.fromEntries(Object.keys(COOP_DIFFICULTIES).map(key => [key, new Set()]));
      let allBoardsHaveDistinctThemes = true;
      let allObjectivesAreMultiStep = true;
      for (let slot = 0; slot < COOP_ROTATION_SLOTS; slot++) {
        Date.now = () => (weekStart + slot) * COOP_ROTATION_MS + 1000;
        coopBoardPeriod = -1;
        const offers = getCoopOffers();
        if (new Set(offers.map(offer => offer.title)).size !== offers.length) allBoardsHaveDistinctThemes = false;
        offers.forEach(offer => {
          seenByDifficulty[offer.difficulty].add(offer.title);
          if (offer.objectives.length < 2) allObjectivesAreMultiStep = false;
        });
      }
      weeklyRotation = {
        uniquePerDifficulty: Object.values(seenByDifficulty).map(titles => titles.size),
        allBoardsHaveDistinctThemes, allObjectivesAreMultiStep,
        durations: Object.values(COOP_DIFFICULTIES).map(settings => settings.durationMs),
        archetypeCount: COOP_MISSION_ARCHETYPES.length, rotationSlots: COOP_ROTATION_SLOTS
      };
    } finally {
      Date.now = originalNow;
      coopBoardPeriod = -1;
      getCoopOffers();
      renderCoopBoard();
    }
    return {first, regenerated, cards: document.querySelectorAll('.coop-challenge').length,
      longHaul: getCoopOffers().filter(offer => offer.durationMs >= 24 * 60 * 60 * 1000).length,
      customObjectives: document.querySelectorAll('#coop-metric, #coop-difficulty').length, nextPeriod, rotated, weeklyRotation,
      savedAromaUses: normalizeGameSnapshot({stats:{aromaUses:19}}).stats.aromaUses};
  });
  assert.equal(coopBoard.first.length, 3);
  assert.deepEqual(coopBoard.regenerated, coopBoard.first);
  assert.ok(coopBoard.rotated.every(id => id.startsWith(`${coopBoard.nextPeriod}-`)));
  assert.equal(coopBoard.cards, 3);
  assert.equal(coopBoard.longHaul, 3);
  assert.equal(coopBoard.customObjectives, 0);
  assert.ok(coopBoard.weeklyRotation.archetypeCount >= coopBoard.weeklyRotation.rotationSlots);
  assert.deepEqual(coopBoard.weeklyRotation.uniquePerDifficulty, Array(3).fill(coopBoard.weeklyRotation.rotationSlots));
  assert.equal(coopBoard.weeklyRotation.allBoardsHaveDistinctThemes, true);
  assert.equal(coopBoard.weeklyRotation.allObjectivesAreMultiStep, true);
  assert.deepEqual(coopBoard.weeklyRotation.durations, [86400000, 259200000, 604800000]);
  assert.equal(coopBoard.savedAromaUses, 19);
  const coopProgress = await page.evaluate(async () => {
    const saved = {stats:{...stats}, state:coopState, db:firebaseDb, ready:firebaseReady, sessionReady:gameSessionReady};
    const room = {
      id:'test-room', participants:{test:{name:'Test'}, friend:{name:'Friend'}},
      challenge:{objectives:[{metric:'breadsBaked',target:100},{metric:'aromaUses',target:30}]},
      progress:{test:{breadsBaked:0,aromaUses:0},friend:{breadsBaked:0,aromaUses:0}},
      status:'active', endsAt:Date.now()+60000
    };
    const database = {coopRooms:{'test-room':room}};
    const get = path => path.split('/').filter(Boolean).reduce((value,key) => value?.[key], database);
    const set = (path,value) => {
      const keys = path.split('/').filter(Boolean);
      const parent = keys.slice(0,-1).reduce((node,key) => node[key] ||= {}, database);
      parent[keys[keys.length-1]] = value;
    };
    firebaseDb = {ref(path='') {
      return {async transaction(update) {
        const current = get(path);
        const next = update(current);
        if (next === undefined) return {committed:false,snapshot:{val:()=>current}};
        set(path,next);
        return {committed:true,snapshot:{val:()=>next}};
      }};
    }};
    coopState = {uid:'test',rooms:{'test-room':room},metricBaseline:{'test-room':{breadsBaked:0,aromaUses:0}}};
    firebaseReady = true; gameSessionReady = true;
    stats.breadsBaked = 120; stats.aromaUses = 22;
    try {
      await updateCoopProgress();
      const partial = {
        status:database.coopRooms['test-room'].status,
        progress:{...database.coopRooms['test-room'].progress.test},
        bars:[...document.querySelectorAll('#coop-mission-list .coop-progress')].map(bar => Number(bar.value))
      };
      stats.aromaUses = 30;
      await updateCoopProgress();
      return {
        partial,
        status:database.coopRooms['test-room'].status,
        progress:database.coopRooms['test-room'].progress.test,
        bars:[...document.querySelectorAll('#coop-mission-list .coop-progress')].map(bar => Number(bar.value))
      };
    } finally {
      Object.assign(stats,saved.stats); coopState=saved.state; firebaseDb=saved.db; firebaseReady=saved.ready; gameSessionReady=saved.sessionReady;
      renderCoopMissions();
    }
  });
  assert.equal(coopProgress.partial.status, 'active');
  assert.deepEqual(coopProgress.partial.progress, {breadsBaked:100,aromaUses:22});
  assert.deepEqual(coopProgress.partial.bars, [100,22]);
  assert.equal(coopProgress.status, 'complete');
  assert.deepEqual(coopProgress.progress, {breadsBaked:100,aromaUses:30});
  assert.deepEqual(coopProgress.bars, [100,30]);
  await page.evaluate(() => closeCoopModal());
  assert.ok(await page.evaluate(() => playerMoney >= 3000 && playerMoney < 3001));
  assert.ok(await page.evaluate(() => Math.abs(getPassiveIncomePerSecond() - 0.025) < 1e-9));
  await page.evaluate(() => {
    playerMoney = 100000; upgradeItem('oven');
  });
  assert.deepEqual(await page.evaluate(() => [upgrades.oven.level,getUpgradeCost(upgrades.oven)]), [2,648]);
  await page.evaluate(() => {upgradeItem('croissant');window.__afterUnlock = playerMoney;upgradeItem('croissant');});
  assert.equal(await page.evaluate(() => playerMoney), await page.evaluate(() => window.__afterUnlock));
  await page.evaluate(() => { setWeather(WEATHER_TYPES.RAIN); });
  assert.equal(await page.evaluate(() => currentWeatherState.id), 'rain');
  await page.evaluate(() => { setWeather(WEATHER_TYPES.SUNNY); });
  assert.equal(await page.evaluate(() => isRaining), false);
  assert.equal(await page.evaluate(() => WEATHER_TYPES.SUNNY.id), 'sunny');
  const aromaUsesBefore = await page.evaluate(() => stats.aromaUses);
  await page.evaluate(() => { for(let i=0;i<16;i++) triggerAromaBoost(); });
  assert.equal(await page.evaluate(() => stats.aromaUses), aromaUsesBefore + 16);
  assert.equal(await page.evaluate(() => comboMultiplier), 2);
  await page.waitForTimeout(900);
  assert.ok(await page.evaluate(() => comboMultiplier < 2));
  await page.evaluate(() => { stats.customersServed = 10; window.__beforeClaim = playerMoney; });
  assert.equal(await page.evaluate(() => BakeryProgress.claimMission('welcome')), true);
  assert.equal(await page.evaluate(() => BakeryProgress.claimMission('welcome')), false);
  assert.ok(await page.evaluate(() => playerMoney >= window.__beforeClaim + 250));
  await page.evaluate(() => { window.BakeryProgress.open(); });
  await page.screenshot({path:path.join(output,'missions-mobile.png')});
  await page.evaluate(() => { BakeryProgress.close(); saveGameToCloud(); });
  const before = await page.evaluate(() => ({money:playerMoney,finance:{...window.financeStats}}));
  await page.reload(); await page.waitForSelector('#auth-guest',{state:'visible'}); await page.locator('#auth-guest').click();
  assert.equal(await page.evaluate(() => BakeryProgress.claimMission('welcome')), false);
  assert.ok(await page.evaluate(() => playerMoney) >= before.money);
  assert.ok(await page.evaluate(() => window.financeStats.upgradeExpense) > 0);
  await page.evaluate(() => {
    const snapshot=JSON.parse(localStorage.getItem('bt_save_v2:guest'));
    snapshot.extra.lastSeen = Date.now() - 100 * 3600000;
    window.__offlineBefore = snapshot.playerMoney;
    window.__offlineRate = getPassiveIncomePerSecond();
    localStorage.setItem('test:offline-expected', String(Math.floor(window.__offlineRate * 14400 * 0.5 * 100) / 100));
    localStorage.setItem('test:offline-before', String(snapshot.playerMoney));
    localStorage.setItem('bt_save_v2:guest',JSON.stringify(snapshot));
    gameSessionReady = false;
  });
  // Suppress exit saving only while installing a historical-save fixture.
  const offline = page;
  await offline.reload(); await offline.waitForSelector('#auth-guest',{state:'visible'});
  await offline.locator('#auth-guest').click();
  await offline.waitForSelector('#offline-modal',{state:'visible'});
  assert.ok(await offline.evaluate(() => playerMoney) > before.money);
  assert.ok(await offline.evaluate(() => Math.abs(playerMoney - Number(localStorage.getItem('test:offline-before')) - Number(localStorage.getItem('test:offline-expected'))) < 1));
  const credit = await offline.evaluate(() => window.financeStats.bonusIncome);
  await offline.reload(); await offline.waitForSelector('#auth-guest',{state:'visible'}); await offline.locator('#auth-guest').click();
  assert.equal(await offline.evaluate(() => window.financeStats.bonusIncome), credit);
  assert.equal(await offline.locator('#offline-modal').isVisible(), false);
  await offline.setViewportSize({width:1440,height:900});
  await offline.screenshot({path:path.join(output,'game-desktop.png')});
  await offline.setViewportSize({width:320,height:568});
  await offline.screenshot({path:path.join(output,'game-small-mobile.png')});
  assert.equal(await offline.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  // Registration uses the registration endpoint and loads cloud before saving.
  await offline.evaluate(async () => { await disconnectCtsAccount(); toggleAuthMode(); window.__cloudDelay = 1500; });
  await offline.locator('#auth-email').fill('test@example.com'); await offline.locator('#auth-password').fill('test-password');
  await offline.locator('#auth-submit').click();
  await offline.waitForTimeout(150);
  assert.equal(await offline.evaluate(() => window.__cloudWrites.length), 0);
  await offline.waitForFunction(() => isGameActive() && activeSaveScope === 'test-user');
  await offline.evaluate(() => window.__cloudDelay = 0);
  assert.equal(await offline.evaluate(() => window.__authCalls[0]), 'register');
  assert.ok(await offline.evaluate(() => playerMoney >= 3000 && playerMoney < 3001));
  await offline.waitForTimeout(400);
  assert.ok(await offline.evaluate(() => window.__cloudWrites.length) > 0);
  assert.equal(await offline.evaluate(() => BakeryProgress.missions().find(g=>g.id==='welcome').claimed), false);
  // A zero-balance cloud save must remain zero, not fall back to guest money.
  await offline.evaluate(async () => {
    await disconnectCtsAccount();
    const key='users/test-user/games/pastry_tycoon';
    window.__cloudData[key]={playerMoney:0,currentTier:1,savedAt:Date.now()+1000};
    toggleAuthMode();
  });
  await offline.locator('#auth-submit').click(); await offline.waitForFunction(() => isGameActive() && activeSaveScope === 'test-user');
  assert.ok(await offline.evaluate(() => playerMoney) < 1);
  await offline.evaluate(() => buyPlayProduct('instant_cash_50k'));
  assert.equal(await offline.evaluate(() => userPurchases.instant_cash_50k), undefined);
  await offline.evaluate(() => openShopModal());
  assert.equal(await offline.locator('#btn-gold-sub').isDisabled(), true);
  await offline.evaluate(() => closeShopModal());
  // Every world theme renders; theme buildings have a usable interior and return path.
  for (let tier = 2; tier <= 10; tier++) {
    await offline.evaluate(t => { applyTierVisuals(t); updateUI(); }, tier);
    await offline.waitForTimeout(80);
    assert.equal(await offline.evaluate(() => !!worldThemeGroup.getObjectByName('theme_bakery')), true);
  }
  await offline.evaluate(() => zoomToBakery());
  assert.equal(await offline.evaluate(() => bakeryGroup.visible && !worldThemeGroup.visible), true);
  await offline.evaluate(() => zoomToStreet());
  assert.equal(await offline.evaluate(() => !bakeryGroup.visible && worldThemeGroup.visible), true);
  // A failed initial cloud read may not upload defaults or unlock the account.
  const failing = await pageWithMock();
  await failing.evaluate(() => { window.__failCloud = true; });
  await failing.locator('#auth-email').fill('test@example.com'); await failing.locator('#auth-password').fill('test-password');
  await failing.locator('#auth-submit').click();
  await failing.waitForFunction(() => !document.getElementById('auth-submit').disabled);
  assert.equal(await failing.evaluate(() => window.__cloudWrites.length), 0);
  assert.equal(await failing.evaluate(() => firebaseReady), false);
  // A separate browser storage profile verifies malformed local state and missing Firebase.
  const fresh = await browser.newContext({viewport:{width:390,height:844}});
  await fresh.route('https://www.gstatic.com/**', route=>route.fulfill({contentType:'application/javascript',body:''}));
  const malformed = await fresh.newPage(); malformed.on('pageerror', e=>errors.push(e.message));
  await malformed.addInitScript(() => { localStorage.setItem('bt_save_v2:guest',JSON.stringify({playerMoney:'Infinity',stats:null,upgrades:{oven:{level:-5}},settings:[]})); });
  await malformed.goto(url); await malformed.locator('#auth-guest').click(); await malformed.waitForFunction(()=>isGameActive());
  assert.equal(await malformed.evaluate(()=>upgrades.oven.level),1);
  assert.ok(await malformed.evaluate(()=>Number.isFinite(playerMoney)));
  assert.equal(await malformed.evaluate(()=>firebaseReady),false);
  assert.deepEqual([...new Set(errors)],[]);
  console.log('PASS: guest, co-op mission rotation/progress, upgrades, one-time unlock, weather, combo decay, mission claims, reload, finance, offline cap/duplicate, registration, account isolation, zero-balance cloud, unsupported payments, malformed saves, no-Firebase, mobile layout.');
  await browser.close(); server.close();
})().catch(error => { console.error(error); server.close(); process.exit(1); });
