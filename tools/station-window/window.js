const awakeKey = 'station-listening';
let pendingPower = Promise.resolve();

function updatePower(tabId, documentId, listening, windowId) {
  const task = pendingPower.then(async () => {
    if (listening && !await dedicatedWindow(windowId, tabId)) return false;
    const stored = await chrome.storage.session.get(awakeKey);
    const listeners = stored[awakeKey] || {};
    if (listening) listeners[tabId] = documentId;
    else if (!documentId || listeners[tabId] === documentId) delete listeners[tabId];
    await chrome.storage.session.set({[awakeKey]: listeners});
    if (Object.keys(listeners).length) chrome.power.requestKeepAwake('system');
    else chrome.power.releaseKeepAwake();
    return true;
  });
  pendingPower = task.catch(() => {});
  return task;
}

async function dedicatedWindow(windowId, tabId) {
  const current = await chrome.windows.get(windowId, {populate: true});
  return current.tabs?.length === 1 && current.tabs[0].id === tabId ? current : null;
}

// Window operations are bound to the calling station document, including across worker restarts.
async function stationWindow(message, sender) {
  const page = new URL(sender.url);
  const tab = sender.tab;
  if (page.origin !== 'https://newcrm.nafasyar.com' ||
      !['/attendance-station/', '/attendance-station/index.html'].includes(page.pathname) ||
      sender.frameId !== 0 || !sender.documentId || !tab) return false;
  if (message.action === 'device-proof') {
    if (sender.documentLifecycle !== 'active' || (message.payload !== null &&
        (typeof message.payload !== 'string' || message.payload.length > 2048))) return false;
    return chrome.runtime.sendNativeMessage('com.nafasyar.attendance', {payload: message.payload});
  }
  if (message.action === 'release-awake') return updatePower(tab.id, sender.documentId, false);
  if (!tab.active) return false;
  if (message.action === 'keep-awake') {
    return sender.documentLifecycle === 'active' && updatePower(tab.id, sender.documentId, true, tab.windowId);
  }
  const key = 'wake:' + tab.windowId;
  const current = await dedicatedWindow(tab.windowId, tab.id);
  if (!current) return false;
  if (message.action === 'available') return true;
  if (!/^[a-f0-9-]{36}$/.test(message.cycle)) return false;
  if (message.action === 'restore' && current.state === 'minimized') {
    await chrome.storage.session.set({[key]: {cycle: message.cycle, doc: sender.documentId}});
    await chrome.windows.update(tab.windowId, {state: 'normal'});
    await chrome.windows.update(tab.windowId, {focused: true});
    return true;
  }
  if (message.action === 'finish') {
    const saved = (await chrome.storage.session.get(key))[key];
    if (saved?.cycle !== message.cycle || saved.doc !== sender.documentId) return false;
    await chrome.storage.session.remove(key);
    if (current.state !== 'minimized') await chrome.windows.update(tab.windowId, {state: 'minimized'});
    return true;
  }
  return false;
}
chrome.runtime.onMessageExternal.addListener((message, sender, reply) => {
  stationWindow(message, sender).then(reply, () => reply(false));
  return true;
});
chrome.windows.onRemoved.addListener(id => chrome.storage.session.remove('wake:' + id));
chrome.tabs.onRemoved.addListener(id => { void updatePower(id, null, false).catch(() => {}); });
chrome.tabs.onReplaced.addListener((_added, removed) => { void updatePower(removed, null, false).catch(() => {}); });
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.status === 'loading' || change.discarded === true) {
    void updatePower(id, null, false).catch(() => {});
  }
});
