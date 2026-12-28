const http = require('http');
const { randomUUID } = require('crypto');
const { WebSocketServer } = require('ws');

const port = Number(process.env.PORT || 8080);
const supabaseUrl = 'https://wxrasylifwaligmchoko.supabase.co';
const supabasePublishableKey = 'sb_publishable_xtYRd8LUgrsC5mDYAtSvlA_8bkh3c6_';
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
// This is the public Render address players reach from confirmation emails.
// It can be overridden for a future custom domain without touching auth code.
const publicServerUrl = String(process.env.PUBLIC_SERVER_URL || 'https://coombe-wood-card-battles-server.onrender.com').replace(/\/$/, '');
const confirmationUrl = `${publicServerUrl}/confirm-email`;
// Keep this in Render's private environment variables rather than in this
// public repository. Only this verified Supabase account may send debug tools.
const developerAccountEmail = String(process.env.DEVELOPER_ACCOUNT_EMAIL || '').trim().toLowerCase();
const rooms = new Map();
const roomCharacters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const arenaIds = new Set(['classic', 'coombe_wood_school', 'centrale']);
const characterIds = [
  'nicolas', 'jacob', 'tobias', 'rufus', 'vedant', 'kesavan', 'enes', 'zain',
  'elizabeth', 'hetty', 'katie', 'lucas', 'joshua', 'ronnie', 'suhaib', 'lorenzo',
  'hunter', 'jayden', 'daniel', 'blaik', 'jared', 'lapyan', 'hamid', 'rico', 'mr_gosling',
];
// This list deliberately contains only words that should never be accepted
// in a player name. Add any extra terms here whenever the community needs it.
const prohibitedNameFragments = [
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'asshole',
  'bastard', 'whore', 'slut', 'nigger', 'faggot', 'kike', 'spic', 'chink',
  'tranny', 'retard',
];
const lootCatalog = {
  common: [
    { type: 'colour', id: 'red', label: 'Red' },
    { type: 'colour', id: 'blue', label: 'Blue' },
    { type: 'colour', id: 'green', label: 'Green' },
    { type: 'subtitle', id: 'roller', label: 'Roller' },
	{ type: 'subtitle', id: 'zesty', label: 'Zesty' },
	{ type: 'subtitle', id: 'bum', label: 'Bum' },
  ],
  uncommon: [
    { type: 'colour', id: 'purple', label: 'Purple' },
    { type: 'colour', id: 'yellow', label: 'Yellow' },
    { type: 'colour', id: 'bronze', label: 'Bronze' },
	{ type: 'colour', id: 'pink', label: 'Pink' },
    { type: 'subtitle', id: 'risky', label: 'Risky' },
    { type: 'subtitle', id: 'bad_man', label: 'Bad Man' },
	{ type: 'subtitle', id: 'jokeman', label: 'Jokeman' },
	{ type: 'subtitle', id: 'ninja', label: 'Ninja' },
  ],
  rare: [
    { type: 'colour', id: 'silver', label: 'Silver' },
	{ type: 'colour', id: 'neon', label: 'Neon' },
    { type: 'subtitle', id: 'gambler', label: 'Gambler' },
    { type: 'subtitle', id: 'warrior_of_peace', label: 'Warrior of Peace' },
  ],
  epic: [
    { type: 'colour', id: 'gold', label: 'Gold' },
	{ type: 'colour', id: 'glitched', label: 'Glitched' },
	{ type: 'colour', id: 'titanium', label: 'Titanium' },
    { type: 'subtitle', id: 'everest', label: 'Everest' },
    { type: 'subtitle', id: 'hazardous', label: 'Hazardous' },
	{ type: 'subtitle', id: 'top_student', label: 'Top Student' },
	{ type: 'subtitle', id: 'master_debater', label: 'Master Debater' },
	{ type: 'subtitle', id: 'family', label: 'Family' },
  ],
  legendary: [
    { type: 'colour', id: 'diamond', label: 'Diamond' },
	{ type: 'colour', id: 'galaxy', label: 'Galaxy' },
	{ type: 'colour', id: 'rastafari_gradient', label: 'Rastafari Gradient' },
    { type: 'subtitle', id: 'block_merchant', label: 'Block Merchant' },
	{ type: 'subtitle', id: 'zen', label: 'Zen' },
	{ type: 'subtitle', id: 'legend', label: 'Legend' },
	{ type: 'subtitle', id: 'adams', label: 'Adams' },
	{ type: 'subtitle', id: 'master_builder', label: 'Master Builder' },
  ],
  mythic: [
    { type: 'colour', id: 'pure_white', label: 'Pure White' },
	{ type: 'colour', id: 'pure_black', label: 'Pure Black' },
    { type: 'colour', id: 'rgb', label: 'RGB' },
    { type: 'colour', id: 'rainbow', label: 'Rainbow' },
	{ type: 'colour', id: 'papaya_orange', label: 'Papaya Orange' },
    { type: 'subtitle', id: 'grandmaster', label: 'Grandmaster' },
    { type: 'subtitle', id: 'e_acute', label: 'É' },
    { type: 'subtitle', id: 'pure_metal', label: 'Pure Metal' },
	{ type: 'subtitle', id: 'him', label: 'Him' },
	{ type: 'subtitle', id: 'the_menace', label: 'The Menace' },
	{ type: 'subtitle', id: 'papaya_citizen', label: 'Papaya Citizen' },
  ],
};
const basicLootOdds = [
  ['common', 50], ['uncommon', 30], ['rare', 10], ['epic', 5], ['legendary', 1], ['mythic', 0.1],
];
const premiumLootOdds = [
  ['rare', 60], ['epic', 25], ['legendary', 10], ['mythic', 2],
];
const hatCatalog = [
  ['christmas_hat', 'Christmas Hat'], ['glasses', 'Glasses'],
  ['pixel_sunglasses', 'Pixel Sunglasses'], ['red_glasses', 'Red Glasses'],
  ['badminton_racket', 'Badminton Racket'], ['basketball', 'Basketball'],
  ['football', 'Football'], ['rasta_cap', 'Rasta Cap'], ['mj_hat', 'MJ Hat'],
  ['crown', 'Crown'], ['papaya', 'Papaya'], ['lego_brick', 'Lego Brick'],
  ['rocket_car', 'Rocket League Car'],
].map(([id, label]) => ({ type: 'hat', id, label }));
const crateTypes = {
  colour_basic: { category: 'colour', name: 'BASIC COLOUR CRATE', cost: 500, odds: basicLootOdds },
  colour_premium: { category: 'colour', name: 'PREMIUM COLOUR CRATE', cost: 1000, odds: premiumLootOdds },
  title_basic: { category: 'subtitle', name: 'BASIC TITLE CRATE', cost: 500, odds: basicLootOdds },
  title_premium: { category: 'subtitle', name: 'PREMIUM TITLE CRATE', cost: 1000, odds: premiumLootOdds },
  hat_basic: { category: 'hat', name: 'BASIC HAT CRATE', cost: 750, hatChance: 0.50 },
  hat_premium: { category: 'hat', name: 'PREMIUM HAT CRATE', cost: 1500, hatChance: 0.65 },
};
const allCosmeticIds = {
  colours: [...new Set(Object.values(lootCatalog).flat().filter((item) => item.type === 'colour').map((item) => item.id))],
  subtitles: [...new Set(Object.values(lootCatalog).flat().filter((item) => item.type === 'subtitle').map((item) => item.id))],
};

