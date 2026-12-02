/* Offer a safe refresh after an installed app update. Saved player data stays put. */
(() => {
  'use strict';
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const INTERVAL = 15 * 60 * 1000, RETRY_INTERVAL = 60 * 1000;
  const workerUrl = new URL('./sw.js', location.href).href;
  const ownWorker = worker => worker && worker.scriptURL === workerUrl;
  let registration = null, nextCheck = 0, check = null, offered = false;
  let controlled = Boolean(ownWorker(navigator.serviceWorker.controller));
  const banner = document.createElement('section');
  banner.className = 'app-update-banner'; banner.hidden = true;
  banner.setAttribute('aria-label', 'App update');
  const message = document.createElement('p'); message.setAttribute('role', 'status');
  message.textContent = 'An update is ready. Reload to use the latest exercise pictures.';
  const reload = document.createElement('button'); reload.type = 'button'; reload.className = 'primary'; reload.textContent = 'Reload';
  const later = document.createElement('button'); later.type = 'button'; later.className = 'secondary'; later.textContent = 'Later';
  const actions = document.createElement('div'); actions.className = 'app-update-actions'; actions.append(reload, later);
  banner.append(message, actions); document.body.append(banner);
  function offerUpdate() {
    if (offered) return;
    offered = true; banner.hidden = false;
  }
  async function checkForUpdate() {
    if (!registration || check || navigator.onLine === false || document.visibilityState === 'hidden' || Date.now() < nextCheck) return;
    nextCheck = Date.now() + INTERVAL;
    check = Promise.resolve().then(() => registration.update());
    try { await check; }
    catch { nextCheck = Date.now() + RETRY_INTERVAL; }
    finally { check = null; }
  }
  function acceptRegistration(value) {
    if (!value || ![value.active, value.waiting, value.installing].some(ownWorker) || registration === value) return;
    registration = value;
    const watch = worker => {
      if (!ownWorker(worker)) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && ownWorker(navigator.serviceWorker.controller)) offerUpdate();
      });
    };
    if (value.waiting && controlled) offerUpdate();
    watch(value.installing);
    value.addEventListener('updatefound', () => watch(value.installing));
    checkForUpdate();
  }
  reload.addEventListener('click', async () => {
    reload.disabled = later.disabled = true;
    message.textContent = 'Finishing saved changes before reloading…';
    try {
      await window.GymScreenshotStore?.whenIdle();
      if (window.GymScreenshotStore?.blocked || (typeof storageOK !== 'undefined' && storageOK === false)) {
        throw new Error('Latest player changes are not saved');
      }
      location.reload();
    } catch {
      message.textContent = 'Your latest changes could not be saved. Keep this page open, save your changes, then try Reload again.';
      reload.disabled = later.disabled = false;
    }
  });
  later.addEventListener('click', () => { banner.hidden = true; });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!ownWorker(navigator.serviceWorker.controller)) return;
    if (controlled) offerUpdate();
    controlled = true;
  });
  window.addEventListener('gym-service-worker-registration', event => acceptRegistration(event.detail));
  window.addEventListener('online', checkForUpdate);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
  navigator.serviceWorker.ready.then(acceptRegistration).catch(() => {});
})();
