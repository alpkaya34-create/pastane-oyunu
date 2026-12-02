// Account-scoped, atomic saves. The original bt_* data is kept for recovery.
function disposeOwnedObject(root) {
  const geometries = new Set(); const materials = new Set(); const textures = new Set();
  root.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    for (const material of object.material ? (Array.isArray(object.material) ? object.material : [object.material]) : []) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  textures.forEach(texture => texture.dispose());
  materials.forEach(material => material.dispose());
  geometries.forEach(geometry => geometry.dispose());
}

function normalizeGameSnapshot(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
  const tier = Math.floor(finiteNumber(raw.currentTier, 1, 1, 10));
  const normalized = {
    version: 2, playerMoney: finiteNumber(raw.playerMoney, STARTING_MONEY), currentTier: tier,
    bakeryName: typeof raw.bakeryName === 'string' ? raw.bakeryName.trim().slice(0, 22) || 'PATISSERIE' : 'PATISSERIE',
    isVip: raw.isVip === true, deliveryBoostPurchased: raw.deliveryBoostPurchased === true,
    bakeryColor: Math.floor(finiteNumber(raw.bakeryColor, 0xfef08a, 0, 0xffffff)),
    chefCostume: Math.floor(finiteNumber(raw.chefCostume, 0xffffff, 0, 0xffffff)),
    themeFlag: ['TR', 'CTS', 'STAR', 'NONE'].includes(raw.themeFlag) ? raw.themeFlag : 'TR',
    settings: {}, stats: {}, financeStats: {}, upgrades: {}, purchases: {},
    savedAt: finiteNumber(raw.savedAt || raw.updatedAt, 0, 0, Date.now()),
    extra: raw.extra && typeof raw.extra === 'object' ? raw.extra : {}
  };
  for (const [key, fallback] of Object.entries({sfx: true, bgm: false, vibration: true})) {
    normalized.settings[key] = typeof raw.settings?.[key] === 'boolean' ? raw.settings[key] : fallback;
  }
  for (const key of ['totalMoneyEarned', 'customersServed', 'breadsBaked', 'deliveriesDone', 'aromaUses']) {
    normalized.stats[key] = finiteNumber(raw.stats?.[key], 0);
  }
  for (const key of ['salesIncome', 'deliveryIncome', 'bonusIncome', 'upgradeExpense', 'tierExpense']) {
    normalized.financeStats[key] = finiteNumber(raw.financeStats?.[key], 0);
  }
  // Old versions did not save the ledger locally; preserve the known total without inventing deliveries.
  if (!raw.financeStats) normalized.financeStats.salesIncome = normalized.stats.totalMoneyEarned;
  for (const [key, base] of Object.entries(defaultUpgrades)) {
    if ('level' in base) {
      const level = Math.floor(finiteNumber(raw.upgrades?.[key]?.level, 1, 1, 100));
      const growth = {oven: 1.8, bike: 2, aroma: 1.7}[key];
      normalized.upgrades[key] = {...base, level, cost: Math.floor(base.cost * growth ** (level - 1))};
      if (key === 'aroma') normalized.upgrades[key].power = 0.8 + (level - 1) * 0.5;
    } else {
      normalized.upgrades[key] = {...base, unlocked: key.startsWith('tier') ? Number(key.slice(4)) <= tier : raw.upgrades?.[key]?.unlocked === true};
    }
  }
  for (const key of ['no_ads_permanent', 'auto_courier_license', 'offline_vault_24h', 'endless_aroma_boost']) {
    normalized.purchases[key] = raw.purchases?.[key] === true;
  }
  return normalized;
}

function getCloudSnapshot() {
  return {
    version: 2, playerMoney, currentTier, bakeryName, isVip, deliveryBoostPurchased,
    bakeryColor, chefCostume, themeFlag, settings: {...settings}, stats: {...stats},
    financeStats: {...window.financeStats}, upgrades: JSON.parse(JSON.stringify(upgrades)),
    purchases: {...userPurchases}, savedAt: currentSaveTime || Date.now(),
    extra: window.getProgressExtensions ? window.getProgressExtensions() : {}
  };
}

