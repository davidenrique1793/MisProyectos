require('dotenv').config();

const express = require('express');
const axios = require('axios');
const os = require('os');
const app = express();
const PORT = process.env.PORT_OPERADORES || 4000;

app.use(express.json({ limit: '10mb' }));

app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    next();
});

app.use('/operador', express.static(__dirname + '/public/Operadores'));
app.get('/operador', (req, res) => { 
    res.sendFile(__dirname + '/public/Operadores/index.html'); 
});

// 🚀 FUNCIÓN AUTOMÁTICA PARA EXTRAER LA IP LOCAL REAL DE LA PC
function obtenerIPLocal() {
    const interfaces = os.networkInterfaces();
    for (const nombreInterface in interfaces) {
        for (const red of interfaces[nombreInterface]) {
            if (red.family === 'IPv4' && !red.internal) {
                return red.address;
            }
        }
    }
    return '127.0.0.1';
}

const IP_AUTOMATICA_SERVIDOR = obtenerIPLocal();

// Puerto Gizmo por defecto (puede sobrescribirse por header en cada request)
const DEFAULT_GIZMO_PORT = process.env.GIZMO_PORT || '80';

console.log('✅ [CONFIG] Variables de entorno cargadas correctamente');

// AUTH
app.post('/api/auth', async (req, res) => {
    const { ip, puerto, username, password } = req.body;
    
    // Usamos la IP enviada o, si viene vacía, la IP detectada automáticamente por el sistema
    const ipFinal = ip || IP_AUTOMATICA_SERVIDOR;
    const puertoFinal = puerto || '80';

    if (!username || !password) return res.status(400).json({ error: "Todos los campos son obligatorios." });
    
    const urlTokenA = `http://${ipFinal}:${puertoFinal}/auth/token?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
    const urlTokenB = `http://${ipFinal}:${puertoFinal}/api/token?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
    try {
        let response;
        try { response = await axios.get(urlTokenA); } catch (errA) { response = await axios.get(urlTokenB); }
        const token = response.data.token || response.data.access_token || response.data;
        if (!token) return res.status(401).json({ error: "Gizmo no generó el token." });
        console.log(`🔒 [Operador Autenticado] ${username} en el servidor ${ipFinal}:${puertoFinal}`);
        res.json({ success: true, token, ipDetectada: ipFinal });
    } catch (e) { res.status(401).json({ error: "Credenciales incorrectas o servidor inaccesible." }); }
});