function send(socket, message) {
  if (socket && socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

function makeRoomCode() {
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => roomCharacters[Math.floor(Math.random() * roomCharacters.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function shuffled(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const otherIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[otherIndex]] = [result[otherIndex], result[index]];
  }
  return result;
}

function normaliseName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/[^a-z0-9]/g, '');
}

function compactSyncValue(value) {
  if (value === undefined) return 'missing';
  if (value === null) return 'none';
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  const text = typeof value === 'string' ? value : String(value);
  return text.length > 28 ? `${text.slice(0, 25)}...` : text;
}

function readableSyncField(field) {
  return String(field || 'state').replace(/_/g, ' ');
}

function describeSyncPath(path, hostSnapshot, guestSnapshot, hostValue, guestValue) {
  const root = path[0] || 'match state';
  if (root === 'cards' && /^\d+$/.test(String(path[1] || ''))) {
    const index = Number(path[1]);
    const card = hostSnapshot.cards?.[index] || guestSnapshot.cards?.[index] || {};
    const cardName = readableSyncField(card.character_id || 'card');
    const position = card.position_number ? `, position ${card.position_number}` : '';
    const team = card.team ? ` (${card.team}${position})` : '';
    return `${cardName}${team}: ${readableSyncField(path.slice(2).join(' '))} is ${compactSyncValue(hostValue)} vs ${compactSyncValue(guestValue)}`;
  }
  if (root === 'buffs' && /^\d+$/.test(String(path[1] || ''))) {
    const index = Number(path[1]);
    const buff = hostSnapshot.buffs?.[index] || guestSnapshot.buffs?.[index] || {};
    const buffName = readableSyncField(buff.buff_character_id || 'buff card');
    return `${buffName} buff: ${readableSyncField(path.slice(2).join(' '))} is ${compactSyncValue(hostValue)} vs ${compactSyncValue(guestValue)}`;
  }
  const labels = {
    current_turn: 'current turn',
    match_phase: 'current phase',
    selected_attacker: 'selected attacker',
    selected_target: 'selected target',
    pending_damage: 'pending damage',
    pending_attack_name: 'pending attack',
    passive_choices: 'passive choices',
  };
  const label = labels[root] || readableSyncField(path.join(' '));
  return `${label} is ${compactSyncValue(hostValue)} vs ${compactSyncValue(guestValue)}`;
}

function describeSyncDifferences(hostSnapshot, guestSnapshot) {
  if (!hostSnapshot || !guestSnapshot) return ['the two game builds sent different sync data'];
  const differences = [];
  const ignored = new Set(['history_lines']);
  const visit = (hostValue, guestValue, path) => {
    if (differences.length >= 3 || ignored.has(path[0])) return;
    const hostIsArray = Array.isArray(hostValue);
    const guestIsArray = Array.isArray(guestValue);
    if (hostIsArray || guestIsArray) {
      const length = Math.max(hostIsArray ? hostValue.length : 0, guestIsArray ? guestValue.length : 0);
      for (let index = 0; index < length && differences.length < 3; index += 1) visit(hostValue?.[index], guestValue?.[index], [...path, index]);
      return;
    }
    const hostIsObject = hostValue && typeof hostValue === 'object';
    const guestIsObject = guestValue && typeof guestValue === 'object';
    if (hostIsObject || guestIsObject) {
      const keys = new Set([...Object.keys(hostValue || {}), ...Object.keys(guestValue || {})]);
      [...keys].sort().forEach((key) => visit(hostValue?.[key], guestValue?.[key], [...path, key]));
      return;
    }
    if (hostValue !== guestValue) differences.push(describeSyncPath(path, hostSnapshot, guestSnapshot, hostValue, guestValue));
  };
  visit(hostSnapshot, guestSnapshot, []);
  return differences.length ? differences : ['the match state differed'];
}

function validateDisplayName(value) {
  const displayName = String(value || '').trim().replace(/\s+/g, ' ');
  if (displayName.length < 3 || displayName.length > 18) {
    return { error: 'DISPLAY NAME MUST BE 3 TO 18 CHARACTERS' };
  }
  if (!/^[A-Za-z0-9 _-]+$/.test(displayName)) {
    return { error: 'USE LETTERS, NUMBERS, SPACES, _ OR - ONLY' };
  }
  const displayNameKey = normaliseName(displayName);
  if (prohibitedNameFragments.some((fragment) => displayNameKey.includes(fragment))) {
    return { error: 'THAT DISPLAY NAME IS NOT ALLOWED' };
  }
  return { displayName, displayNameKey };
}

function normaliseStringArray(value) {
  return Array.isArray(value) ? [...new Set(value.map((item) => String(item)).filter(Boolean))] : [];
}

function playerProfilePayload(profile) {
  return {
    display_name: String(profile?.display_name || ''),
    coins: Math.max(0, Number(profile?.coins || 0)),
    owned_title_colours: normaliseStringArray(profile?.owned_title_colours),
    owned_subtitles: normaliseStringArray(profile?.owned_subtitles),
    owned_hats: normaliseStringArray(profile?.owned_hats),
    equipped_title_colour: String(profile?.equipped_title_colour || 'classic'),
    equipped_subtitle: String(profile?.equipped_subtitle || ''),
    equipped_hat: String(profile?.equipped_hat || ''),
  };
}

async function getPlayerProfile(userId) {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/player_profiles?select=display_name,coins,owned_title_colours,owned_subtitles,owned_hats,equipped_title_colour,equipped_subtitle,equipped_hat&id=eq.${encodeURIComponent(userId)}&limit=1`,
    { headers: { apikey: supabaseServiceRoleKey, Authorization: `Bearer ${supabaseServiceRoleKey}` } },
  );
  if (!response.ok) throw new Error(await response.text());
  const profiles = await response.json();
  return profiles?.[0] || null;
}

function rollLootItem(crate) {
  if (crate.category === 'hat') {
    return Math.random() < crate.hatChance ? { ...hatCatalog[Math.floor(Math.random() * hatCatalog.length)] } : null;
  }
  const roll = Math.random() * 100;
  let cursor = 0;
  let rarity = '';
  for (const [candidateRarity, chance] of crate.odds) {
    cursor += chance;
    if (roll < cursor) {
      rarity = candidateRarity;
      break;
    }
  }
  if (!rarity) return null; // Remaining odds intentionally award nothing.
  const options = lootCatalog[rarity].filter((item) => item.type === crate.category);
  return { ...options[Math.floor(Math.random() * options.length)], rarity };
}

async function readRequestJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 8192) throw new Error('REQUEST TOO LARGE');
  }
  return JSON.parse(body || '{}');
}

function sendHttp(response, statusCode, payload) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}

function sendHtml(response, statusCode, html) {
  response.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end(html);
}

function passwordResetPage() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Coombe Wood Card Battles — Reset password</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101014;color:#e0b62f;font-family:Arial,sans-serif}
  main{width:min(420px,calc(100% - 48px));padding:36px;background:#19191d;text-align:center}
  h1{font-size:27px;margin:0 0 12px}p{color:#c9c9d0;line-height:1.45}input,button{box-sizing:border-box;width:100%;padding:14px;margin-top:12px;font-size:16px}button{background:#24232c;border:1px solid #3a3730;color:#e0b62f;cursor:pointer}#status{min-height:24px;margin-top:18px;color:#c9c9d0}
</style></head><body><main>
<h1>CHOOSE A NEW PASSWORD</h1><p>Use at least 6 characters.</p>
<form id="reset-form"><input id="password" type="password" minlength="6" placeholder="New password" required><input id="confirm" type="password" minlength="6" placeholder="Confirm new password" required><button>UPDATE PASSWORD</button></form>
<p id="status"></p></main><script>
const token=new URLSearchParams(location.hash.slice(1)).get('access_token');
const status=document.getElementById('status');
if(!token){status.textContent='This reset link is missing or has expired. Request another one from the game.';document.querySelector('button').disabled=true;}
document.getElementById('reset-form').addEventListener('submit',async(event)=>{event.preventDefault();const password=document.getElementById('password').value;const confirm=document.getElementById('confirm').value;if(password!==confirm){status.textContent='The passwords do not match.';return;}status.textContent='Updating password...';try{const response=await fetch('${supabaseUrl}/auth/v1/user',{method:'PUT',headers:{apikey:'${supabasePublishableKey}',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({password})});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.message||body.msg||'Could not update password.');status.textContent='Password updated. You can close this page and sign in to the game.';history.replaceState(null,'',location.pathname);}catch(error){status.textContent=error.message||'Could not update password. Try another reset link.';}});
</script></body></html>`;
}

function emailConfirmationPage() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Coombe Wood Card Battles — Email confirmed</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101014;color:#e0b62f;font-family:Arial,sans-serif}
  main{width:min(460px,calc(100% - 48px));padding:44px 36px;background:#17171a;border:1px solid #695217;text-align:center;box-shadow:inset 0 0 0 6px #121216}
  h1{font-size:29px;margin:0 0 16px}p{color:#c9c9d0;line-height:1.55;margin:0}small{display:block;margin-top:24px;color:#817b6b}
</style></head><body><main>
<h1>EMAIL CONFIRMED</h1><p>Your Coombe Wood Card Battles account is ready.<br>Return to the game and sign in to play Online 1V1.</p><small>You can close this page now.</small>
</main><script>history.replaceState(null,'',location.pathname);</script></body></html>`;
}

async function removeUnfinishedUser(userId) {
  if (!supabaseServiceRoleKey || !userId) return;
  await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: {
      apikey: supabaseServiceRoleKey,
    },
  });
}

async function createAccount(payload) {
	const name = validateDisplayName(payload.display_name);
	if (name.error) return { status: 400, body: { message: name.error } };
  if (!supabaseServiceRoleKey) {
    return { status: 503, body: { message: 'ACCOUNT SIGN-UP IS BEING CONFIGURED. TRY AGAIN SOON.' } };
  }
  const email = String(payload.email || '').trim();
  const password = String(payload.password || '');
  if (!email || password.length < 6) {
    return { status: 400, body: { message: 'ENTER AN EMAIL AND A 6+ CHARACTER PASSWORD' } };
  }

  const existingResponse = await fetch(
    `${supabaseUrl}/rest/v1/player_profiles?select=id&display_name_key=eq.${encodeURIComponent(name.displayNameKey)}&limit=1`,
    { headers: { apikey: supabaseServiceRoleKey } },
  );
  if (!existingResponse.ok) {
    return { status: 503, body: { message: 'NAME CHECK IS UNAVAILABLE. TRY AGAIN.' } };
  }
  const existingProfiles = await existingResponse.json();
  if (Array.isArray(existingProfiles) && existingProfiles.length > 0) {
    return { status: 409, body: { message: 'THAT DISPLAY NAME IS ALREADY TAKEN' } };
  }

  const signUpResponse = await fetch(`${supabaseUrl}/auth/v1/signup?redirect_to=${encodeURIComponent(confirmationUrl)}`, {
    method: 'POST',
    headers: { apikey: supabasePublishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      data: { display_name: name.displayName },
    }),
  });
  const signUpBody = await signUpResponse.json().catch(() => ({}));
  if (!signUpResponse.ok || !signUpBody?.user?.id) {
    return { status: signUpResponse.status || 400, body: signUpBody };
  }

  const profileResponse = await fetch(`${supabaseUrl}/rest/v1/player_profiles`, {
    method: 'POST',
    headers: {
      apikey: supabaseServiceRoleKey,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      id: signUpBody.user.id,
      display_name: name.displayName,
      display_name_key: name.displayNameKey,
    }),
  });
  if (!profileResponse.ok) {
    await removeUnfinishedUser(signUpBody.user.id);
    const profileError = await profileResponse.json().catch(() => ({}));
    if (profileError.code === '23505') {
      return { status: 409, body: { message: 'THAT DISPLAY NAME IS ALREADY TAKEN' } };
    }
    return { status: 503, body: { message: 'COULD NOT SAVE DISPLAY NAME. TRY AGAIN.' } };
  }
  return { status: 200, body: signUpBody };
}

async function verifyAccessToken(accessToken) {
  if (typeof accessToken !== 'string' || !accessToken || !supabaseServiceRoleKey) return null;
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabasePublishableKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!response.ok) return null;
    const user = await response.json();
    const profileResponse = await fetch(
      `${supabaseUrl}/rest/v1/player_profiles?select=display_name,coins,equipped_title_colour,equipped_subtitle,equipped_hat&id=eq.${encodeURIComponent(user.id)}&limit=1`,
      {
        headers: {
          apikey: supabaseServiceRoleKey,
        },
      },
    );
    if (!profileResponse.ok) return null;
    const profiles = await profileResponse.json();
    let displayName = String(profiles?.[0]?.display_name || '').trim();
    let coins = Number(profiles?.[0]?.coins || 0);
    let equippedTitleColour = String(profiles?.[0]?.equipped_title_colour || 'classic');
    let equippedSubtitle = String(profiles?.[0]?.equipped_subtitle || '');
    let equippedHat = String(profiles?.[0]?.equipped_hat || '');
    // Accounts created before player profiles were added should not be locked
    // out of online play. Create their one missing profile the first time they
    // connect, using the display name stored by Supabase at sign-up.
    if (!displayName) {
      const metadata = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
      const fallbackName = String(metadata.display_name || String(user.email || '').split('@')[0] || '').trim();
      const name = validateDisplayName(fallbackName);
      if (name.error) return null;
      const createProfileResponse = await fetch(`${supabaseUrl}/rest/v1/player_profiles`, {
        method: 'POST',
        headers: {
          apikey: supabaseServiceRoleKey,
          Authorization: `Bearer ${supabaseServiceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          id: String(user.id),
          display_name: name.displayName,
          display_name_key: name.displayNameKey,
        }),
      });
      if (!createProfileResponse.ok) return null;
      displayName = name.displayName;
      coins = 0;
      equippedTitleColour = 'classic';
      equippedSubtitle = '';
      equippedHat = '';
    }
    if (!displayName) return null;
    const email = String(user.email || '').trim().toLowerCase();
    return {
      id: String(user.id),
      displayName,
      coins: Number.isFinite(coins) ? coins : 0,
      equippedTitleColour,
      equippedSubtitle,
      equippedHat,
      isDeveloper: Boolean(developerAccountEmail && email === developerAccountEmail),
    };
  } catch {
    return null;
  }
}