function readLocalSnapshot(scope) {
  const key = `bt_save_v2:${scope}`;
  const value = readStoredValue(key);
  if (value) {
    try { return normalizeGameSnapshot(JSON.parse(value)); } catch (error) { /* recover below */ }
  }
  if (scope !== 'guest' || readStoredValue('bt_money') === null) return null;
  return normalizeGameSnapshot({
    playerMoney: readStoredValue('bt_money'), currentTier: readStoredValue('bt_tier'),
    bakeryName: readStoredValue('bt_bakery_name'), isVip: readStoredValue('bt_is_vip') === 'true',
    deliveryBoostPurchased: readStoredValue('bt_delivery_boost') === 'true',
    bakeryColor: parseInt(readStoredValue('bt_bakery_color'), 16),
    chefCostume: parseInt(readStoredValue('bt_chef_costume'), 16), themeFlag: readStoredValue('bt_theme_flag'),
    settings: readStoredJson('bt_settings', {}), stats: readStoredJson('bt_stats', {}),
    upgrades: readStoredJson('bt_upgrades', {}), purchases: readStoredJson('bakery_iap_purchases', {})
  });
}

function applyGameSnapshot(snapshot) {
  const data = normalizeGameSnapshot(snapshot);
  playerMoney = data.playerMoney; currentTier = data.currentTier; bakeryName = data.bakeryName;
  isVip = data.isVip; deliveryBoostPurchased = data.deliveryBoostPurchased;
  bakeryColor = data.bakeryColor; chefCostume = data.chefCostume; themeFlag = data.themeFlag;
  settings = data.settings; stats = data.stats; upgrades = data.upgrades;
  window.financeStats = data.financeStats;
  Object.assign(userPurchases, data.purchases);
  currentSaveTime = data.savedAt;
  if (window.applyProgressExtensions) window.applyProgressExtensions(data.extra);
  clearInterval(apprenticeIncomeInterval); apprenticeIncomeInterval = null;
  apprenticeGroup.visible = false;
  clearInterval(window.autoCourierInterval); window.autoCourierInterval = null;
  // Kill callbacks from the previous account before replacing its state.
  window.deliveryTimeline?.kill(); window.gourmetTimeline?.kill();
  clearTimeout(window.rushHourTimer); isRushHour = false; rushMultiplier = 1;
  gsap.killTweensOf(deliveryVehicle.position); gsap.killTweensOf(deliveryVehicle.rotation);
  bikeState = {isDelivering: false,
    speed: (0.12 + (upgrades.bike.level - 1) * 0.03) * (deliveryBoostPurchased ? 1.25 : 1),
    deliveryReward: 10 + (upgrades.bike.level - 1) * 15};
  deliveryVehicle.position.set(5.5, 0, 6.2);
  for (const ped of pedestrians) { gsap.killTweensOf(ped.group.position); scene.remove(ped.group); disposeOwnedObject(ped.group); }
  pedestrians.length = 0;
  for (const car of cars) { scene.remove(car.group); disposeOwnedObject(car.group); }
  cars.length = 0;
  if (gourmetCustomer) { gsap.killTweensOf(gourmetCustomer.group.position); scene.remove(gourmetCustomer.group); disposeOwnedObject(gourmetCustomer.group); gourmetCustomer = null; }
  flyingGift.visible = false; isGiftActive = false;
  comboCount = 0; comboMultiplier = 1; clearInterval(comboDecayTimer);
  document.getElementById('combo-container').style.opacity = '0';
  renderSignText(bakeryName); applyTierVisuals(currentTier);
  zoomToStreet();
  wallMat.color.setHex(bakeryColor); chefBodyMat.color.setHex(chefCostume);
  croissantStation.visible = upgrades.croissant.unlocked;
  chocoStation.visible = upgrades.chocolate.unlocked;
  dubaiStation.visible = upgrades.dubaicake.unlocked;
  updateKitchenSize();
  if (upgrades.apprentice.unlocked) activateApprentice();
  for (const key of ['sfx', 'bgm', 'vibration']) document.getElementById(`toggle-${key}`).classList.toggle('active', settings[key]);
  applyPurchasedPerks(); toggleBgm(settings.bgm); updateUI(); updateShopUI();
  return data;
}

function setFirebaseStatus(text, color = '#94a3b8') {
  const status = document.getElementById('cts-account-status');
  if (status) { status.innerText = `Durum: ${text}`; status.style.color = color; }
}

function saveGameToCloud() {
  if (!gameSessionReady || document.hidden) return;
  currentSaveTime = Date.now();
  writeStoredValue(`bt_save_v2:${activeSaveScope}`, JSON.stringify(getCloudSnapshot()));
  queueFirebaseSave();
}

