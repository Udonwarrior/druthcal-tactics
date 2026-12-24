// "New version" message. Every merge goes live at once, but a tab that's already open keeps running the old game.
// This compares the code and data files this page loaded with what the site serves now, and offers a reload when they
// differ. Nothing to bump per release: the files themselves are the version.
const EVERY = 5 * 60e3, MIN_GAP = 60e3;
const loaded = new Map();   // file URL -> its text when this page started
let last = 0, checking = false, bar = null;

const read = async (url, cache) => { const r = await fetch(url, { cache }); if (!r.ok) throw new Error(r.status); return r.text(); };
const gameFiles = () => [location.origin + location.pathname, ...performance.getEntriesByType('resource').map(e => e.name.split('#')[0])
  .filter(u => u.startsWith(location.origin + '/') && /\.(js|css|json)$/.test(new URL(u).pathname))];

// force-cache gives the copy this page is running, even if the browser reopened an old tab without asking the site.
async function remember() {
  await Promise.all([...new Set(gameFiles())].map(async u => { try { loaded.set(u, await read(u, 'force-cache')); } catch {} }));
}
// no-cache asks the site each time (an unchanged file costs almost nothing) and leaves the browser holding the new
// files, so the reload gets a complete new version. A file that's gone also counts as new; being offline doesn't.
async function check() {
  if (bar || checking || document.hidden || !navigator.onLine || Date.now() - last < MIN_GAP) return;
  checking = true; last = Date.now();
  const changed = await Promise.all([...loaded].map(async ([u, text]) => { try { return await read(u, 'no-cache') !== text; } catch (e) { return e.message === '404'; } }));
  checking = false;
  if (changed.some(Boolean)) offer();
}

// Never in the way of a battle: it waits for the map, a town or the camp, and for a quick battle to be over, because
// a reload would lose that one. Campaigns are saved as you play.
function quiet() {
  let m = null;
  try { m = JSON.parse(localStorage.getItem('dt-match-v1')); } catch {}
  const quickBattle = m && m.mode !== 'campaign' && !m.result;
  return !quickBattle && ['world', 'town', 'camp'].some(id => !document.getElementById(id).hidden);
}
function offer() {
  bar = document.createElement('div');
  bar.id = 'newVersion'; bar.hidden = true;
  bar.setAttribute('role', 'status');
  bar.innerHTML = '<p><b>New version of the game</b><span>Your campaign is saved.</span></p><button type="button" class="now">Reload</button><button type="button" class="later">Later</button>';
  document.body.append(bar);
  const show = () => { bar.hidden = !quiet(); }, timer = setInterval(show, 1000);
  bar.querySelector('.now').onclick = () => location.reload();
  bar.querySelector('.later').onclick = () => { clearInterval(timer); bar.hidden = true; };   // stays away until the next visit
  show();
}

addEventListener('load', async () => {
  await new Promise(r => setTimeout(r, 2000));   // let the game load its data first
  await remember();
  check();
  setInterval(check, EVERY);
  document.addEventListener('visibilitychange', check);   // coming back to the tab
});
