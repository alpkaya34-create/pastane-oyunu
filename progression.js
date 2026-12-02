(() => {
  let claimed = [];
  let claimedCoopRewards = [];
  let coopAchievements = [];
  let coopAromaTokens = 0;
  let lastSeen = Date.now();
  let suspended = false;
  const goals = [
    {id: 'welcome', title: 'İlk müşteriler', detail: '10 müşteriye servis yap.', target: 10, reward: 250, value: () => stats.customersServed},
    {id: 'delivery', title: 'Mahallenin kuryesi', detail: '10 teslimat tamamla.', target: 10, reward: 500, value: () => stats.deliveriesDone},
    {id: 'baker', title: 'Fırından taze', detail: '100 ürün pişir.', target: 100, reward: 750, value: () => stats.breadsBaked},
    {id: 'oven', title: 'Usta fırıncı', detail: 'Fırınını 5. seviyeye yükselt.', target: 5, reward: 1500, value: () => upgrades.oven.level},
    {id: 'station', title: 'Yeni bir tarif', detail: 'Kruvasan istasyonunu aç.', target: 1, reward: 2000, value: () => Number(upgrades.croissant.unlocked)},
    {id: 'income', title: 'Büyüyen işletme', detail: 'Toplam $10K kazan.', target: 10000, reward: 3000, value: () => stats.totalMoneyEarned},
    {id: 'tier', title: 'Yeni bir sayfa', detail: '2. aşamaya ulaş.', target: 2, reward: 15000, value: () => currentTier}
  ];
  const row = document.createElement('div');
  row.className = 'progress-hud';
  row.innerHTML = '<span id="production-rate" title="Hava durumu ve geçici bonuslar hariç pasif üretim">Üretim: —</span><button id="missions-button" onclick="BakeryProgress.open(event)">Görevler · 0/7</button><button id="coop-button" aria-label="Arkadaşlar ve ekip görevleri" onclick="openCoopModal(event)"><span class="coop-nav-icon">👥</span><span class="coop-nav-label">Ekip</span></button><button aria-label="Nasıl oynanır" onclick="BakeryProgress.help(event)">?</button>';
  document.getElementById('combo-container').before(row);
  const modal = document.createElement('div');
  modal.id = 'missions-modal'; modal.className = 'game-modal';
  modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'missions-title');
  modal.innerHTML = '<div class="game-modal-card progress-card custom-scroll"><div class="progress-heading"><h3 id="missions-title">Şefin Yolculuğu</h3><button aria-label="Kapat" onclick="BakeryProgress.close()">✕</button></div><p class="progress-intro">Pastaneni büyüt, hedefleri tamamla ve ödüllerini topla. Her ödül bir kez alınabilir.</p><div id="mission-list"></div></div>';
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  document.getElementById('mobile-wrapper').append(modal);
  const notice = document.createElement('div');
  notice.id = 'offline-modal'; notice.className = 'game-modal';
  notice.setAttribute('role', 'dialog'); notice.setAttribute('aria-modal', 'true'); notice.setAttribute('aria-label', 'Çevrimdışı kazanç');
  notice.innerHTML = '<div class="game-modal-card progress-card"><h3>Tekrar hoş geldin, şef!</h3><p id="offline-detail" class="progress-intro"></p><div id="offline-amount"></div><p class="progress-intro">Kazanç bakiyene eklendi. Kapalıyken temel üretimin %50’si birikir; normal kasa 4 saat, çelik kasa 24 saat saklar.</p><button class="progress-primary" onclick="document.getElementById(\'offline-modal\').style.display=\'none\'">PASTANEME DÖN</button></div>';
  document.getElementById('mobile-wrapper').append(notice);

  function missions() { return goals.map(g => ({...g, progress: Math.min(g.target, Math.max(0, g.value())), claimed: claimed.includes(g.id)})); }
  function creditBonus(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    playerMoney += amount; stats.totalMoneyEarned += amount; trackFinance('bonusIncome', amount); updateUI();
  }
  function claimCoopReward(room) {
    if (!room || room.status !== 'complete' || typeof room.id !== 'string' || claimedCoopRewards.includes(room.id)) return false;
    const challenge = room.challenge || {};
    const reward = Math.max(0, Math.floor(Number(challenge.reward) || 0));
    const aromaTokens = Math.max(0, Math.min(50, Math.floor(Number(challenge.aromaTokens) || 0)));
    if (!reward && !aromaTokens) return false;
    claimedCoopRewards.push(room.id);
    coopAromaTokens += aromaTokens;
    if (challenge.achievement && !coopAchievements.includes(challenge.achievement)) coopAchievements.push(challenge.achievement);
    if (reward) creditBonus(reward);
    saveGameToCloud();
    playSound('cheer');
    setTopBanner(`${challenge.achievement || 'Ekip görevi'} tamamlandı! +${formatMoney(reward, 0)} ve ${aromaTokens} aroma kuponu`, '#047857');
    return true;
  }
  function consumeCoopAromaToken() {
    if (coopAromaTokens <= 0) return false;
    coopAromaTokens--;
    saveGameToCloud();
    return true;
  }
  function getCoopAwards() { return {achievements: [...coopAchievements], aromaTokens: coopAromaTokens}; }
  function claimMission(id) {
    if (!isGameActive()) return false;
    const goal = goals.find(g => g.id === id);
    if (!goal || claimed.includes(id) || goal.value() < goal.target) return false;
    claimed.push(id); creditBonus(goal.reward); saveGameToCloud(); render(); refresh();
    playSound('cheer'); setTopBanner(`${goal.title}: +${formatMoney(goal.reward)} görev ödülü!`, '#047857');
    return true;
  }
  function render() {
    document.getElementById('mission-list').innerHTML = missions().map(g => {
      const ready = g.progress >= g.target;
      return `<article class="mission-item"><div class="mission-title"><strong>${g.title}</strong><span>+${formatMoney(g.reward, 0)}</span></div><p>${g.detail}</p><progress value="${g.progress}" max="${g.target}" aria-label="${g.title}"></progress><div class="mission-footer"><small>${Math.floor(g.progress).toLocaleString('tr-TR')} / ${g.target.toLocaleString('tr-TR')}</small><button data-mission="${g.id}" ${g.claimed || !ready ? 'disabled' : ''}>${g.claimed ? '✓ ALINDI' : ready ? 'ÖDÜLÜ AL' : 'DEVAM EDİYOR'}</button></div></article>`;
    }).join('');
  }
  modal.addEventListener('click', event => { const button = event.target.closest('[data-mission]'); if (button) claimMission(button.dataset.mission); });
  function open(event) { event?.stopPropagation(); render(); modal.style.display = 'flex'; }
  function close() { modal.style.display = 'none'; }
  function help(event) {
    event?.stopPropagation();
    const panel = document.getElementById('help-modal');
    panel.style.display = 'flex';
  }
  function refresh() {
    if (typeof isGameActive !== 'function' || !isGameActive()) return;
    const all = missions(); const ready = all.filter(g => !g.claimed && g.progress >= g.target).length;
    const button = document.getElementById('missions-button');
    button.textContent = ready ? `Görevler · ${ready} ödül hazır` : `Görevler · ${claimed.length}/${goals.length}`;
    button.classList.toggle('reward-ready', ready > 0);
    document.getElementById('production-rate').textContent = `Üretim: ${formatMoney(getPassiveIncomePerSecond())}/sn`;
    if (modal.style.display === 'flex') render();
  }
  function settleOffline(timestamp = lastSeen) {
    const now = Date.now();
    const previous = Number(timestamp);
    lastSeen = now; suspended = false;
    if (!Number.isFinite(previous) || previous <= 0 || previous > now) return 0;
    const seconds = Math.min((now - previous) / 1000, (userPurchases.offline_vault_24h ? 24 : 4) * 3600);
    if (seconds < 60) return 0;
    const amount = Math.floor(getPassiveIncomePerSecond() * seconds * 0.5 * 100) / 100;
    if (!amount) return 0;
    creditBonus(amount);
    document.getElementById('offline-detail').textContent = `${Math.floor(seconds / 60).toLocaleString('tr-TR')} dakikalık üretim kasanda seni bekliyordu.`;
    document.getElementById('offline-amount').textContent = `+${formatMoney(amount)}`;
    notice.style.display = 'flex';
    return amount;
  }
  window.getProgressExtensions = () => {
    if (isGameActive() && !suspended) lastSeen = Date.now();
    return {claimedMissions: [...claimed], claimedCoopRewards: [...claimedCoopRewards],
      coopAchievements: [...coopAchievements], coopAromaTokens, lastSeen};
  };
  window.applyProgressExtensions = extra => {
    claimed = Array.isArray(extra?.claimedMissions) ? [...new Set(extra.claimedMissions.filter(id => goals.some(g => g.id === id)))] : [];
    claimedCoopRewards = Array.isArray(extra?.claimedCoopRewards) ? [...new Set(extra.claimedCoopRewards.filter(id => typeof id === 'string'))] : [];
    coopAchievements = Array.isArray(extra?.coopAchievements) ? [...new Set(extra.coopAchievements.filter(name => typeof name === 'string'))] : [];
    coopAromaTokens = Math.floor(finiteNumber(extra?.coopAromaTokens, 0, 0, 1000));
    lastSeen = Number(extra?.lastSeen) || 0; suspended = false;
    close(); notice.style.display = 'none';
  };
  window.onGameSessionReady = snapshot => { settleOffline(lastSeen || snapshot.savedAt); refresh(); };
  window.BakeryProgress = {missions, claimMission, claimCoopReward, consumeCoopAromaToken, getCoopAwards, open, close, help, settleOffline,
    suspend() { if (!suspended) { lastSeen = Date.now(); suspended = true; } },
    resume() { if (suspended) { settleOffline(); saveGameToCloud(); } refresh(); }
  };
  const helpPanel = document.createElement('div'); helpPanel.id = 'help-modal'; helpPanel.className = 'game-modal';
  helpPanel.innerHTML = '<div class="game-modal-card progress-card"><div class="progress-heading"><h3>Nasıl oynanır?</h3><button aria-label="Kapat" onclick="document.getElementById(\'help-modal\').style.display=\'none\'">✕</button></div><ol class="help-steps"><li><strong>Aroma butonuna dokun.</strong> Müşteri çek, hızlı dokunuşlarla kombo çarpanını yükselt.</li><li><strong>Şimşek menüsünü aç.</strong> Fırın ve kuryeyi geliştir, yeni tarif istasyonları kur.</li><li><strong>Görev ödüllerini al.</strong> Kazancını biriktir, sıradaki pastane aşamasına geç.</li><li><strong>Sürprizleri yakala.</strong> Balonlara ve gurmeye dokunarak bonus kazan.</li></ol><p class="progress-intro">Pastaneye dokunarak içeri girebilirsin. Para göstergesi finans raporunu, ürün adı aşamaları açar. İlerleme otomatik kaydedilir.</p><p class="progress-intro">Klavye: Boşluk → Aroma · U → Geliştirme · G → Görevler · Esc → Kapat</p></div>';
  helpPanel.addEventListener('click', e => { if (e.target === helpPanel) helpPanel.style.display = 'none'; });
  document.getElementById('mobile-wrapper').append(helpPanel);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      document.querySelectorAll('.game-modal, #upgrade-drawer').forEach(el => el.style.display = 'none'); return;
    }
    if (!isGameActive() || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target.closest('input, textarea, select, button, [contenteditable]')) return;
    if ([...document.querySelectorAll('.game-modal')].some(el => getComputedStyle(el).display !== 'none')) return;
    if (event.code === 'Space') { event.preventDefault(); triggerAromaBoost(); }
    if (event.key.toLowerCase() === 'u') toggleUpgradeDrawer();
    if (event.key.toLowerCase() === 'g') open();
  });
  setInterval(refresh, 1000);
})();
