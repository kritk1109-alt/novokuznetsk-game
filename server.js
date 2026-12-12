const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const rooms = new Map();

// Очистка старых комнат раз в 5 минут
setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
        if (now - room.updatedAt > 10 * 60 * 1000) rooms.delete(code);
    }
}, 60 * 1000);

function readBody(req) {
    return new Promise((resolve) => {
        let data = '';
        req.on('data', chunk => { data += chunk; });
        req.on('end', () => {
            try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); }
        });
    });
}

function sendJson(res, status, obj) {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
    const url = req.url.split('?')[0];

    // API для сетевой игры по обычному HTTPS (без WebSocket)
    if (url === '/api/create' && req.method === 'POST') {
        let code;
        do { code = Math.floor(1000 + Math.random() * 9000).toString(); } while (rooms.has(code));
        rooms.set(code, {
            updatedAt: Date.now(),
            guestJoined: false,
            started: false,
            paused: false,
            gameover: null,
            guestInput: { mx: 0, my: 0 },
            worldState: null
        });
        return sendJson(res, 200, { ok: true, code });
    }

    if (url === '/api/join' && req.method === 'POST') {
        const body = await readBody(req);
        const code = String(body.code || '').trim();
        const room = rooms.get(code);
        if (!room) return sendJson(res, 404, { ok: false, message: 'Комната не найдена. Проверь код!' });
        room.guestJoined = true;
        room.updatedAt = Date.now();
        return sendJson(res, 200, { ok: true, code });
    }

    if (url === '/api/host-sync' && req.method === 'POST') {
        const body = await readBody(req);
        const room = rooms.get(String(body.code || ''));
        if (!room) return sendJson(res, 404, { ok: false });
        room.updatedAt = Date.now();
        if (body.started !== undefined) room.started = body.started;
        if (body.paused !== undefined) room.paused = body.paused;
        if (body.gameover !== undefined) room.gameover = body.gameover;
        if (body.state) room.worldState = body.state;
        return sendJson(res, 200, {
            ok: true,
            guestJoined: room.guestJoined,
            guestInput: room.guestInput
        });
    }

    if (url === '/api/guest-sync' && req.method === 'POST') {
        const body = await readBody(req);
        const room = rooms.get(String(body.code || ''));
        if (!room) return sendJson(res, 404, { ok: false });
        room.updatedAt = Date.now();
        if (body.input) room.guestInput = body.input;
        return sendJson(res, 200, {
            ok: true,
            started: room.started,
            paused: room.paused,
            gameover: room.gameover,
            state: room.worldState
        });
    }

    // Отдача страницы игры index.html
    const filePath = path.join(__dirname, 'index.html');
    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('index.html не найден');
            return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(content);
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log('HTTP-сервер Новокузнецка запущен на порту ' + PORT);
});