function queueFirebaseSave() {
  if (!firebaseReady || !firebaseDb || !firebaseUser || !gameSessionReady) return;
  clearTimeout(firebaseSaveTimer);
  const generation = sessionGeneration;
  const uid = firebaseUser.uid;
  firebaseSaveTimer = setTimeout(async () => {
    if (generation !== sessionGeneration || uid !== firebaseUser?.uid || !firebaseReady) return;
    try {
      await firebaseDb.ref(`users/${uid}/games/pastry_tycoon`).update({...getCloudSnapshot(), updatedAt: firebase.database.ServerValue.TIMESTAMP});
      if (generation === sessionGeneration) setFirebaseStatus('Buluta kaydedildi ✓', '#10b981');
    } catch (error) { if (generation === sessionGeneration) setFirebaseStatus('Yerel kayıt güvende; bulut bağlantısı bekleniyor', '#fbbf24'); }
  }, 250);
}

function finishGameSession(snapshot) {
  const data = applyGameSnapshot(snapshot);
  gameSessionReady = true;
  document.getElementById('auth-flow').classList.add('hidden');
  document.getElementById('auth-flow').style.display = '';
  if (window.onGameSessionReady) window.onGameSessionReady(data);
  saveGameToCloud();
  spawnInitialPedestrians();
}

function startGuestGame() {
  if (firebaseSyncPromise) { setAuthMessage('Hesabın yükleniyor; lütfen bekle.'); return; }
  window.CoOp?.reset();
  sessionGeneration++; clearTimeout(firebaseSaveTimer);
  firebaseReady = false; firebaseUser = null; activeSaveScope = 'guest'; gameSessionReady = false;
  finishGameSession(readLocalSnapshot('guest') || {});
  setFirebaseStatus('Misafir · bu cihazda kayıtlı', '#fbbf24');
}

async function initFirebaseSync() {
  const user = auth?.currentUser;
  if (!user || !db) { setFirebaseStatus('Hesaba giriş yapabilir veya misafir oynayabilirsin.'); return false; }
  if (firebaseSyncPromise && syncingUid === user.uid) return firebaseSyncPromise;
  if (firebaseReady && firebaseUser?.uid === user.uid && activeSaveScope === user.uid) { queueFirebaseSave(); return true; }
  if (gameSessionReady) saveGameToCloud();
  const generation = ++sessionGeneration;
  clearTimeout(firebaseSaveTimer); firebaseReady = false; gameSessionReady = false;
  syncingUid = user.uid; firebaseUser = user; firebaseDb = db;
  const local = readLocalSnapshot(user.uid);
  setFirebaseStatus('Bulut kaydı yükleniyor…');
  firebaseSyncPromise = (async () => {
    try {
      const remote = await Promise.race([
        db.ref(`users/${user.uid}/games/pastry_tycoon`).once('value'),
        new Promise((_, reject) => setTimeout(() => reject(new Error('sync-timeout')), 10000))
      ]);
      if (generation !== sessionGeneration) return false;
      const cloud = remote.exists() ? normalizeGameSnapshot(remote.val()) : null;
      const chosen = local && (!cloud || local.savedAt > cloud.savedAt) ? local : cloud || local || {};
      activeSaveScope = user.uid;
      finishGameSession(chosen);
      firebaseReady = true;
      setFirebaseStatus('Hesap bağlandı ✓', '#10b981'); queueFirebaseSave();
      return true;
    } catch (error) {
      if (generation !== sessionGeneration) return false;
      // Do not upload a blank game after a failed read. Explicit sync can retry later.
      if (local) { activeSaveScope = user.uid; finishGameSession(local); }
      setFirebaseStatus('Bulut okunamadı; kayıt yüklenmeden üzerine yazılmaz.', '#fbbf24');
      setAuthMessage('Bulut kaydına ulaşılamadı. Tekrar dene veya misafir oyna.');
      return false;
    } finally {
      if (generation === sessionGeneration) { firebaseSyncPromise = null; syncingUid = null; }
    }
  })();
  return firebaseSyncPromise;
}

