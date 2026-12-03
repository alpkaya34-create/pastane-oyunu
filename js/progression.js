(() => {
  let claimed = [];
  let claimedCoopRewards = [];
  let coopAchievements = [];
  let coopAromaTokens = 0;
  let lastSeen = Date.now();
  let suspended = false;
  let activeTab = 'all';

  function fmtGoalMoney(n) {
    if (typeof formatMoney === 'function') return formatMoney(n, 0);
    if (n >= 1e33) return '$' + (n / 1e33).toFixed(1) + 'Dc';
    if (n >= 1e30) return '$' + (n / 1e30).toFixed(1) + 'No';
    if (n >= 1e27) return '$' + (n / 1e27).toFixed(1) + 'Oc';
    if (n >= 1e24) return '$' + (n / 1e24).toFixed(1) + 'Sp';
    if (n >= 1e21) return '$' + (n / 1e21).toFixed(1) + 'Sx';
    if (n >= 1e18) return '$' + (n / 1e18).toFixed(1) + 'Qi';
    if (n >= 1e15) return '$' + (n / 1e15).toFixed(1) + 'Qa';
    if (n >= 1e12) return '$' + (n / 1e12).toFixed(1) + 'T';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(1) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.floor(n).toLocaleString('tr-TR');
  }

  function fmtNum(n) {
    if (n >= 1e15) return (n / 1e15).toFixed(2) + ' Qa';
    if (n >= 1e12) return (n / 1e12).toFixed(2) + ' T';
    if (n >= 1e9) return (n / 1e9).toFixed(2) + ' Mr';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + ' Mn';
    return Math.floor(n).toLocaleString('tr-TR');
  }

  // 1208 AŞAMALI ZORLAŞAN GÖREV ÜRETİCİSİ (Müşteri, Teslimat, Sipariş, İmparatorluk)
  const goals = [];
  function addSeries(prefix, group, cat, count, baseTarget, growth, baseReward, rewardGrowth, titleFn, detailFn, valueFn) {
    for (let i = 1; i <= count; i++) {
      // İlerledikçe katlanarak zorlaşan hedef eğrisi
      const accel = 1 + Math.floor((i - 1) / 25) * 0.015;
      const target = Math.floor(baseTarget * Math.pow(growth * accel, i - 1));
      const reward = Math.floor(baseReward * Math.pow(rewardGrowth, i - 1));
      goals.push({
        id: `${prefix}_${i}`,
        group,
        cat,
        step: i,
        title: titleFn(i, target),
        detail: detailFn(i, target),
        target,
        reward,
        value: valueFn
      });
    }
  }

  // 1. MÜŞTERİ GÖREVLERİ (250 Aşama -> İnsan Heykeli Kupası)
  addSeries('cust', 'customer', 'Müşteri', 250, 20, 1.11, 200, 1.09,
    (i) => `Müşteri Akını · Aşama ${i}`,
    (i, t) => `${fmtNum(t)} müşteriye servis yap.`,
    () => stats.customersServed
  );

  // 2. TESLİMAT GÖREVLERİ (250 Aşama -> Kanatlı Kurye Kupası)
  addSeries('deliv', 'delivery', 'Teslimat', 250, 10, 1.105, 300, 1.09,
    (i) => `Ekspres Teslimat · Aşama ${i}`,
    (i, t) => `${fmtNum(t)} kurye teslimatı tamamla.`,
    () => stats.deliveriesDone
  );

  // 3. SİPARİŞ / ÜRETİM GÖREVLERİ (250 Aşama -> 3 Katlı Kupa Pasta)
  addSeries('bake', 'order', 'Sipariş', 250, 80, 1.115, 250, 1.09,
    (i) => `Fırın Siparişi · Aşama ${i}`,
    (i, t) => `${fmtNum(t)} adet taze sipariş pişir.`,
    () => stats.breadsBaked
  );

  // 4. İMPARATORLUK GÖREVLERİ (Kazanç + Aroma + Gelişim + Şube -> Kraliyet Tacı Kupası)
  addSeries('earn', 'empire', 'Kazanç', 200, 2500, 1.16, 400, 1.13,
    (i) => `Altın Kasa · Aşama ${i}`,
    (i, t) => `Toplam ${fmtGoalMoney(t)} gelir elde et.`,
    () => stats.totalMoneyEarned
  );
  addSeries('aroma', 'empire', 'Aroma', 150, 20, 1.095, 220, 1.09,
    (i) => `Taze Koku · Aşama ${i}`,
    (i, t) => `${fmtNum(t)} kez koku yay.`,
    () => stats.aromaUses
  );
  for (let i = 2; i <= 100; i++) {
    goals.push({
      id: `oven_${i}`, group: 'empire', cat: 'Gelişim', step: i,
      title: `Taş Fırın · Seviye ${i}`, detail: `Taş Fırını ${i}. seviyeye yükselt.`,
      target: i, reward: Math.floor(600 * Math.pow(1.18, i - 2)), value: () => upgrades.oven.level
    });
  }
  for (let i = 2; i <= 10; i++) {
    goals.push({
      id: `tier_${i}`, group: 'empire', cat: 'Şube', step: i,
      title: `Pastane Aşaması ${i}`, detail: `${i}. aşama pastaneye geçiş yap.`,
      target: i, reward: Math.floor(15000 * Math.pow(3.8, i - 2)), value: () => currentTier
    });
  }

  function getCategoryCounts() {
    const claimedSet = new Set(claimed);
    const counts = { customer: 0, delivery: 0, order: 0, empire: 0 };
    for (const g of goals) {
      if (claimedSet.has(g.id)) counts[g.group] = (counts[g.group] || 0) + 1;
    }
    return counts;
  }

  function getTierBadge(count, thresholds) {
    if (count >= thresholds[3]) return '💎 Elmas';
    if (count >= thresholds[2]) return '🥇 Altın';
    if (count >= thresholds[1]) return '🥈 Gümüş';
    if (count >= thresholds[0]) return '🥉 Bronz';
    return '🔒 Kilitli';
  }

  const row = document.createElement('div');
  row.className = 'progress-hud';
  row.innerHTML = '<span id="production-rate" title="Hava durumu ve geçici bonuslar hariç pasif üretim">Üretim: —</span><button id="missions-button" onclick="BakeryProgress.open(event)">Görevler · 0/' + goals.length + '</button><button id="coop-button" aria-label="Arkadaşlar ve ekip görevleri" onclick="openCoopModal(event)"><span class="coop-nav-icon">👥</span><span class="coop-nav-label">Ekip</span></button><button aria-label="Nasıl oynanır" onclick="BakeryProgress.help(event)">?</button>';
  document.getElementById('combo-container').before(row);

  const modal = document.createElement('div');
  modal.id = 'missions-modal'; modal.className = 'game-modal';
  modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'missions-title');
  modal.innerHTML = `
    <div class="game-modal-card progress-card custom-scroll">
      <div class="progress-heading">
        <h3 id="missions-title">Şefin Yolculuğu (${goals.length} Görev)</h3>
        <button aria-label="Kapat" onclick="BakeryProgress.close()">✕</button>
      </div>
      <div id="trophy-banner" style="background:rgba(255,255,255,0.06); border:1px solid rgba(251,191,36,0.35); border-radius:12px; padding:10px; margin-bottom:10px; font-size:11px; text-align:left;"></div>
      <div id="mission-tabs" style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
        <button data-tab="all" class="mission-tab-btn" style="flex:1; min-width:58px; padding:6px 8px; border-radius:8px; border:1px solid rgba(255,255,255,0.2); background:#0ea5e9; color:#fff; font-weight:800; font-size:11px; cursor:pointer;">Tümü</button>
        <button data-tab="customer" class="mission-tab-btn" style="flex:1; min-width:68px; padding:6px 8px; border-radius:8px; border:1px solid rgba(255,255,255,0.2); background:rgba(255,255,255,0.08); color:#e2e8f0; font-weight:800; font-size:11px; cursor:pointer;">🗽 Müşteri</button>
        <button data-tab="delivery" class="mission-tab-btn" style="flex:1; min-width:68px; padding:6px 8px; border-radius:8px; border:1px solid rgba(255,255,255,0.2); background:rgba(255,255,255,0.08); color:#e2e8f0; font-weight:800; font-size:11px; cursor:pointer;">🛵 Teslimat</button>
        <button data-tab="order" class="mission-tab-btn" style="flex:1; min-width:68px; padding:6px 8px; border-radius:8px; border:1px solid rgba(255,255,255,0.2); background:rgba(255,255,255,0.08); color:#e2e8f0; font-weight:800; font-size:11px; cursor:pointer;">🎂 Sipariş</button>
        <button data-tab="empire" class="mission-tab-btn" style="flex:1; min-width:76px; padding:6px 8px; border-radius:8px; border:1px solid rgba(255,255,255,0.2); background:rgba(255,255,255,0.08); color:#e2e8f0; font-weight:800; font-size:11px; cursor:pointer;">👑 İmparatorluk</button>
      </div>
      <div id="mission-list"></div>
    </div>`;
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  document.getElementById('mobile-wrapper').append(modal);

  const notice = document.createElement('div');
  notice.id = 'offline-modal'; notice.className = 'game-modal';
  notice.setAttribute('role', 'dialog'); notice.setAttribute('aria-modal', 'true'); notice.setAttribute('aria-label', 'Çevrimdışı kazanç');
  notice.innerHTML = '<div class="game-modal-card progress-card"><h3>Tekrar hoş geldin, şef!</h3><p id="offline-detail" class="progress-intro"></p><div id="offline-amount"></div><p class="progress-intro">Kazanç bakiyene eklendi. Silo seviyen arttıkça çevrimdışı depolama süren uzar.</p><button class="progress-primary" onclick="document.getElementById(\'offline-modal\').style.display=\'none\'">PASTANEME DÖN</button></div>';
  document.getElementById('mobile-wrapper').append(notice);

  function missions(filterGroup = activeTab) {
    const claimedSet = new Set(claimed);
    const categories = filterGroup === 'all'
      ? ['Müşteri', 'Teslimat', 'Sipariş', 'Kazanç', 'Aroma', 'Gelişim', 'Şube']
      : [...new Set(goals.filter(g => g.group === filterGroup).map(g => g.cat))];
    const perCatLimit = filterGroup === 'all' ? 2 : 6;
    const visible = [];
    for (const cat of categories) {
      const catGoals = goals.filter(g => g.cat === cat);
      let shownActive = false;
      let countForCat = 0;
      for (const g of catGoals) {
        if (claimedSet.has(g.id)) continue;
        const val = Math.max(0, g.value());
        if (val >= g.target || !shownActive) {
          visible.push({ ...g, progress: Math.min(g.target, val), claimed: false });
          countForCat++;
          if (val < g.target) shownActive = true;
          if (countForCat >= perCatLimit) break;
        }
      }
    }
    return visible;
  }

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
    const counts = getCategoryCounts();
    const banner = document.getElementById('trophy-banner');
    if (banner) {
      banner.innerHTML = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
          <div style="background:rgba(15,23,42,0.55); padding:6px 8px; border-radius:8px;">
            <div style="font-weight:900; color:#fef08a;">🗽 Müşteri Heykeli</div>
            <div style="color:#cbd5e1;">${getTierBadge(counts.customer, [50,100,175,250])} · ${counts.customer}/250</div>
          </div>
          <div style="background:rgba(15,23,42,0.55); padding:6px 8px; border-radius:8px;">
            <div style="font-weight:900; color:#fef08a;">🛵 Teslimat Kupası</div>
            <div style="color:#cbd5e1;">${getTierBadge(counts.delivery, [50,100,175,250])} · ${counts.delivery}/250</div>
          </div>
          <div style="background:rgba(15,23,42,0.55); padding:6px 8px; border-radius:8px;">
            <div style="font-weight:900; color:#fef08a;">🎂 Sipariş Pastası</div>
            <div style="color:#cbd5e1;">${getTierBadge(counts.order, [50,100,175,250])} · ${counts.order}/250</div>
          </div>
          <div style="background:rgba(15,23,42,0.55); padding:6px 8px; border-radius:8px;">
            <div style="font-weight:900; color:#fef08a;">👑 İmparatorluk Tacı</div>
            <div style="color:#cbd5e1;">${getTierBadge(counts.empire, [100,200,325,450])} · ${counts.empire}/458</div>
          </div>
        </div>
        <div style="color:#94a3b8; font-size:10px; margin-top:6px;">Her kategori kendi 3D kupasını dükkan dışındaki reyonda Bronz → Gümüş → Altın → Elmas olarak yükseltir.</div>`;
    }
    modal.querySelectorAll('.mission-tab-btn').forEach(btn => {
      const isAct = btn.dataset.tab === activeTab;
      btn.style.background = isAct ? '#0ea5e9' : 'rgba(255,255,255,0.08)';
      btn.style.color = isAct ? '#ffffff' : '#e2e8f0';
    });
    const list = missions(activeTab);
    document.getElementById('mission-list').innerHTML = list.length ? list.map(g => {
      const ready = g.progress >= g.target;
      return `<article class="mission-item"><div class="mission-title"><strong>[${g.cat}] ${g.title}</strong><span>+${formatMoney(g.reward, 0)}</span></div><p>${g.detail}</p><progress value="${g.progress}" max="${g.target}" aria-label="${g.title}"></progress><div class="mission-footer"><small>${fmtNum(g.progress)} / ${fmtNum(g.target)}</small><button data-mission="${g.id}" ${!ready ? 'disabled' : ''}>${ready ? 'ÖDÜLÜ AL' : 'DEVAM EDİYOR'}</button></div></article>`;
    }).join('') : '<p class="progress-intro">Bu kategorideki tüm görevler tamamlandı! 💎</p>';
  }

  modal.addEventListener('click', event => {
    const tabBtn = event.target.closest('[data-tab]');
    if (tabBtn) { activeTab = tabBtn.dataset.tab; render(); return; }
    const button = event.target.closest('[data-mission]');
    if (button) claimMission(button.dataset.mission);
  });
  function open(event) { event?.stopPropagation(); render(); modal.style.display = 'flex'; }
  function close() { modal.style.display = 'none'; }
  function help(event) {
    event?.stopPropagation();
    const panel = document.getElementById('help-modal');
    panel.style.display = 'flex';
  }

  function refresh() {
    if (typeof isGameActive !== 'function' || !isGameActive()) return;
    const claimedSet = new Set(claimed);
    const ready = goals.filter(g => !claimedSet.has(g.id) && g.value() >= g.target).length;
    const button = document.getElementById('missions-button');
    button.textContent = ready ? `Görevler · ${ready} ödül hazır` : `Görevler · ${claimed.length}/${goals.length}`;
    button.classList.toggle('reward-ready', ready > 0);
    document.getElementById('production-rate').textContent = `Üretim: ${formatMoney(getPassiveIncomePerSecond())}/sn`;
    if (typeof window.updateTrophyCakeTier === 'function') window.updateTrophyCakeTier(getCategoryCounts());
    if (modal.style.display === 'flex') render();
  }

  function settleOffline(timestamp = lastSeen) {
    const now = Date.now();
    const previous = Number(timestamp);
    lastSeen = now; suspended = false;
    if (!Number.isFinite(previous) || previous <= 0 || previous > now) return 0;
    const maxHours = typeof window.getOfflineMaxHours === 'function' ? window.getOfflineMaxHours() : (userPurchases.offline_vault_24h ? 24 : 4);
    const seconds = Math.min((now - previous) / 1000, maxHours * 3600);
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
      coopAchievements: [...coopAchievements], coopAromaTokens, lastSeen,
      siloLevel: typeof siloLevel === 'number' ? siloLevel : 1,
      goldenYeast: typeof goldenYeast === 'number' ? goldenYeast : 0,
      prestigeCount: typeof prestigeCount === 'number' ? prestigeCount : 0,
      epicUpgrades: typeof epicUpgrades === 'object' ? {...epicUpgrades} : {}};
  };
  window.applyProgressExtensions = extra => {
    claimed = Array.isArray(extra?.claimedMissions) ? [...new Set(extra.claimedMissions.filter(id => goals.some(g => g.id === id)))] : [];
    claimedCoopRewards = Array.isArray(extra?.claimedCoopRewards) ? [...new Set(extra.claimedCoopRewards.filter(id => typeof id === 'string'))] : [];
    coopAchievements = Array.isArray(extra?.coopAchievements) ? [...new Set(extra.coopAchievements.filter(name => typeof name === 'string'))] : [];
    coopAromaTokens = Math.floor(finiteNumber(extra?.coopAromaTokens, 0, 0, 1000));
    if (typeof window.applyEggExtensions === 'function') window.applyEggExtensions(extra);
    if (typeof window.updateTrophyCakeTier === 'function') window.updateTrophyCakeTier(getCategoryCounts());
    lastSeen = Number(extra?.lastSeen) || 0; suspended = false;
    close(); notice.style.display = 'none';
  };
  window.onGameSessionReady = snapshot => { settleOffline(lastSeen || snapshot.savedAt); refresh(); };
  window.BakeryProgress = {missions, claimMission, claimCoopReward, consumeCoopAromaToken, getCoopAwards, open, close, help, settleOffline,
    suspend() { if (!suspended) { lastSeen = Date.now(); suspended = true; } },
    resume() { if (suspended) { settleOffline(); saveGameToCloud(); } refresh(); }
  };

  const helpPanel = document.createElement('div'); helpPanel.id = 'help-modal'; helpPanel.className = 'game-modal';
  helpPanel.innerHTML = '<div class="game-modal-card progress-card"><div class="progress-heading"><h3>Nasıl oynanır?</h3><button aria-label="Kapat" onclick="document.getElementById(\'help-modal\').style.display=\'none\'">✕</button></div><ol class="help-steps"><li><strong>Kırmızı butona basılı tut.</strong> Müşteri akını başlat, akın çarpanını yükselt.</li><li><strong>Şimşek menüsünü aç.</strong> Araştırmaları, istasyonları ve Epik Altın Maya güçlendirmelerini al.</li><li><strong>Kategorilere göre kupaları büyüt.</strong> Müşteri (İnsan Heykeli), Teslimat (Kurye Motoru), Sipariş (Pasta) ve İmparatorluk (Taç) kupalarını Elmasa çıkar.</li><li><strong>Sürprizleri yakala.</strong> Dronlara, balonlara, gurmeye ve hediye kutularına dokun.</li></ol><p class="progress-intro">Pastaneye, silolara, kargo hangarına ve kupa vitrinine dokunabilirsin. İlerleme otomatik kaydedilir.</p></div>';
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