function createInitialMatchState() {
  const cards = shuffled(characterIds).slice(0, 8);
  const playerTwoCards = cards.slice(0, 4);
  const playerOneCards = cards.slice(4, 8);
  return {
    // Godot stores Player 2's four board slots before Player 1's four slots.
    card_ids: [...playerTwoCards, ...playerOneCards],
    buff_ids: [...shuffled(playerTwoCards).slice(0, 2), ...shuffled(playerOneCards).slice(0, 2)],
  };
}

function roomPlayers(room) {
  return {
    'PLAYER 1': room.host.account?.displayName || 'Player 1',
    'PLAYER 2': room.guest.account?.displayName || 'Player 2',
  };
}

function roomCosmetics(room) {
  return {
    'PLAYER 1': { colour: room.host.account?.equippedTitleColour || 'classic', subtitle: room.host.account?.equippedSubtitle || '', hat: room.host.account?.equippedHat || '' },
    'PLAYER 2': { colour: room.guest.account?.equippedTitleColour || 'classic', subtitle: room.guest.account?.equippedSubtitle || '', hat: room.guest.account?.equippedHat || '' },
  };
}

function sendToRoom(room, message) {
  send(room.host, message);
  send(room.guest, message);
}

function startSync(room) {
  room.syncId = (room.syncId || 0) + 1;
  room.syncChecks = new Map();
  room.syncDetails = [];
  return room.syncId;
}

