require('dotenv').config();

const express = require('express');
const { spawn, exec } = require('child_process');
const path = require('path');
const os = require('os');
const net = require('net');

const app = express();
const PORT = process.env.PORT_PANEL || 5000;

const servicios = {
    clientes: { processo: null, activo: false, nombre: 'Arena Clientes', puerto: process.env.PORT_CLIENTES || 3000 },
    operadores: { processo: null, activo: false, nombre: 'Arena Operadores', puerto: process.env.PORT_OPERADORES || 4000 }
};

function getLocalIP() {
    for (const ifaces of Object.values(os.networkInterfaces())) {
        for (const i of ifaces) {
            if (i.family === 'IPv4' && !i.internal) return i.address;
        }
    }
    return '127.0.0.1';
}

function isPortFree(port) {
    return new Promise(function(resolve) {
        const server = net.createServer();
        server.once('error', function() { resolve(false); });
        server.once('listening', function() { server.close(function() { resolve(true); }); });
        server.listen(port);
    });
}

function iniciar(key) {
    const s = servicios[key];
    if (s.activo) return Promise.resolve({ ok: true, msg: 'Ya esta activo' });
    const script = path.join(__dirname, 'app_' + key + '.js');
    return isPortFree(s.puerto).then(function(libre) {
        if (!libre) return { ok: false, msg: 'Puerto ' + s.puerto + ' ocupado' };
        const child = spawn('node', [script], { stdio: 'ignore', detached: false });
        s.processo = child;
        s.activo = true;
        child.on('exit', function() { s.activo = false; s.processo = null; });
        child.on('error', function() { s.activo = false; s.processo = null; });
        return { ok: true, msg: s.nombre + ' encendido' };
    });
}

function detener(key) {
    const s = servicios[key];
    if (!s.activo || !s.processo) { s.activo = false; return { ok: true, msg: 'Ya apagado' }; }
    try {
        if (process.platform === 'win32') exec('taskkill /PID ' + s.processo.pid + ' /T /F', function() {});
        else s.processo.kill('SIGTERM');
    } catch(e) {}
    s.processo = null;
    s.activo = false;
    return { ok: true, msg: s.nombre + ' apagado' };
}

function estado() {
    const r = {};
    for (const k in servicios) {
        const s = servicios[k];
        r[k] = { activo: s.activo, nombre: s.nombre, puerto: s.puerto, pid: s.processo ? s.processo.pid : null };
    }
    return r;
}

app.use(express.json());

app.get('/api/status', function(req, res) {
    res.json(estado());
});

app.post('/api/toggle/:key', function(req, res) {
    const k = req.params.key;
    if (!servicios[k]) return res.status(404).json({ error: 'No existe' });
    const promise = servicios[k].activo ? Promise.resolve(detener(k)) : iniciar(k);
    promise.then(function(r) { res.json(r); });
});

app.get('/', function(req, res) {
    res.sendFile(path.join(__dirname, 'panel.html'));
});

process.on('SIGINT', function() {
    for (const k in servicios) {
        const s = servicios[k];
        if (s.processo) try { s.processo.kill('SIGTERM'); } catch(e) {}
    }
    process.exit(0);
});

app.listen(PORT, '0.0.0.0', function() {
    const ip = getLocalIP();
    console.log('');
    console.log('  ==========================================');
    console.log('     ARENA PANTER - PANEL DE CONTROL');
    console.log('  ==========================================');
    console.log('     Panel:    http://localhost:' + PORT);
    console.log('     Red:      http://' + ip + ':' + PORT);
    console.log('     Clientes: http://' + ip + ':' + (process.env.PORT_CLIENTES || 3000));
    console.log('     Operadores: http://' + ip + ':' + (process.env.PORT_OPERADORES || 4000));
    console.log('  ==========================================');
    console.log('');
});
