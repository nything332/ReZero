// ============ Interface : HUD, bannières, écrans ============

export function createUI() {
  const $ = (id) => document.getElementById(id);
  const loader = $('loader');
  const loaderText = $('loader-text');
  const title = $('title');
  const hud = $('hud');
  const hpFill = $('hp-fill');
  const hpGhost = $('hp-ghost');
  const hpNum = $('hp-num');
  const statWave = $('stat-wave');
  const statKills = $('stat-kills');
  const statDeaths = $('stat-deaths');
  const banner = $('banner');
  const bannerTitle = $('banner-title');
  const bannerSub = $('banner-sub');
  const bossBox = $('boss');
  const bossFill = $('boss-fill');
  const bossName = $('boss-name');
  const hint = $('hint');
  const toast = $('toast');
  const deathOverlay = $('death-overlay');
  const deathN = $('death-n');
  const pauseOverlay = $('pause-overlay');
  const vignetteHit = $('vignette-hit');

  let bannerTimer = null;
  let toastTimer = null;
  let vignetteTimer = null;

  return {
    setLoading(text) { if (loaderText) loaderText.textContent = text; },
    hideLoader() { loader.classList.add('hidden'); },
    showTitle() { title.classList.remove('hidden'); },
    hideTitle() { title.classList.add('hidden'); },
    showHUD() { hud.classList.remove('hidden'); },
    hideHUD() { hud.classList.add('hidden'); },

    setHP(hp, max) {
      const p = Math.max(0, hp / max) * 100;
      hpFill.style.width = `${p}%`;
      hpNum.textContent = String(Math.max(0, Math.ceil(hp)));
      // barre fantôme (délai)
      requestAnimationFrame(() => { hpGhost.style.width = `${p}%`; });
      if (p <= 25) hpFill.style.filter = 'saturate(1.4) brightness(1.15)';
      else hpFill.style.filter = '';
    },

    setStats({ wave, kills, deaths }) {
      if (wave !== undefined) statWave.textContent = String(wave);
      if (kills !== undefined) statKills.textContent = String(kills);
      if (deaths !== undefined) statDeaths.textContent = String(deaths);
    },

    banner(titleText, subText = '', dur = 2400) {
      clearTimeout(bannerTimer);
      bannerTitle.textContent = titleText;
      bannerSub.textContent = subText;
      banner.classList.remove('hidden');
      // relance l'animation
      banner.style.animation = 'none';
      void banner.offsetWidth;
      banner.style.animation = '';
      bannerTimer = setTimeout(() => banner.classList.add('hidden'), dur);
    },

    showBoss(name) {
      bossName.textContent = name;
      bossBox.classList.remove('hidden');
      bossFill.style.width = '100%';
    },
    setBossHP(p) { bossFill.style.width = `${Math.max(0, p * 100)}%`; },
    hideBoss() { bossBox.classList.add('hidden'); },

    toastMsg(text, dur = 1600) {
      clearTimeout(toastTimer);
      toast.textContent = text;
      toast.classList.remove('hidden');
      toastTimer = setTimeout(() => toast.classList.add('hidden'), dur);
    },

    showDeath(count) {
      deathN.textContent = String(count);
      deathOverlay.classList.remove('hidden');
    },
    hideDeath() { deathOverlay.classList.add('hidden'); },

    showPause() { pauseOverlay.classList.remove('hidden'); },
    hidePause() { pauseOverlay.classList.add('hidden'); },

    hitFlash() {
      clearTimeout(vignetteTimer);
      vignetteHit.classList.add('flash');
      vignetteTimer = setTimeout(() => vignetteHit.classList.remove('flash'), 90);
    },

    setHint(text) {
      if (text === null) hint.style.display = 'none';
      else { hint.style.display = ''; hint.textContent = text; }
    },
  };
}