function sendResolvedAction(room, action) {
  const syncId = startSync(room);
  sendToRoom(room, { type: 'opponent_action', action, sync_id: syncId });
  return syncId;
}

async function recordOnlineMatch(room, winnerSeat, finishReason = 'match') {
  if (!room || room.resultRecorded || !room.host || !room.guest) return false;
  const loserSeat = winnerSeat === 'PLAYER 1' ? 'PLAYER 2' : 'PLAYER 1';
  const winner = winnerSeat === 'PLAYER 1' ? room.host : room.guest;
  const loser = loserSeat === 'PLAYER 1' ? room.host : room.guest;
  if (!winner?.account?.id || !loser?.account?.id || winner.account.id === loser.account.id) return false;

  // Mark before the request so duplicate game-over messages can never grant
  // extra wins. The database function increments both profiles together.
  room.resultRecorded = true;
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/record_online_match`, {
      method: 'POST',
      headers: {
        apikey: supabaseServiceRoleKey,
        Authorization: `Bearer ${supabaseServiceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ winner_id: winner.account.id, loser_id: loser.account.id }),
    });
    if (!response.ok) throw new Error(await response.text());
    sendToRoom(room, {
      type: 'match_result_saved',
      winner_seat: winnerSeat,
      finish_reason: finishReason,
      winner_coins: 100,
      loser_coins: 25,
    });
    return true;
  } catch (error) {
    console.error('Could not record online match:', error.message || error);
    sendToRoom(room, { type: 'match_result_error' });
    return false;
  }
}

function leaveRoom(socket) {
  if (!socket.roomCode) return;
  const roomCode = socket.roomCode;
  const room = rooms.get(roomCode);
  if (!room) return;

  const hostIsLeaving = room.host === socket;
  const leavingSeat = hostIsLeaving ? 'PLAYER 1' : 'PLAYER 2';
  const opponentSeat = leavingSeat === 'PLAYER 1' ? 'PLAYER 2' : 'PLAYER 1';
  const opponent = hostIsLeaving ? room.guest : room.host;
  if (opponent && room.matchLive && !room.resultRecorded) {
    void recordOnlineMatch(room, opponentSeat, 'disconnect');
  }
  // A host owns the room. Once they leave, the room must be closed instead of
  // leaving the guest in a lobby attached to a room code nobody can host.
  if (opponent) send(opponent, { type: hostIsLeaving ? 'host_left' : 'opponent_left' });

  if (hostIsLeaving || !room.host || room.host.readyState !== room.host.OPEN) {
    if (room.guest && room.guest !== socket) room.guest.roomCode = null;
    rooms.delete(roomCode);
  } else {
    room.guest = null;
  }
  socket.roomCode = null;
}

