const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static('public'));

const MAP = 2000;
const SPEED = 220;
const BULLET_SPEED = 700;
const MAX_PLAYERS = 4;

let players = {};
let bullets = [];
let zone = { x: MAP / 2, y: MAP / 2, r: MAP * 0.7 };
let state = 'lobby';

function resetGame() {
  bullets = [];
  zone = { x: MAP / 2, y: MAP / 2, r: MAP * 0.7 };
  let i = 0;
  for (const id in players) {
    const p = players[id];
    const a = (i / MAX_PLAYERS) * Math.PI * 2;
    p.x = MAP / 2 + Math.cos(a) * 700;
    p.y = MAP / 2 + Math.sin(a) * 700;
    p.hp = 100;
    p.alive = true;
    p.dx = 0; p.dy = 0;
    i++;
  }
  state = 'playing';
}

io.on('connection', (socket) => {
  if (Object.keys(players).length >= MAX_PLAYERS) {
    socket.emit('full');
    socket.disconnect();
    return;
  }
  players[socket.id] = {
    id: socket.id, name: 'खिलाड़ी' + Math.floor(Math.random() * 90 + 10),
    x: MAP / 2, y: MAP / 2, hp: 100, alive: false,
    dx: 0, dy: 0, aim: 0, lastShot: 0
  };
  socket.emit('hello', { id: socket.id, map: MAP });

  socket.on('name', (n) => {
    if (players[socket.id]) players[socket.id].name = String(n).slice(0, 12);
  });
  socket.on('start', () => {
    if (state !== 'playing' && Object.keys(players).length >= 2) resetGame();
  });
  socket.on('move', (m) => {
    const p = players[socket.id];
    if (!p) return;
    p.dx = Math.max(-1, Math.min(1, m.dx || 0));
    p.dy = Math.max(-1, Math.min(1, m.dy || 0));
  });
  socket.on('shoot', (a) => {
    const p = players[socket.id];
    if (!p || !p.alive || state !== 'playing') return;
    const now = Date.now();
    if (now - p.lastShot < 300) return;
    p.lastShot = now;
    bullets.push({
      x: p.x, y: p.y, owner: p.id,
      vx: Math.cos(a) * BULLET_SPEED, vy: Math.sin(a) * BULLET_SPEED,
      life: 1.2
    });
  });
  socket.on('disconnect', () => {
    delete players[socket.id];
  });
});

const DT = 1 / 30;
setInterval(() => {
  if (state === 'playing') {
    for (const id in players) {
      const p = players[id];
      if (!p.alive) continue;
      const len = Math.hypot(p.dx, p.dy) || 1;
      p.x += (p.dx / Math.max(1, len)) * SPEED * DT;
      p.y += (p.dy / Math.max(1, len)) * SPEED * DT;
      p.x = Math.max(0, Math.min(MAP, p.x));
      p.y = Math.max(0, Math.min(MAP, p.y));
      if (Math.hypot(p.x - zone.x, p.y - zone.y) > zone.r) {
        p.hp -= 8 * DT;
      }
    }
    for (const b of bullets) {
      b.x += b.vx * DT; b.y += b.vy * DT; b.life -= DT;
      for (const id in players) {
        const p = players[id];
        if (!p.alive || id === b.owner) continue;
        if (Math.hypot(p.x - b.x, p.y - b.y) < 18) {
          p.hp -= 20; b.life = 0;
        }
      }
    }
    bullets = bullets.filter(b => b.life > 0);
    zone.r = Math.max(120, zone.r - 12 * DT);
    for (const id in players) {
      if (players[id].alive && players[id].hp <= 0) players[id].alive = false;
    }
    const alive = Object.values(players).filter(p => p.alive);
    if (alive.length <= 1) {
      io.emit('over', alive[0] ? alive[0].name : 'कोई नहीं');
      state = 'lobby';
    }
  }
  io.emit('state', { state, zone, players, bullets });
}, 1000 / 30);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('गेम चालू: पोर्ट ' + PORT));
