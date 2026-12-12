const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;

// HTTP-сервер отдаёт файл index.html при открытии ссылки в браузере
const server = http.createServer((req, res) => {
    const filePath = path.join(__dirname, 'index.html');
    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Файл index.html пока не добавлен в папку!');
            return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(content);
    });
});

// WebSocket-сервер для обмена данными между Алисой и Сеней
const wss = new WebSocketServer({ server });
const rooms = new Map(); // код_комнаты -> { host: ws, guest: ws }

function generateRoomCode() {
    let code;
    do {
        code = Math.floor(1000 + Math.random() * 9000).toString();
    } while (rooms.has(code));
    return code;
}

wss.on('connection', (ws) => {
    ws.roomCode = null;
    ws.role = null;

    ws.on('message', (raw) => {
        let msg;
        try {
            msg = JSON.parse(raw.toString());
        } catch (e) {
            return;
        }

        // Игрок 1 (Алиса) создаёт комнату
        if (msg.type === 'create_room') {
            const code = generateRoomCode();
            rooms.set(code, { host: ws, guest: null });
            ws.roomCode = code;
            ws.role = 'host';
            ws.send(JSON.stringify({ type: 'room_created', code }));
            return;
        }

        // Игрок 2 (Сеня) подключается по коду комнаты
        if (msg.type === 'join_room') {
            const code = String(msg.code || '').trim();
            const room = rooms.get(code);
            if (!room) {
                ws.send(JSON.stringify({ type: 'error', message: 'Комната не найдена. Проверь 4-значный код!' }));
                return;
            }
            if (room.guest && room.guest.readyState === 1) {
                ws.send(JSON.stringify({ type: 'error', message: 'В этой комнате уже есть второй игрок!' }));
                return;
            }
            room.guest = ws;
            ws.roomCode = code;
            ws.role = 'guest';

            ws.send(JSON.stringify({ type: 'joined_room', code }));
            if (room.host && room.host.readyState === 1) {
                room.host.send(JSON.stringify({ type: 'guest_joined' }));
            }
            return;
        }

        // Пересылка игрового состояния и управления между Алисой и Сеней
        const room = rooms.get(ws.roomCode);
        if (!room) return;

        if (ws.role === 'host' && room.guest && room.guest.readyState === 1) {
            room.guest.send(raw.toString());
        } else if (ws.role === 'guest' && room.host && room.host.readyState === 1) {
            room.host.send(raw.toString());
        }
    });

    ws.on('close', () => {
        if (!ws.roomCode) return;
        const room = rooms.get(ws.roomCode);
        if (!room) return;

        if (ws.role === 'host') {
            if (room.guest && room.guest.readyState === 1) {
                room.guest.send(JSON.stringify({ type: 'peer_left', message: 'Алиса покинула игру' }));
            }
            rooms.delete(ws.roomCode);
        } else if (ws.role === 'guest') {
            room.guest = null;
            if (room.host && room.host.readyState === 1) {
                room.host.send(JSON.stringify({ type: 'peer_left', message: 'Сеня отключился' }));
            }
        }
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Сервер Новокузнецка запущен на порту ${PORT}`);
});