// MONITOREO DINÁMICO CON DESGLOSE DE TIEMPOS INDIVIDUALES
app.get('/api/pcs', async (req, res) => {
    const gizmoToken = req.headers['gizmo-token'];
    const targetIP = req.headers['gizmo-ip'] || IP_AUTOMATICA_SERVIDOR; 
    const targetPort = req.headers['gizmo-port'] || '80'; 
    
    if (!gizmoToken) return res.status(400).json({ error: "Faltan credenciales de red." });
    const configHeaders = { headers: { 'Authorization': `Bearer ${gizmoToken}`, 'accept': 'application/json' }, timeout: 4000 };
    
    try {
        const urlHosts = `http://${targetIP}:${targetPort}/api/v2.0/hosts?Pagination.Limit=200&Pagination.IsAsc=true`;
        const resHosts = await axios.get(urlHosts, configHeaders);
        let rawHostsArray = resHosts.data?.result?.data || resHosts.data?.result || resHosts.data || [];
        
        let rawHosts = rawHostsArray.filter(host => host.isDeleted !== true);

        const resSesiones = await axios.get(`http://${targetIP}:${targetPort}/api/usersessions/activeinfo`, configHeaders);
        let activeSessions = resSesiones.data?.result || [];

        const hostsSimplificados = await Promise.all(rawHosts.map(async (host) => {
            const nombreMayuscula = host.name ? host.name.toUpperCase() : '';
            const esConsola = host.hostType === 1 || (!host.hostType && !nombreMayuscula.includes('PC'));
            const hostTypeNumber = esConsola ? 1 : 0;

            let enMantenimiento = false;
            let estaApagada = false;

            try {
                const resMaint = await axios.get(`http://${targetIP}:${targetPort}/api/hostcomputers/${host.id}/maintenance`, configHeaders);
                enMantenimiento = resMaint.data?.result === true;
                estaApagada = false;
            } catch(e) {
                if (!esConsola) estaApagada = true;
                else estaApagada = false;
            }

            const sesionesDeEsteHost = Array.isArray(activeSessions) ? activeSessions.filter(s => s.hostId === host.id) : [];
            const tieneSesion = sesionesDeEsteHost.length > 0;

            let usuarioActual = null;
            let usuarioActualId = null;
            let tiempoRestanteTexto = null;
            let desgloseUsuarios = []; 

            if (tieneSesion) {
                const usuariosConData = await Promise.all(sesionesDeEsteHost.map(async (s) => {
                    let tiempoTexto = 'Ilimitado';
                    try {
                        const rB = await axios.get(`http://${targetIP}:${targetPort}/api/users/${s.userId}/balance`, configHeaders);
                        const dB = rB.data?.result || rB.data;
                        let seg = dB?.availableTime !== undefined ? dB.availableTime : 0;
                        
                        if (seg > 0) {
                            tiempoTexto = `${Math.floor(seg/3600).toString().padStart(2,'0')}:${Math.floor((seg%3600)/60).toString().padStart(2,'0')}:${Math.floor(seg%60).toString().padStart(2,'0')}`;
                        } else {
                            let sc = s.span || 0;
                            tiempoTexto = `Corrido: ${Math.floor(sc/3600).toString().padStart(2,'0')}:${Math.floor((sc%3600)/60).toString().padStart(2,'0')}:${Math.floor(sc%60).toString().padStart(2,'0')}`;
                        }
                    } catch (errBalance) {}
                    
                    return { id: s.userId, username: s.username, tiempo: tiempoTexto };
                }));

                desgloseUsuarios = usuariosConData;

                if (!esConsola) {
                    usuarioActual = usuariosConData[0].username;
                    usuarioActualId = usuariosConData[0].id;
                    tiempoRestanteTexto = usuariosConData[0].tiempo;
                } else {
                    usuarioActual = usuariosConData.map(u => u.username).join(', ');
                    usuarioActualId = usuariosConData.map(u => u.id).join(',');
                    tiempoRestanteTexto = usuariosConData[0].tiempo; 
                }
            }

            return { 
                id: host.id, 
                name: host.name, 
                number: host.number || host.id, 
                isOutOfOrder: host.isOutOfOrder || false, 
                isLocked: !tieneSesion, 
                hostType: hostTypeNumber, 
                estaApagada, 
                usuarioActual, 
                usuarioActualId, 
                tiempoRestante: tiempoRestanteTexto, 
                enMantenimiento,
                desgloseUsuarios 
            };
        }));
        
        hostsSimplificados.sort((a, b) => {
            if (a.hostType !== b.hostType) return a.hostType - b.hostType;
            return a.number - b.number;
        });
        
        res.json(hostsSimplificados);
    } catch (e) { 
        if (error.response?.status === 401) {
            return res.status(401).json({ error: "Sesión expirada en el servidor central de Gizmo." });
        }
        console.error(`❌ Fallo monitoreo en ${targetIP}:${targetPort}:`, e.message);
        res.status(500).json({ error: "Servidor inalcanzable." }); 
    }
});