const server = http.createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (request.method === 'OPTIONS') {
    response.writeHead(204);
    response.end();
    return;
  }
  const path = new URL(request.url, 'http://localhost').pathname;
  if (request.method === 'GET' && path === '/reset-password') {
    sendHtml(response, 200, passwordResetPage());
    return;
  }
  if (request.method === 'GET' && path === '/confirm-email') {
    sendHtml(response, 200, emailConfirmationPage());
    return;
  }
  if (request.method === 'POST' && path === '/signup') {
    try {
      const result = await createAccount(await readRequestJson(request));
      sendHttp(response, result.status, result.body);
    } catch {
      sendHttp(response, 400, { message: 'INVALID ACCOUNT REQUEST' });
    }
    return;
  }
  if (request.method === 'GET' && path === '/profile') {
    const authorization = String(request.headers.authorization || '');
    const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const account = await verifyAccessToken(accessToken);
    if (!account) {
      sendHttp(response, 401, { message: 'ACCOUNT SESSION EXPIRED' });
      return;
    }
    try {
      const profile = await getPlayerProfile(account.id);
      if (!profile) throw new Error('PROFILE NOT FOUND');
      sendHttp(response, 200, { ...playerProfilePayload(profile), is_developer: account.isDeveloper });
    } catch (error) {
      console.error('Could not load player profile:', error.message || error);
      sendHttp(response, 503, { message: 'PROFILE IS UNAVAILABLE. TRY AGAIN SOON.' });
    }
    return;
  }
  if (request.method === 'GET' && path === '/capabilities') {
    sendHttp(response, 200, { boss_reward_claims: 1 });
    return;
  }
  if (request.method === 'POST' && path === '/boss/reward') {
    const authorization = String(request.headers.authorization || '');
    const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const account = await verifyAccessToken(accessToken);
    if (!account) {
      sendHttp(response, 401, { message: 'ACCOUNT SESSION EXPIRED' });
      return;
    }
    try {
      const payload = await readRequestJson(request);
      // Legacy clients send no ID. Updated clients keep one per victory so
      // resending the same claim after a lost response never pays twice.
      const claimId = String(payload.claim_id || randomUUID().replace(/-/g, '')).toLowerCase();
      if (!/^[0-9a-f]{32}$/.test(claimId)) {
        sendHttp(response, 400, { message: 'INVALID BOSS REWARD CLAIM' });
        return;
      }
      const updateResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/claim_boss_reward`, {
        method: 'POST',
        headers: {
          apikey: supabaseServiceRoleKey,
          Authorization: `Bearer ${supabaseServiceRoleKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_user_id: account.id, p_claim_id: claimId }),
      });
      if (!updateResponse.ok) throw new Error(await updateResponse.text());
      const result = await updateResponse.json();
      sendHttp(response, 200, { ...result, claim_id: claimId });
    } catch (error) {
      console.error('Could not save boss reward:', error.message || error);
      sendHttp(response, 503, { message: 'COULD NOT SAVE BOSS REWARD. TRY AGAIN SOON.' });
    }
    return;
  }
  if (request.method === 'POST' && path === '/loot-box/open') {
    const authorization = String(request.headers.authorization || '');
    const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const account = await verifyAccessToken(accessToken);
    if (!account) {
      sendHttp(response, 401, { message: 'ACCOUNT SESSION EXPIRED' });
      return;
    }
    try {
	  const payload = await readRequestJson(request);
	  const crateType = String(payload.crate_type || 'colour_basic');
	  const crate = crateTypes[crateType];
	  if (!crate) {
		 sendHttp(response, 400, { message: 'THAT CRATE IS NOT AVAILABLE' });
		 return;
	  }
      const profile = await getPlayerProfile(account.id);
      if (!profile) throw new Error('PROFILE NOT FOUND');
      const current = playerProfilePayload(profile);
      if (current.coins < crate.cost) {
        sendHttp(response, 400, { message: `YOU NEED ${crate.cost} COINS TO OPEN THIS CRATE` });
        return;
      }
      // The creator can choose an outcome for testing, but the server verifies
      // that privilege and the chosen item/category before honouring it.
      const requestedOutcomeId = String(payload.creator_outcome_id || '').trim();
      const isCreator = account.isDeveloper && account.displayName.toLowerCase() === 'the creator';
      let item = rollLootItem(crate);
      if (isCreator && requestedOutcomeId) {
        if (requestedOutcomeId === '__empty__') {
          item = null;
        } else {
          const forcedMatch = crate.category === 'hat'
            ? { item: hatCatalog.find((candidate) => candidate.id === requestedOutcomeId) }
            : Object.entries(lootCatalog)
            .map(([rarity, candidates]) => ({ rarity, item: candidates.find((candidate) => candidate.id === requestedOutcomeId && candidate.type === crate.category) }))
            .find((match) => match.item);
          if (!forcedMatch?.item) {
            sendHttp(response, 400, { message: 'THAT CREATOR OUTCOME IS NOT AVAILABLE FOR THIS CRATE' });
            return;
          }
          item = { ...forcedMatch.item, rarity: forcedMatch.rarity };
        }
      }
      const nextColours = [...current.owned_title_colours];
      const nextSubtitles = [...current.owned_subtitles];
      const nextHats = [...current.owned_hats];
      const duplicate = Boolean(item && (item.type === 'colour' ? nextColours : item.type === 'hat' ? nextHats : nextSubtitles).includes(item.id));
      if (item?.type === 'colour' && !duplicate) nextColours.push(item.id);
      if (item?.type === 'subtitle' && !duplicate) nextSubtitles.push(item.id);
      if (item?.type === 'hat' && !duplicate) nextHats.push(item.id);
      const duplicateRefund = duplicate
        ? (crate.category === 'hat' ? (crateType.endsWith('_premium') ? 500 : 300) : (crateType.endsWith('_premium') ? 350 : 150))
        : 0;
      const nextCoins = current.coins - crate.cost + duplicateRefund;
      const updateResponse = await fetch(`${supabaseUrl}/rest/v1/player_profiles?id=eq.${encodeURIComponent(account.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: supabaseServiceRoleKey,
          Authorization: `Bearer ${supabaseServiceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({ coins: nextCoins, owned_title_colours: nextColours, owned_subtitles: nextSubtitles, owned_hats: nextHats }),
      });
      if (!updateResponse.ok) throw new Error(await updateResponse.text());
      sendHttp(response, 200, {
        coins: nextCoins,
		crate_type: crateType,
		cost: crate.cost,
        result: item ? { ...item, status: duplicate ? 'duplicate' : 'item', refund: duplicateRefund } : { status: 'empty' },
        owned_title_colours: nextColours,
        owned_subtitles: nextSubtitles,
        owned_hats: nextHats,
      });
    } catch (error) {
      console.error('Could not open loot box:', error.message || error);
      sendHttp(response, 503, { message: 'COULD NOT OPEN THE CRATE. TRY AGAIN SOON.' });
    }
    return;
  }
  if (request.method === 'POST' && path === '/developer/coins') {
    const authorization = String(request.headers.authorization || '');
    const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const account = await verifyAccessToken(accessToken);
    if (!account) {
      sendHttp(response, 401, { message: 'ACCOUNT SESSION EXPIRED' });
      return;
    }
    // This check happens on the server, so editing the game files cannot give
    // another player coins. The approved email must also own The creator name.
    if (!account.isDeveloper || account.displayName.toLowerCase() !== 'the creator') {
      sendHttp(response, 403, { message: 'CREATOR ACCESS REQUIRED' });
      return;
    }
    try {
      const payload = await readRequestJson(request);
      const amount = Math.floor(Number(payload.amount || 0));
      if (!Number.isFinite(amount) || amount < 1 || amount > 100000000) {
        sendHttp(response, 400, { message: 'ENTER AN AMOUNT FROM 1 TO 100,000,000' });
        return;
      }
      const profile = await getPlayerProfile(account.id);
      if (!profile) throw new Error('PROFILE NOT FOUND');
      const current = playerProfilePayload(profile);
      const nextCoins = Math.min(2000000000, current.coins + amount);
      const updateResponse = await fetch(`${supabaseUrl}/rest/v1/player_profiles?id=eq.${encodeURIComponent(account.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: supabaseServiceRoleKey,
          Authorization: `Bearer ${supabaseServiceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({ coins: nextCoins }),
      });
      if (!updateResponse.ok) throw new Error(await updateResponse.text());
      sendHttp(response, 200, { ...current, coins: nextCoins, added_coins: amount });
    } catch (error) {
      console.error('Could not add creator coins:', error.message || error);
      sendHttp(response, 503, { message: 'COULD NOT ADD COINS. TRY AGAIN SOON.' });
    }
    return;
  }
  if (request.method === 'POST' && path === '/developer/grant-coins') {
    const authorization = String(request.headers.authorization || '');
    const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const account = await verifyAccessToken(accessToken);
    if (!account) {
      sendHttp(response, 401, { message: 'ACCOUNT SESSION EXPIRED' });
      return;
    }
    // Never trust the game client with creator permissions. This is checked
    // against the verified Supabase account before another profile is changed.
    if (!account.isDeveloper || account.displayName.toLowerCase() !== 'the creator') {
      sendHttp(response, 403, { message: 'CREATOR ACCESS REQUIRED' });
      return;
    }
    try {
      const payload = await readRequestJson(request);
      const targetName = validateDisplayName(payload.display_name);
      const amount = Math.floor(Number(payload.amount || 0));
      if (targetName.error) {
        sendHttp(response, 400, { message: 'ENTER THE PLAYER\'S EXACT DISPLAY NAME' });
        return;
      }
      if (!Number.isFinite(amount) || amount < 1 || amount > 100000000) {
        sendHttp(response, 400, { message: 'ENTER AN AMOUNT FROM 1 TO 100,000,000' });
        return;
      }
      const targetResponse = await fetch(
        `${supabaseUrl}/rest/v1/player_profiles?select=id,display_name,coins&display_name_key=eq.${encodeURIComponent(targetName.displayNameKey)}&limit=1`,
        { headers: { apikey: supabaseServiceRoleKey, Authorization: `Bearer ${supabaseServiceRoleKey}` } },
      );
      if (!targetResponse.ok) throw new Error(await targetResponse.text());
      const targets = await targetResponse.json();
      const target = Array.isArray(targets) ? targets[0] : null;
      if (!target?.id) {
        sendHttp(response, 404, { message: 'PLAYER NOT FOUND — CHECK THEIR DISPLAY NAME' });
        return;
      }
      const currentCoins = Math.max(0, Number(target.coins || 0));
      const nextCoins = Math.min(2000000000, currentCoins + amount);
      const updateResponse = await fetch(`${supabaseUrl}/rest/v1/player_profiles?id=eq.${encodeURIComponent(target.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: supabaseServiceRoleKey,
          Authorization: `Bearer ${supabaseServiceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({ coins: nextCoins }),
      });
      if (!updateResponse.ok) throw new Error(await updateResponse.text());
      sendHttp(response, 200, {
        target_display_name: String(target.display_name),
        added_coins: amount,
        target_coins: nextCoins,
      });
    } catch (error) {
      console.error('Could not grant coins to player:', error.message || error);
      sendHttp(response, 503, { message: 'COULD NOT GIVE COINS. TRY AGAIN SOON.' });
    }
    return;
  }
  if (request.method === 'POST' && path === '/developer/cosmetics') {
    const authorization = String(request.headers.authorization || '');
    const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const account = await verifyAccessToken(accessToken);
    if (!account) {
      sendHttp(response, 401, { message: 'ACCOUNT SESSION EXPIRED' });
      return;
    }
    // Kept server-side: only the approved The creator account can alter a
    // collection outside the normal crate system.
    if (!account.isDeveloper || account.displayName.toLowerCase() !== 'the creator') {
      sendHttp(response, 403, { message: 'CREATOR ACCESS REQUIRED' });
      return;
    }
    try {
      const payload = await readRequestJson(request);
      const operation = String(payload.operation || '');
      const profile = await getPlayerProfile(account.id);
      if (!profile) throw new Error('PROFILE NOT FOUND');
      const current = playerProfilePayload(profile);
      let update = {};
      if (operation === 'unlock_all') {
        update = {
          owned_title_colours: allCosmeticIds.colours,
          owned_subtitles: allCosmeticIds.subtitles,
          owned_hats: hatCatalog.map((item) => item.id),
        };
      } else if (operation === 'reset_collection') {
        update = {
          owned_title_colours: [],
          owned_subtitles: [],
          owned_hats: [],
          equipped_hat: '',
          equipped_title_colour: 'classic',
          equipped_subtitle: '',
        };
      } else {
        sendHttp(response, 400, { message: 'UNKNOWN CREATOR COLLECTION ACTION' });
        return;
      }
      const updateResponse = await fetch(`${supabaseUrl}/rest/v1/player_profiles?id=eq.${encodeURIComponent(account.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: supabaseServiceRoleKey,
          Authorization: `Bearer ${supabaseServiceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(update),
      });
      if (!updateResponse.ok) throw new Error(await updateResponse.text());
      sendHttp(response, 200, { ...current, ...update, collection_action: operation });
    } catch (error) {
      console.error('Could not update creator collection:', error.message || error);
      sendHttp(response, 503, { message: 'COULD NOT UPDATE CREATOR COLLECTION. TRY AGAIN SOON.' });
    }
    return;
  }
  if (request.method === 'POST' && path === '/equip-cosmetic') {
    const authorization = String(request.headers.authorization || '');
    const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const account = await verifyAccessToken(accessToken);
    if (!account) {
      sendHttp(response, 401, { message: 'ACCOUNT SESSION EXPIRED' });
      return;
    }
    try {
      const payload = await readRequestJson(request);
      const category = String(payload.category || '');
      const cosmeticId = String(payload.id || '');
      const profile = await getPlayerProfile(account.id);
      if (!profile) throw new Error('PROFILE NOT FOUND');
      const current = playerProfilePayload(profile);
      const canEquipColour = category === 'colour' && (cosmeticId === 'classic' || current.owned_title_colours.includes(cosmeticId));
      const canEquipSubtitle = category === 'subtitle' && (cosmeticId === '' || current.owned_subtitles.includes(cosmeticId));
      const canEquipHat = category === 'hat' && (cosmeticId === '' || (current.owned_hats.includes(cosmeticId) && hatCatalog.some((item) => item.id === cosmeticId)));
      if (!canEquipColour && !canEquipSubtitle && !canEquipHat) {
        sendHttp(response, 400, { message: 'YOU DO NOT OWN THAT COSMETIC' });
        return;
      }
      const update = category === 'colour'
        ? { equipped_title_colour: cosmeticId }
        : (category === 'subtitle' ? { equipped_subtitle: cosmeticId } : { equipped_hat: cosmeticId });
      const updateResponse = await fetch(`${supabaseUrl}/rest/v1/player_profiles?id=eq.${encodeURIComponent(account.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: supabaseServiceRoleKey,
          Authorization: `Bearer ${supabaseServiceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(update),
      });
      if (!updateResponse.ok) throw new Error(await updateResponse.text());
      sendHttp(response, 200, { ...current, ...update });
    } catch (error) {
      console.error('Could not equip cosmetic:', error.message || error);
      sendHttp(response, 503, { message: 'COULD NOT EQUIP COSMETIC. TRY AGAIN SOON.' });
    }
    return;
  }
  if (request.method === 'GET' && path === '/leaderboard') {
    if (!supabaseServiceRoleKey) {
      sendHttp(response, 503, { message: 'LEADERBOARD IS BEING CONFIGURED. TRY AGAIN SOON.' });
      return;
    }
    try {
      const leaderboardResponse = await fetch(
        `${supabaseUrl}/rest/v1/player_profiles?select=display_name,online_wins,online_losses,coins&online_wins=gt.0&order=online_wins.desc,online_losses.asc,display_name.asc&limit=50`,
        { headers: { apikey: supabaseServiceRoleKey, Authorization: `Bearer ${supabaseServiceRoleKey}` } },
      );
      if (!leaderboardResponse.ok) throw new Error(await leaderboardResponse.text());
      const entries = await leaderboardResponse.json();
      sendHttp(response, 200, { entries: Array.isArray(entries) ? entries : [] });
    } catch (error) {
      console.error('Could not load leaderboard:', error.message || error);
      sendHttp(response, 503, { message: 'LEADERBOARD IS UNAVAILABLE. TRY AGAIN SOON.' });
    }
    return;
  }
  sendHttp(response, 200, { status: 'ok', rooms: rooms.size });
});

