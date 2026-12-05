const http = require('http');
const { WebSocketServer } = require('ws');

const port = Number(process.env.PORT || 8080);
const supabaseUrl = 'https://wxrasylifwaligmchoko.supabase.co';
const supabasePublishableKey = 'sb_publishable_xtYRd8LUgrsC5mDYAtSvlA_8bkh3c6_';
const rooms = new Map();
const roomCharacters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const characterIds = [
  'nicolas', 'jacob', 'tobias', 'rufus', 'vedant', 'kesavan', 'enes', 'zain',
  'elizabeth', 'hetty', 'katie', 'lucas', 'joshua', 'ronnie', 'suhaib', 'lorenzo',
  'hunter', 'jayden', 'daniel', 'blaik', 'jared', 'lapyan', 'hamid', 'rico', 'mr_gosling',
];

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

async function verifyAccessToken(accessToken) {
  if (typeof accessToken !== 'string' || !accessToken) return null;
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabasePublishableKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!response.ok) return null;
    const user = await response.json();
    const displayName = String(
      user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'Player',
    ).trim().slice(0, 18);
    return { id: String(user.id), displayName: displayName || 'Player' };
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

function leaveRoom(socket) {
  if (!socket.roomCode) return;
  const room = rooms.get(socket.roomCode);
  if (!room) return;

  const opponent = room.host === socket ? room.guest : room.host;
  if (opponent) send(opponent, { type: 'opponent_left' });

  if (room.host === socket || !room.host || room.host.readyState !== room.host.OPEN) {
    rooms.delete(socket.roomCode);
  } else {
    room.guest = null;
  }
  socket.roomCode = null;
}

const server = http.createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ status: 'ok', rooms: rooms.size }));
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
        account: { id: account.id, display_name: account.displayName },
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
      rooms.set(roomCode, { host: socket, guest: null });
      socket.roomCode = roomCode;
      send(socket, { type: 'room_created', room_code: roomCode });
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
      room.matchState = createInitialMatchState();
      const players = {
        'PLAYER 1': room.host.account?.displayName || 'Player 1',
        'PLAYER 2': socket.account?.displayName || 'Player 2',
      };
      send(room.host, { type: 'match_start', room_code: roomCode, seat: 'PLAYER 1', state: room.matchState, players });
      send(socket, { type: 'match_start', room_code: roomCode, seat: 'PLAYER 2', state: room.matchState, players });
      return;
    }

    // This makes the in-game quit button immediately count as leaving. The
    // close handler below remains as a backup for closing a tab or app.
    if (message.type === 'leave_room') {
      leaveRoom(socket);
      return;
    }

    if (message.type === 'game_action' && socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      const opponent = room && (room.host === socket ? room.guest : room.host);
      const seat = room && (room.host === socket ? 'PLAYER 1' : 'PLAYER 2');

      // The server chooses dice results, then sends that same result to both
      // players. Neither client gets to decide its own roll.
      if (room && message.action && message.action.type === 'roll_request') {
        if (message.action.team !== seat) return;
        const rollResult = {
          type: 'roll_result',
          roller: seat,
          value: Math.floor(Math.random() * 20) + 1,
        };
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
        send(room.host, { type: 'opponent_action', action: resolvedAction });
        if (room.guest) send(room.guest, { type: 'opponent_action', action: resolvedAction });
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
        send(room.host, { type: 'opponent_action', action: resolvedAction });
        if (room.guest) send(room.guest, { type: 'opponent_action', action: resolvedAction });
        return;
      }

      if (room && message.action && message.action.type === 'ability_option') {
        if (message.action.team !== seat) return;
        const resolvedAction = {
          ...message.action,
          seed: Math.floor(Math.random() * 2147483646) + 1,
        };
        send(room.host, { type: 'opponent_action', action: resolvedAction });
        if (room.guest) send(room.guest, { type: 'opponent_action', action: resolvedAction });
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
        send(room.host, { type: 'opponent_action', action: resolvedAction });
        if (room.guest) send(room.guest, { type: 'opponent_action', action: resolvedAction });
        return;
      }

      if (opponent) send(opponent, { type: 'opponent_action', action: message.action });
    }
  });

  socket.on('close', () => leaveRoom(socket));
});

server.listen(port, () => {
  console.log(`Coombe Wood room server running on ws://127.0.0.1:${port}`);
});