// ACCIONES
app.post('/api/pc/accion', async (req, res) => {
    const gizmoToken = req.headers['gizmo-token']; 
    const targetIP = req.headers['gizmo-ip'] || IP_AUTOMATICA_SERVIDOR;
    const targetPort = req.headers['gizmo-port'] || '80';
    const { hostId, accion, usernamePlayer, isConsola } = req.body; 
    
    if (!gizmoToken) return res.status(400).json({ error: "Faltan credenciales de red." });
    const configHeaders = { headers: { 'Authorization': `Bearer ${gizmoToken}`, 'accept': 'application/json' } };

    try {
        if (accion === 'login') {
            let userId = null;
            try {
                const urlSearchUser = `http://${targetIP}:${targetPort}/api/users/${encodeURIComponent(usernamePlayer)}/username`;
                const resUser = await axios.get(urlSearchUser, configHeaders);
                const userData = resUser.data?.result || resUser.data;
                
                if (!userData || userData.isDeleted) {
                    return res.status(404).json({ error: `El usuario "${usernamePlayer}" no existe en la base de datos.` });
                }
                userId = userData.id; 
            } catch (errSearch) {
                return res.status(404).json({ error: `El usuario "${usernamePlayer}" no fue encontrado.` });
            }

            const resSesiones = await axios.get(`http://${targetIP}:${targetPort}/api/usersessions/activeinfo`, configHeaders);
            let activeSessions = resSesiones.data?.result || [];
            
            const sesionExistente = Array.isArray(activeSessions) ? activeSessions.find(s => s.userId === userId) : null;
            
            if (sesionExistente && sesionExistente.hostId !== hostId) {
                const resAllHosts = await axios.get(`http://${targetIP}:${targetPort}/api/v2.0/hosts?Pagination.Limit=200`, configHeaders);
                const hostsData = resAllHosts.data?.result?.data || resAllHosts.data?.result || [];
                const pcOcupada = hostsData.find(h => h.id === sesionExistente.hostId);
                const nombrePcOcupada = pcOcupada ? pcOcupada.name : `Host ID: ${sesionExistente.hostId}`;

                return res.status(400).json({ 
                    error: `El usuario <b>${usernamePlayer}</b> ya tiene una sesión abierta en la estación: <b>${nombrePcOcupada}</b>.` 
                });
            }
            
            if (sesionExistente && sesionExistente.hostId === hostId) {
                return res.status(400).json({ error: `El usuario <b>${usernamePlayer}</b> ya forma parte de esta consola.` });
            }

            if (isConsola) {
                const resLoginGizmo = await axios.post(`http://${targetIP}:${targetPort}/api/users/${userId}/login/${hostId}`, {}, configHeaders);
                return res.json(resLoginGizmo.data);
            }

            const resUserBalance = await axios.get(`http://${targetIP}:${targetPort}/api/users/${userId}/balance`, configHeaders);
            const dataB = resUserBalance.data?.result || resUserBalance.data;
            const segundosDisponibles = dataB?.availableTime !== undefined ? dataB.availableTime : 0;

            if (segundosDisponibles <= 0 || dataB === 16384) {
                return res.status(400).json({ error: "Este jugador no tiene tiempo de juego disponible." });
            } else {
                const resLoginGizmo = await axios.post(`http://${targetIP}:${targetPort}/api/users/${userId}/login/${hostId}`, {}, configHeaders);
                return res.json(resLoginGizmo.data);
            }
        } else if (accion === 'logout') {
            const { userId } = req.body;
            const idsArray = String(userId).split(',');
            
            for (const id of idsArray) {
                if(id.trim()) {
                    await axios.post(`http://${targetIP}:${targetPort}/api/users/${id.trim()}/logout`, {}, configHeaders);
                }
            }
            return res.json({ success: true });
        }
    } catch (error) { 
        if (error.response?.status === 401) return res.status(401).json({ error: "Sesión expirada." });
        res.status(400).json({ error: "Acción rechazada por el servidor central de Gizmo." }); 
    }
});

// MANTENIMIENTO
app.post('/api/pc/mantenimiento', async (req, res) => {
    const gizmoToken = req.headers['gizmo-token']; 
    const targetIP = req.headers['gizmo-ip'] || IP_AUTOMATICA_SERVIDOR;
    const targetPort = req.headers['gizmo-port'] || '80';
    const { hostId, estado } = req.body;
    
    if (!gizmoToken) return res.status(400).json({ error: "Faltan credenciales de red." });
    const configHeaders = { headers: { 'Authorization': `Bearer ${gizmoToken}`, 'accept': 'application/json' } };
    try {
        const result = await axios.post(`http://${targetIP}:${targetPort}/api/hostcomputers/${hostId}/maintenance/${estado}`, {}, configHeaders);
        res.json({ success: true, result: result.data });
    } catch (error) { 
        if (error.response?.status === 401) return res.status(401).json({ error: "Sesión expirada." });
        res.status(500).json({ error: "No se pudo cambiar el modo administrador." }); 
    }
});

app.listen(PORT, '0.0.0.0', () => { 
    console.log(`🚀 CENTRO DE COMANDO PANTER ACTIVO EN TU RED - PUERTO ${PORT}`); 
    console.log(`📌 IP LOCAL DETECTADA AUTOMÁTICAMENTE: http://${IP_AUTOMATICA_SERVIDOR}:${PORT}/operador/`);
});