const { app, BrowserWindow, ipcMain, utilityProcess } = require('electron');
const path = require('path');
const os = require('os');
const net = require('net');

let mainWindow;

const servicios = {
    clientes: {
        script: null,
        processo: null,
        activo: false,
        nombre: 'Arena Clientes',
        puerto: 3000,
        ip: null,
        descripcion: 'Panel de clientes, registro, login y misiones'
    },
    operadores: {
        script: null,
        processo: null,
        activo: false,
        nombre: 'Arena Operadores',
        puerto: 4000,
        ip: null,
        descripcion: 'Panel de operadores, monitoreo y control de PCs'
    }
};

function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return '127.0.0.1';
}

function isPortAvailable(port) {
    return new Promise((resolve) => {
        const server = net.createServer();
        server.once('error', () => resolve(false));
        server.once('listening', () => {
            server.close(() => resolve(true));
        });
        server.listen(port);
    });
}

function getBaseDir() {
    if (app.isPackaged) {
        return process.resourcesPath;
    }
    return __dirname;
}

function initScripts() {
    const baseDir = getBaseDir();
    servicios.clientes.script = path.join(baseDir, 'app_clientes.js');
    servicios.operadores.script = path.join(baseDir, 'app_operadores.js');
    const ip = getLocalIP();
    servicios.clientes.ip = ip;
    servicios.operadores.ip = ip;
    console.log('Base dir:', baseDir);
    console.log('Clientes script:', servicios.clientes.script);
    console.log('Operadores script:', servicios.operadores.script);
}

async function iniciarServicio(key) {
    const s = servicios[key];
    if (s.activo && s.processo) return { ok: true, msg: 'Ya esta activo' };

    if (!s.script) return { ok: false, msg: 'Script no encontrado: ' + key };

    const disponible = await isPortAvailable(s.puerto);
    if (!disponible) return { ok: false, msg: `Puerto ${s.puerto} ya esta en uso` };

    try {
        const child = utilityProcess.fork(s.script, [], {
            stdio: 'pipe',
            env: { ...process.env, PORT: String(s.puerto) }
        });

        s.processo = child;
        s.activo = true;

        child.on('exit', (code) => {
            console.log(`${s.nombre} termino con codigo ${code}`);
            s.activo = false;
            s.processo = null;
            enviarEstado();
        });

        console.log(`"${s.nombre}" iniciado (PID: ${child.pid})`);
        return { ok: true, msg: `${s.nombre} encendido en ${s.ip}:${s.puerto}` };
    } catch (e) {
        console.error(`Fallo al iniciar ${s.nombre}:`, e.message);
        return { ok: false, msg: e.message };
    }
}

function detenerServicio(key) {
    const s = servicios[key];
    if (!s.activo || !s.processo) return { ok: true, msg: 'Ya esta apagado' };

    try {
        s.processo.kill();
        s.processo = null;
        s.activo = false;
        console.log(`"${s.nombre}" detenido`);
        return { ok: true, msg: `${s.nombre} apagado` };
    } catch (e) {
        console.error(`Fallo al detener ${s.nombre}:`, e.message);
        return { ok: false, msg: e.message };
    }
}

function getEstado() {
    const estado = {};
    for (const [key, s] of Object.entries(servicios)) {
        estado[key] = {
            activo: s.activo,
            nombre: s.nombre,
            puerto: s.puerto,
            ip: s.ip,
            descripcion: s.descripcion,
            pid: s.processo ? s.processo.pid : null
        };
    }
    return estado;
}

function enviarEstado() {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('estado-actualizado', getEstado());
    }
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 520,
        height: 600,
        minWidth: 420,
        minHeight: 500,
        frame: false,
        transparent: false,
        resizable: true,
        backgroundColor: '#0b0f19',
        icon: path.join(__dirname, 'icon.ico'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    mainWindow.loadFile('panel.html');

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

ipcMain.handle('get-estado', () => getEstado());

ipcMain.handle('toggle-servicio', async (event, key) => {
    const s = servicios[key];
    let result;
    if (s.activo) {
        result = detenerServicio(key);
    } else {
        result = await iniciarServicio(key);
    }
    enviarEstado();
    return result;
});

ipcMain.handle('cerrar-app', () => {
    for (const [key, s] of Object.entries(servicios)) {
        if (s.activo && s.processo) {
            try { s.processo.kill(); } catch(e) {}
        }
    }
    app.quit();
});

ipcMain.handle('minimizar-app', () => mainWindow.minimize());

app.whenReady().then(() => {
    initScripts();
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    for (const [key, s] of Object.entries(servicios)) {
        if (s.processo) {
            try { s.processo.kill(); } catch(e) {}
        }
    }
    app.quit();
});

setInterval(enviarEstado, 3000);