function authErrorMessage(error) {
  return ({'auth/invalid-credential': 'E-posta veya şifre hatalı.', 'auth/wrong-password': 'E-posta veya şifre hatalı.',
    'auth/user-not-found': 'E-posta veya şifre hatalı.', 'auth/email-already-in-use': 'Bu e-posta zaten kayıtlı.',
    'auth/weak-password': 'Şifre en az 6 karakter olmalı.', 'auth/invalid-email': 'Geçerli bir e-posta adresi gir.',
    'auth/too-many-requests': 'Çok fazla deneme yapıldı. Biraz sonra tekrar dene.',
    'auth/network-request-failed': 'İnternet bağlantını kontrol et.'})[error?.code] || 'İşlem tamamlanamadı. Biraz sonra tekrar dene.';
}
function setAuthMessage(message, success = false) {
  const el = document.getElementById('auth-message'); el.textContent = message; el.style.color = success ? '#34d399' : '#fb7185';
}
function toggleAuthMode() {
  authRegisterMode = !authRegisterMode;
  document.getElementById('auth-flow').classList.toggle('auth-mode-register', authRegisterMode);
  document.getElementById('auth-submit').textContent = authRegisterMode ? 'HESAP OLUŞTUR' : 'GİRİŞ YAP';
  document.getElementById('auth-mode-toggle').textContent = authRegisterMode ? 'ZATEN HESABIM VAR' : 'YENİ HESAP OLUŞTUR';
  document.getElementById('auth-password').autocomplete = authRegisterMode ? 'new-password' : 'current-password';
  document.getElementById('forgot-password').style.display = authRegisterMode ? 'none' : 'block'; setAuthMessage('');
}
async function handleAuthSubmit(event) {
  event?.preventDefault();
  if (!auth) { setAuthMessage('Hesap bağlantısı kullanılamıyor. Misafir olarak oynayabilirsin.'); return false; }
  const button = document.getElementById('auth-submit');
  if (button.disabled) return false;
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  if (!email || password.length < 6) { setAuthMessage('E-posta ve en az 6 karakterli şifre gir.'); return false; }
  button.disabled = true; setAuthMessage('Bağlanıyor…', true);
  try {
    if (authRegisterMode) await auth.createUserWithEmailAndPassword(email, password);
    else await auth.signInWithEmailAndPassword(email, password);
    await initFirebaseSync();
  } catch (error) { setAuthMessage(authErrorMessage(error)); }
  finally { button.disabled = false; }
  return false;
}
async function resetAuthPassword() {
  const email = document.getElementById('auth-email').value.trim();
  if (!email || !auth) { setAuthMessage('Geçerli bir e-posta ve internet bağlantısı gerekli.'); return; }
  try { await auth.sendPasswordResetEmail(email); setAuthMessage('Şifre yenileme bağlantısı gönderildi.', true); }
  catch (error) { setAuthMessage(authErrorMessage(error)); }
}
function startAuthFlow() {
  setTimeout(() => { document.getElementById('cts-splash').style.display = 'none'; document.getElementById('cts-login-card').style.display = 'flex'; }, 650);
  if (auth) auth.onAuthStateChanged(user => { if (user && !(gameSessionReady && activeSaveScope === 'guest')) initFirebaseSync(); });
  else setAuthMessage('Çevrimdışı oynayabilir, ilerlemeni bu cihazda saklayabilirsin.', true);
  setInterval(saveGameToCloud, 5000);
  window.addEventListener('pagehide', saveSessionOnExit);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { saveSessionOnExit(); toggleBgm(false); if (ambientGain && window.thunderAudioCtx) ambientGain.gain.setValueAtTime(0, window.thunderAudioCtx.currentTime); }
    else if (gameSessionReady) { window.BakeryProgress?.resume(); toggleBgm(settings.bgm); }
  });
}
function saveSessionOnExit() {
  if (!gameSessionReady) return;
  // Freeze the timestamp while hidden; a background interval must not erase offline time.
  if (window.BakeryProgress) window.BakeryProgress.suspend();
  currentSaveTime = Date.now();
  writeStoredValue(`bt_save_v2:${activeSaveScope}`, JSON.stringify(getCloudSnapshot()));
}
function relinkCtsAccount() {
  if (auth?.currentUser) initFirebaseSync();
  else { closeSettingsModal(); document.getElementById('auth-flow').classList.remove('hidden'); document.getElementById('cts-splash').style.display = 'none'; document.getElementById('cts-login-card').style.display = 'flex'; }
}
async function disconnectCtsAccount() {
  saveSessionOnExit(); window.CoOp?.reset(); ++sessionGeneration; clearTimeout(firebaseSaveTimer);
  firebaseReady = false; firebaseUser = null; firebaseSyncPromise = null; syncingUid = null; gameSessionReady = false;
  toggleBgm(false);
  try { await auth?.signOut(); } catch (error) { setFirebaseStatus('Oturum kapatılamadı; tekrar dene.', '#fbbf24'); }
  closeSettingsModal();
  document.getElementById('auth-flow').classList.remove('hidden'); document.getElementById('auth-flow').style.display = '';
  document.getElementById('cts-splash').style.display = 'none'; document.getElementById('cts-login-card').style.display = 'flex';
}