const websocketServer = new WebSocketServer({ server });

websocketServer.on('connection', (socket) => {
  socket.roomCode = null;
  socket.account = null;

  socket.on('message', async (rawMessage) => {
    let message;
    try {
      message = JSON.parse(rawMessage.toString());
    } catch {
      send(socket, { type: 'room_error', message: 'INVALID SERVER MESSAGE' });
      return;
    }

    if (message.type === 'authenticate') {
      const account = await verifyAccessToken(message.access_token);
      if (!account) {
        send(socket, { type: 'auth_error', message: 'ACCOUNT SESSION EXPIRED' });
        return;
      }
      socket.account = account;
      send(socket, {
        type: 'authenticated',
        account: {
          id: account.id,
          display_name: account.displayName,
          coins: account.coins,
          equipped_title_colour: account.equippedTitleColour,
          equipped_subtitle: account.equippedSubtitle,
          equipped_hat: account.equippedHat,
          is_developer: account.isDeveloper,
        },
      });
      return;
    }

    if (!socket.account) {
      send(socket, { type: 'auth_error', message: 'SIGN IN REQUIRED' });
      return;
    }

    if (message.type === 'create_room') {
      leaveRoom(socket);
      const roomCode = makeRoomCode();
      rooms.set(roomCode, { host: socket, guest: null, arenaId: 'classic', syncId: 0, syncChecks: new Map(), matchLive: false, resultRecorded: false, resultReports: new Map() });
      socket.roomCode = roomCode;
      send(socket, { type: 'room_created', room_code: roomCode, arena_id: 'classic' });
      return;
    }

    if (message.type === 'join_room') {
      const roomCode = String(message.room_code || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room || !room.host || room.host.readyState !== room.host.OPEN) {
        send(socket, { type: 'room_error', message: 'ROOM NOT FOUND' });
        return;
      }
      if (room.host === socket || room.host.account?.id === socket.account.id) {
        send(socket, { type: 'room_error', message: 'YOU CANNOT JOIN YOUR OWN ROOM' });
        return;
      }
      if (room.guest) {
        send(socket, { type: 'room_error', message: 'ROOM IS FULL' });
        return;
      }
      leaveRoom(socket);
      room.guest = socket;
      socket.roomCode = roomCode;
      const players = roomPlayers(room);
      const cosmetics = roomCosmetics(room);
      // Both players first enter a room lobby. The host explicitly starts the
      // match after they have had a chance to chat and view the arena slot.
      send(room.host, { type: 'room_ready', room_code: roomCode, seat: 'PLAYER 1', players, cosmetics, arena_id: room.arenaId || 'classic' });
      send(socket, { type: 'room_ready', room_code: roomCode, seat: 'PLAYER 2', players, cosmetics, arena_id: room.arenaId || 'classic' });
      return;
    }

    if (message.type === 'select_arena' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      if (!room || room.host !== socket) {
        send(socket, { type: 'room_error', message: 'ONLY THE HOST CAN CHOOSE THE ARENA' });
        return;
      }
      if (room.matchLive) {
        send(socket, { type: 'room_error', message: 'ARENA CANNOT CHANGE DURING A MATCH' });
        return;
      }
      const arenaId = String(message.arena_id || '').trim().toLowerCase();
      if (!arenaIds.has(arenaId)) {
        send(socket, { type: 'room_error', message: 'UNKNOWN ARENA' });
        return;
      }
      room.arenaId = arenaId;
      sendToRoom(room, { type: 'arena_selected', arena_id: arenaId });
      return;
    }

    if (message.type === 'start_match' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      if (!room || !room.host || !room.guest) {
        send(socket, { type: 'room_error', message: 'WAITING FOR AN OPPONENT' });
        return;
      }
      if (room.host !== socket) {
        send(socket, { type: 'room_error', message: 'ONLY THE HOST CAN START THE MATCH' });
        return;
      }
      room.matchState = createInitialMatchState();
      room.rematchVotes = new Set();
      room.forcedNextRoll = 0;
      room.syncId = 0;
      room.syncChecks = new Map();
      room.matchLive = false;
      room.resultRecorded = false;
      room.resultReports = new Map();
      const players = roomPlayers(room);
      const cosmetics = roomCosmetics(room);
      send(room.host, { type: 'match_start', room_code: socket.roomCode, seat: 'PLAYER 1', state: room.matchState, players, cosmetics, arena_id: room.arenaId || 'classic' });
      send(room.guest, { type: 'match_start', room_code: socket.roomCode, seat: 'PLAYER 2', state: room.matchState, players, cosmetics, arena_id: room.arenaId || 'classic' });
      return;
    }

    // This makes the in-game quit button immediately count as leaving. The
    // close handler below remains as a backup for closing a tab or app.
    if (message.type === 'leave_room') {
      leaveRoom(socket);
      return;
    }

    if (message.type === 'match_live' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      if (room && room.host && room.guest && !room.resultRecorded) room.matchLive = true;
      return;
    }

    if (message.type === 'match_finished' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      const seat = room && (room.host === socket ? 'PLAYER 1' : room.guest === socket ? 'PLAYER 2' : '');
      const winnerSeat = String(message.winner_seat || '');
      if (!room || !room.host || !room.guest || !seat || !room.matchLive || room.resultRecorded || !['PLAYER 1', 'PLAYER 2'].includes(winnerSeat)) return;
      if (!room.resultReports) room.resultReports = new Map();
      room.resultReports.set(seat, winnerSeat);
      if (room.resultReports.size < 2) return;
      const hostWinner = room.resultReports.get('PLAYER 1');
      const guestWinner = room.resultReports.get('PLAYER 2');
      if (hostWinner !== guestWinner) {
        room.resultReports = new Map();
        sendToRoom(room, { type: 'match_result_error' });
        return;
      }
      await recordOnlineMatch(room, hostWinner, 'knockout');
      return;
    }

    if (message.type === 'chat_message' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      if (!room || !room.host || !room.guest) return;
      const text = String(message.text || '').trim().replace(/\s+/g, ' ');
      if (!text || text.length > 180) return;
      const seat = room.host === socket ? 'PLAYER 1' : room.guest === socket ? 'PLAYER 2' : '';
      if (!seat) return;
      sendToRoom(room, {
        type: 'chat_message',
        seat,
        sender: socket.account.displayName,
        text,
      });
      return;
    }

    if (message.type === 'request_rematch' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      if (!room || !room.host || !room.guest) return;
      const seat = room.host === socket ? 'PLAYER 1' : room.guest === socket ? 'PLAYER 2' : '';
      if (!seat) return;
      if (!room.rematchVotes) room.rematchVotes = new Set();
      room.rematchVotes.add(seat);
      if (room.rematchVotes.size < 2) {
        sendToRoom(room, { type: 'rematch_status', requested_by: seat });
        return;
      }
      room.rematchVotes.clear();
      room.matchState = createInitialMatchState();
      room.forcedNextRoll = 0;
      room.syncId = 0;
      room.syncChecks = new Map();
      room.matchLive = false;
      room.resultRecorded = false;
      room.resultReports = new Map();
      const players = roomPlayers(room);
      const cosmetics = roomCosmetics(room);
      send(room.host, { type: 'match_start', room_code: socket.roomCode, seat: 'PLAYER 1', state: room.matchState, players, cosmetics, arena_id: room.arenaId || 'classic' });
      send(room.guest, { type: 'match_start', room_code: socket.roomCode, seat: 'PLAYER 2', state: room.matchState, players, cosmetics, arena_id: room.arenaId || 'classic' });
      return;
    }

    if (message.type === 'sync_check' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      const seat = room && (room.host === socket ? 'PLAYER 1' : room.guest === socket ? 'PLAYER 2' : '');
      const syncId = Number(message.sync_id);
      const checksum = String(message.checksum || '');
      if (!room || !room.host || !room.guest || !seat || syncId !== room.syncId || !checksum) return;
      room.syncChecks.set(seat, {
        checksum,
        snapshot: message.snapshot && typeof message.snapshot === 'object' ? message.snapshot : null,
      });
      if (room.syncChecks.size < 2) return;
      const hostCheck = room.syncChecks.get('PLAYER 1');
      const guestCheck = room.syncChecks.get('PLAYER 2');
      if (hostCheck.checksum === guestCheck.checksum) {
        sendToRoom(room, { type: 'sync_resolved', sync_id: syncId });
      } else {
        const details = describeSyncDifferences(hostCheck.snapshot, guestCheck.snapshot);
        room.syncChecks = new Map();
        room.syncDetails = details;
        send(room.host, { type: 'sync_request_snapshot', sync_id: syncId, details });
        send(room.guest, { type: 'sync_waiting_for_snapshot', sync_id: syncId, details });
      }
      return;
    }

    if (message.type === 'sync_snapshot' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      const syncId = Number(message.sync_id);
      if (!room || room.host !== socket || !room.guest || syncId !== room.syncId || typeof message.snapshot !== 'object' || message.snapshot === null) return;
      room.syncChecks = new Map();
      sendToRoom(room, { type: 'sync_snapshot', sync_id: syncId, snapshot: message.snapshot, details: room.syncDetails || [] });
      return;
    }

    if (message.type === 'game_action' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      const opponent = room && (room.host === socket ? room.guest : room.host);
      const seat = room && (room.host === socket ? 'PLAYER 1' : 'PLAYER 2');

      // Debug commands are server-authorized. A browser cannot give itself
      // developer powers because the server checks the verified account.
      if (room && message.action && message.action.type === 'debug_action') {
        if (!socket.account?.isDeveloper) return;
        const debugName = String(message.action.name || '');
        if (!['force_roll', 'set_one_hp', 'skip_turn', 'start_knockout', 'knockout_card'].includes(debugName)) return;
        const resolvedAction = { ...message.action, requested_by: seat };
        if (debugName === 'force_roll') {
          const value = Number(message.action.value);
          if (!Number.isInteger(value) || value < 1 || value > 20) return;
          room.forcedNextRoll = value;
          resolvedAction.value = value;
        }
        if (debugName === 'knockout_card') {
          const position = Number(message.action.position);
          const team = String(message.action.team || '');
          if (!Number.isInteger(position) || position < 1 || position > 4 || !['PLAYER 1', 'PLAYER 2'].includes(team)) return;
          resolvedAction.position = position;
          resolvedAction.team = team;
        }
        const syncId = startSync(room);
        sendToRoom(room, { type: 'debug_action', action: resolvedAction, sync_id: syncId });
        return;
      }

      // The server chooses dice results, then sends that same result to both
      // players. Neither client gets to decide its own roll.
      if (room && message.action && message.action.type === 'roll_request') {
        if (message.action.team !== seat) return;
        const rollResult = {
          type: 'roll_result',
          roller: seat,
          value: room.forcedNextRoll || (Math.floor(Math.random() * 20) + 1),
          sync_id: startSync(room),
        };
        room.forcedNextRoll = 0;
        send(room.host, rollResult);
        if (room.guest) send(room.guest, rollResult);
        return;
      }

      // A normal attack can trigger chance-based card effects. Give both game
      // clients one shared seed before they resolve those effects locally.
      if (room && message.action && message.action.type === 'normal_attack') {
        if (message.action.team !== seat) return;
        const resolvedAction = {
          ...message.action,
          seed: Math.floor(Math.random() * 2147483646) + 1,
        };
        sendResolvedAction(room, resolvedAction);
        return;
      }

      // Weak and strong abilities can have chance-based effects too. Send one
      // shared seed to both boards before either client resolves the ability.
      if (room && message.action && message.action.type === 'ability_action') {
        if (message.action.team !== seat) return;
        if (!['WEAK ABILITY', 'STRONG ABILITY'].includes(message.action.ability)) return;
        const resolvedAction = {
          ...message.action,
          seed: Math.floor(Math.random() * 2147483646) + 1,
        };
        sendResolvedAction(room, resolvedAction);
        return;
      }

      if (room && message.action && message.action.type === 'ability_option') {
        if (message.action.team !== seat) return;
        const resolvedAction = {
          ...message.action,
          seed: Math.floor(Math.random() * 2147483646) + 1,
        };
        sendResolvedAction(room, resolvedAction);
        return;
      }

      // Buff cards can directly change stats, start a dice roll, or open a
      // follow-up choice. Both clients receive one shared seed before the
      // card effect starts so chance-based buff effects stay identical.
      if (room && message.action && message.action.type === 'buff_action') {
        if (message.action.team !== seat) return;
        const buffIndex = Number(message.action.buff_index);
        if (!Number.isInteger(buffIndex) || buffIndex < 0 || buffIndex > 3) return;
        const resolvedAction = {
          ...message.action,
          seed: Math.floor(Math.random() * 2147483646) + 1,
        };
        sendResolvedAction(room, resolvedAction);
        return;
      }

      // Setup changes are already sent as a complete board arrangement. They
      // happen repeatedly while cards are dragged, so they must not pause the
      // match-state checker before a match has actually started.
      if (room && message.action && message.action.type === 'setup_state') {
        if (opponent) send(opponent, { type: 'opponent_action', action: message.action });
        return;
      }

      if (room && seat) {
        const syncId = startSync(room);
        if (opponent) send(opponent, { type: 'opponent_action', action: message.action, sync_id: syncId });
        send(socket, { type: 'sync_trigger', sync_id: syncId });
      }
    }
  });

  socket.on('close', () => leaveRoom(socket));
});

server.listen(port, () => {
  console.log(`Coombe Wood room server running on ws://127.0.0.1:${port}`);
});
