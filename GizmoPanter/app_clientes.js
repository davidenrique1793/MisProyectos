require('dotenv').config();

const express = require('express');
const axios = require('axios');
const os = require('os');
const { createClient } = require('@supabase/supabase-js');
const app = express();
const PORT = process.env.PORT_CLIENTES || 3000;

// ==========================================
// 🚀 SERVIR CARPETAS ESTÁTICAS E INTERFACES
// ==========================================
app.use('/cliente', express.static(__dirname + '/public/Clientes'));
app.use('/manager', express.static(__dirname + '/public/Manager')); 

app.get('/cliente', (req, res) => { res.sendFile(__dirname + '/public/Clientes/login.html'); });
app.get('/cliente/perfil.html', (req, res) => { res.sendFile(__dirname + '/public/Clientes/perfil.html'); });
app.get('/cliente/actividades.html', (req, res) => { res.sendFile(__dirname + '/public/Clientes/actividades.html'); });
app.get('/manager', (req, res) => { res.sendFile(__dirname + '/public/Manager/index.html'); }); 

// =========================================================================
// 🚀 CONFIGURACIÓN DESDE VARIABLES DE ENTORNO
// =========================================================================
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

// Validación de variables críticas
function getRequiredEnv(name) {
    const value = process.env[name];
    if (!value) {
        throw new Error(`❌ Variable de entorno requerida no definida: ${name}`);
    }
    return value;
}

const IP_AUTOMATICA_SERVIDOR = obtenerIPLocal();

// Supabase
const SUPABASE_URL = getRequiredEnv('SUPABASE_URL');
const SUPABASE_ANON_KEY = getRequiredEnv('SUPABASE_ANON_KEY');
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Gizmo Manager API
const GIZMO_HOST = process.env.GIZMO_HOST || IP_AUTOMATICA_SERVIDOR;
const GIZMO_PORT = process.env.GIZMO_PORT || '80';
const GIZMO_USER = process.env.GIZMO_USER || 'Cliente web';
const GIZMO_PASSWORD = getRequiredEnv('GIZMO_PASSWORD');

const targetIP = GIZMO_HOST;
const targetPort = GIZMO_PORT;

const basicAuth = Buffer.from(`${GIZMO_USER}:${GIZMO_PASSWORD}`).toString('base64');
const configHeaders = { 
    headers: { 'Authorization': `Basic ${basicAuth}`, 'Content-Type': 'application/json', 'accept': 'application/json' } 
};

console.log('✅ [CONFIG] Variables de entorno cargadas correctamente');
console.log(`📡 [GIZMO] Conectando a ${targetIP}:${targetPort} como "${GIZMO_USER}"`);

// =========================================================================
// 🚀 MOTOR DE INYECCIÓN DE TIEMPO GIZMO (FACTURACIÓN DE DAYLIST)
// =========================================================================
async function inyectarTiempoGizmo(userId, minutosRecompensa) {
    const paymentMethodId = 1;
    const urlOrderTime = `http://${targetIP}:${targetPort}/api/users/${userId}/order/time/${minutosRecompensa}/invoice/payment/${paymentMethodId}`;
    
    console.log(`📡 [GIZMO API] Enviando solicitud de recarga para Usuario: ${userId}, Minutos: ${minutosRecompensa}...`);
    const responseGizmo = await axios.post(urlOrderTime, {}, configHeaders);
    
    if (responseGizmo.data && !responseGizmo.data.isError) {
        const orderId = responseGizmo.data.result?.productOrderId;
        console.log(`✅ [GIZMO] Tiempo facturado correctamente. Orden de Producto ID: #${orderId}`);
        return orderId;
    } else {
        throw new Error(responseGizmo.data?.message || "El motor de Gizmo rechazó la transacción.");
    }
}

// =========================================================================
// 📢 ENDPOINTS DE NOTICIAS
// =========================================================================
app.get('/api/manager/noticias', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('noticias')
            .select('*')
            .order('id', { ascending: false });
            
        if (error) throw error;
        return res.json({ success: true, noticias: data });
    } catch(e) { 
        return res.status(500).json({ error: e.message }); 
    }
});

app.post('/api/manager/noticias', async (req, res) => {
    const { titulo, contenido, imagen_url, categoria, fecha_inicio, fecha_fin } = req.body;
    try {
        const { error } = await supabase.from('noticias').insert([{ 
            titulo, contenido, imagen_url, categoria, fecha_inicio, fecha_fin, activa: true 
        }]);
        if (error) throw error;
        return res.json({ success: true });
    } catch(e) { 
        return res.status(400).json({ error: e.message }); 
    }
});

app.delete('/api/manager/noticias/:id', async (req, res) => {
    try {
        const { error } = await supabase.from('noticias').delete().eq('id', req.params.id);
        if (error) throw error;
        return res.json({ success: true });
    } catch(e) { 
        return res.status(400).json({ error: e.message }); 
    }
});

app.get('/api/cliente/noticias-vigentes', async (req, res) => {
    try {
        const ahora = new Date().toISOString();
        const { data: noticias, error } = await supabase
            .from('noticias')
            .select('*')
            .eq('activa', true)
            .order('id', { ascending: false });

        if (error) throw error;

        const noticiasVigentes = noticias.filter(n => {
            const inicioValido = !n.fecha_inicio || new Date(n.fecha_inicio) <= new Date(ahora);
            const finValido = !n.fecha_fin || new Date(n.fecha_fin) >= new Date(ahora);
            return inicioValido && finValido;
        });

        res.json({ success: true, noticias: noticiasVigentes });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// =========================================================================
// 🚀 ENDPOINTS PANEL MANAGER (MISIONES DIARIAS)
// =========================================================================
// =========================================================================
// 🔍 GET /api/manager/misiones
// Retorna el listado completo del cronograma para control del administrador
// =========================================================================
app.get('/api/manager/misiones', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('misiones_diarias')
            .select('*, encuestas(nombre_encuesta, preguntas, activa)')
            .order('id', { ascending: false });

        if (error) {
            console.error(" Error de Supabase en GET manager misiones:", error.message);
            throw error;
        }
        
        return res.json({ success: true, misiones: data });
    } catch (e) {
        console.error(" Excepción en GET manager misiones:", e.message);
        return res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/manager/misiones', async (req, res) => {
    const { titulo, tipo, dia_semana, fecha_inicio, es_repetible, recompensa_minutos, url_enlace, preguntas, nombre_encuesta } = req.body;

    if (!titulo || !tipo || recompensa_minutos === undefined) {
        return res.status(400).json({ success: false, error: "Faltan parámetros mandatorios." });
    }

    try {
        const totalSegundos = parseInt(recompensa_minutos, 10) * 60;
        let encuestaId = null;

        if (tipo === 'encuesta' && preguntas && preguntas.length > 0) {
            const { data: encuesta, error: errE } = await supabase
                .from('encuestas')
                .insert([{
                    nombre_encuesta: nombre_encuesta || titulo.trim(),
                    preguntas: preguntas,
                    activa: true
                }])
                .select()
                .single();

            if (errE) throw errE;
            encuestaId = encuesta.id;
        }

        const payloadMisionesDiarias = {
            tipo: tipo,
            titulo: titulo.trim(),
            recompensa_segundos: totalSegundos, 
            dia_semana: parseInt(dia_semana, 10), 
            url_enlace: tipo === 'enlace' && url_enlace ? url_enlace.trim() : null,
            activa: true, 
            es_repetible: !!es_repetible, 
            fecha_inicio: fecha_inicio || null, 
            encuesta_id: encuestaId
        };

        const { data, error } = await supabase
            .from('misiones_diarias')
            .insert([payloadMisionesDiarias])
            .select();

        if (error) throw error;

        const misionCreada = data[0];

        return res.json({ success: true, message: "Actividad asentada correctamente.", data: misionCreada });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

app.delete('/api/manager/misiones/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const { error } = await supabase.from('misiones_diarias').delete().eq('id', id);
        if (error) {
            if (error.code === '23503' || error.message.includes("foreign key")) {
                const { error: updateError } = await supabase
                    .from('misiones_diarias')
                    .update({ activa: false }) 
                    .eq('id', id);
                if (updateError) throw updateError;
                return res.status(200).json({ success: true, status: "archived", message: "Actividad archivada de forma segura por registros activos." });
            }
            throw error;
        }
        return res.json({ success: true, status: "deleted" });
    } catch(e) { 
        return res.status(400).json({ error: e.message }); 
    }
});

// =========================================================================
// 📥 EXPORTAR RESPUESTAS DE ENCUESTA COMO CSV (por encuesta_id)
// =========================================================================
app.get('/api/manager/exportar-encuesta/:encuestaId', async (req, res) => {
    try {
        const { encuestaId } = req.params;

        const { data: encuesta, error: errE } = await supabase
            .from('encuestas')
            .select('*')
            .eq('id', encuestaId)
            .single();

        if (errE || !encuesta) return res.status(404).json({ error: "Encuesta no encontrada." });

        let preguntas = encuesta.preguntas;
        if (typeof preguntas === 'string') {
            try { preguntas = JSON.parse(preguntas); } catch(e) {}
        }

        const { data: misionesIds, error: errM } = await supabase
            .from('misiones_diarias')
            .select('id')
            .eq('encuesta_id', parseInt(encuestaId, 10));

        if (errM) throw errM;

        const idsMisiones = (misionesIds || []).map(m => m.id);

        if (idsMisiones.length === 0) {
            const headers = ['User ID', 'Fecha'];
            if (Array.isArray(preguntas)) {
                preguntas.forEach(q => headers.push(q.pregunta_texto || `Pregunta ${q.id}`));
            }
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="encuesta_${encuesta.nombre_encuesta.replace(/[^a-zA-Z0-9]/g, '_')}.csv"`);
            return res.send('\uFEFF' + headers.join(','));
        }

        const { data: historial, error: errH } = await supabase
            .from('historial_misiones_clientes')
            .select('user_id, fecha_completado, respuestas_encuesta')
            .in('mision_id', idsMisiones)
            .not('respuestas_encuesta', 'is', null);

        if (errH) throw errH;

        const headers = ['User ID', 'Fecha'];
        if (Array.isArray(preguntas)) {
            preguntas.forEach(q => headers.push(q.pregunta_texto || `Pregunta ${q.id}`));
        }

        const rows = [headers.join(',')];

        (historial || []).forEach(h => {
            let respuestas = h.respuestas_encuesta;
            if (typeof respuestas === 'string') {
                try { respuestas = JSON.parse(respuestas); } catch(e) {}
            }
            const row = [h.user_id, h.fecha_completado];
            if (Array.isArray(preguntas)) {
                preguntas.forEach(q => {
                    const qId = String(q.id_temp || q.id);
                    let val = respuestas?.[qId] || '';
                    val = String(val).replace(/"/g, '""');
                    row.push(`"${val}"`);
                });
            }
            rows.push(row.join(','));
        });

        const csv = rows.join('\n');
        const fileName = `Encuesta_${encuesta.nombre_encuesta.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        res.send('\uFEFF' + csv);
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// 📋 LISTAR ENCUESTAS (para panel manager)
// =========================================================================
app.get('/api/manager/encuestas', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('encuestas')
            .select('*')
            .order('id', { ascending: false });

        if (error) throw error;
        return res.json({ success: true, encuestas: data });
    } catch(e) { 
        return res.status(500).json({ error: e.message }); 
    }
});

app.delete('/api/manager/encuestas/:id', async (req, res) => {
    try {
        const { id } = req.params;

        const { error: errU } = await supabase
            .from('encuestas')
            .update({ activa: false })
            .eq('id', parseInt(id, 10));
        if (errU) throw errU;

        return res.json({ success: true });
    } catch(e) {
        return res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// 📥 EXPORTAR FOTOS COMO LISTA CSV
// =========================================================================
app.get('/api/manager/exportar-fotos/:misionId', async (req, res) => {
    try {
        const { misionId } = req.params;

        const { data: mision, error: errM } = await supabase
            .from('misiones_diarias')
            .select('titulo')
            .eq('id', misionId)
            .single();

        if (errM || !mision) return res.status(404).json({ error: "Misión no encontrada." });

        const { data: historial, error: errH } = await supabase
            .from('historial_misiones_clientes')
            .select('user_id, fecha_completado, foto_url_cloud')
            .eq('mision_id', parseInt(misionId, 10))
            .not('foto_url_cloud', 'is', null);

        if (errH) throw errH;

        const rows = ['User ID,Fecha,URL Foto'];
        (historial || []).forEach(h => {
            rows.push(`${h.user_id},${h.fecha_completado},"${h.foto_url_cloud || ''}"`);
        });

        const csv = rows.join('\n');
        const fileName = `Fotos_${mision.titulo.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        res.send('\uFEFF' + csv);
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// 📷 LISTAR FOTOS DE UNA MISIÓN
// =========================================================================
app.get('/api/manager/fotos/:misionId', async (req, res) => {
    try {
        const { misionId } = req.params;

        const { data: mision, error: errM } = await supabase
            .from('misiones_diarias')
            .select('titulo')
            .eq('id', misionId)
            .single();

        if (errM || !mision) return res.status(404).json({ error: "Misión no encontrada." });

        const { data: historial, error: errH } = await supabase
            .from('historial_misiones_clientes')
            .select('user_id, fecha_completado, foto_url_cloud')
            .eq('mision_id', parseInt(misionId, 10))
            .not('foto_url_cloud', 'is', null)
            .order('fecha_completado', { ascending: false });

        if (errH) throw errH;

        res.json({ success: true, titulo: mision.titulo, fotos: historial || [] });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// 🗑️ ELIMINAR FOTO (Storage + Base de datos)
// =========================================================================
app.delete('/api/manager/foto/:userId/:misionId/:fecha', async (req, res) => {
    try {
        const { userId, misionId } = req.params;

        const { data: registros, error: errF } = await supabase
            .from('historial_misiones_clientes')
            .select('id, foto_url_cloud')
            .eq('user_id', parseInt(userId, 10))
            .eq('mision_id', parseInt(misionId, 10))
            .not('foto_url_cloud', 'is', null);

        if (errF) throw errF;
        if (!registros || registros.length === 0) return res.status(404).json({ error: "Registro no encontrado." });

        const registro = registros[0];

        if (registro.foto_url_cloud && registro.foto_url_cloud.includes('misiones-fotos')) {
            const urlParts = registro.foto_url_cloud.split('/misiones-fotos/');
            if (urlParts.length > 1) {
                const filePath = urlParts[1].split('?')[0];
                const { error: removeErr } = await supabase.storage.from('misiones-fotos').remove([filePath]);
                if (removeErr) console.error('[SUPABASE] Error eliminando archivo:', removeErr.message);
                else console.log(`🗑️ [SUPABASE] Foto eliminada: ${filePath}`);
            }
        }

        const { error: errD } = await supabase
            .from('historial_misiones_clientes')
            .delete()
            .eq('id', registro.id);

        if (errD) throw errD;

        return res.json({ success: true });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// 📊 ESTADÍSTICAS DE ALMACENAMIENTO SUPABASE
// =========================================================================

// =========================================================================
// 🖥️ ESTADÍSTICAS DE ESTACIONES (PCs/Consolas) DESDE GIZMO
// =========================================================================
app.get('/api/manager/pc-stats', async (req, res) => {
    try {
        const urlHosts = `http://${targetIP}:${targetPort}/api/v2.0/hosts?Pagination.Limit=200`;
        const resHosts = await axios.get(urlHosts, configHeaders);
        let rawHosts = (resHosts.data?.result?.data || resHosts.data?.result || resHosts.data || []).filter(h => h.isDeleted !== true);

        const resSesiones = await axios.get(`http://${targetIP}:${targetPort}/api/usersessions/activeinfo`, configHeaders);
        const activeSessions = resSesiones.data?.result || [];

        let enUso = 0, libre = 0, apagada = 0, mantenimiento = 0;

        for (const host of rawHosts) {
            const nombre = host.name ? host.name.toUpperCase() : '';
            const esConsola = host.hostType === 1 || (!host.hostType && !nombre.includes('PC'));
            const tieneSesion = Array.isArray(activeSessions) ? activeSessions.some(s => s.hostId === host.id) : false;

            let enMant = false;
            let apagado = false;
            try {
                const rM = await axios.get(`http://${targetIP}:${targetPort}/api/hostcomputers/${host.id}/maintenance`, configHeaders);
                enMant = rM.data?.result === true;
            } catch(e) {
                if (!esConsola) apagado = true;
            }

            if (enMant) mantenimiento++;
            else if (tieneSesion) enUso++;
            else if (apagado) apagada++;
            else libre++;
        }

        res.json({ success: true, total: enUso + libre + apagada + mantenimiento, enUso, libre, apagada, mantenimiento, consolas: rawHosts.filter(h => h.hostType === 1 || (!h.hostType && !(h.name||'').toUpperCase().includes('PC'))).length, pcs: rawHosts.filter(h => h.hostType === 0 || (h.hostType === undefined && (h.name||'').toUpperCase().includes('PC'))).length });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// 👥 REGISTROS DE USUARIOS (representante + datos)
// =========================================================================
app.get('/api/manager/registros-usuarios', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('registros_usuarios')
            .select('*')
            .order('id', { ascending: false });
        if (error) throw error;
        return res.json({ success: true, registros: data });
    } catch(e) {
        return res.status(500).json({ error: e.message });
    }
});

app.post('/api/manager/registros-usuarios', async (req, res) => {
    const { nombre_completo, telefono, correo, fecha_registro, notas } = req.body;
    try {
        const { error } = await supabase.from('registros_usuarios').insert([{
            nombre_completo, telefono, correo, fecha_registro: fecha_registro || new Date().toISOString(), notas
        }]);
        if (error) throw error;
        return res.json({ success: true });
    } catch(e) {
        return res.status(400).json({ error: e.message });
    }
});

app.get('/api/manager/registros-usuarios/csv', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('registros_usuarios')
            .select('*')
            .order('id', { ascending: false });
        if (error) throw error;

        const headers = ['ID', 'Nombre Completo', 'Teléfono', 'Correo', 'Fecha Nacimiento', 'Fecha Registro', 'Notas', 'Es Menor', 'Rep. Nombre', 'Rep. Apellido', 'Rep. Teléfono', 'Rep. Correo'];
        const rows = [headers.join(',')];

        (data || []).forEach(r => {
            const row = [r.id, `"${(r.nombre_completo||'').replace(/"/g,'""')}"`, `"${(r.telefono||'').replace(/"/g,'""')}"`, `"${(r.correo||'').replace(/"/g,'""')}"`, `"${r.fecha_nacimiento||''}"`, `"${r.fecha_registro||''}"`, `"${(r.notas||'').replace(/"/g,'""')}"`, `"${r.es_menor||false}"`, `"${(r.representante_nombre||'').replace(/"/g,'""')}"`, `"${(r.representante_apellido||'').replace(/"/g,'""')}"`, `"${(r.representante_telefono||'').replace(/"/g,'""')}"`, `"${(r.representante_email||'').replace(/"/g,'""')}"`];
            rows.push(row.join(','));
        });

        const fileName = `Registros_Usuarios_${new Date().toISOString().split('T')[0]}.csv`;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        res.send('\uFEFF' + rows.join('\n'));
    } catch(e) {
        return res.status(500).json({ error: e.message });
    }
});

app.get('/api/manager/storage-stats', async (req, res) => {
    try {
        let totalBytesFotos = 0;
        let totalFotos = 0;

        const { data: archivos, error } = await supabase.storage
            .from('misiones-fotos')
            .list('fotos', { limit: 1000 });

        if (!error && archivos) {
            archivos.forEach(a => {
                totalBytesFotos += a.metadata?.size || 0;
                totalFotos++;
            });
        }

        const { count: totalRespuestas } = await supabase
            .from('historial_misiones_clientes')
            .select('*', { count: 'exact', head: true });

        const { count: totalEncuestas } = await supabase
            .from('historial_misiones_clientes')
            .select('*', { count: 'exact', head: true })
            .not('respuestas_encuesta', 'is', null);

        const { count: totalFotosRegistros } = await supabase
            .from('historial_misiones_clientes')
            .select('*', { count: 'exact', head: true })
            .not('foto_url_cloud', 'is', null);

        const bytesEncuestas = (totalEncuestas || 0) * 2048;
        const totalBytes = totalBytesFotos + bytesEncuestas;
        const totalMB = (totalBytes / (1024 * 1024)).toFixed(2);
        const totalGB = (totalBytes / (1024 * 1024 * 1024)).toFixed(4);
        const porcentaje = ((totalBytes / (1024 * 1024 * 1024)) * 100).toFixed(2);

        const fotosMB = (totalBytesFotos / (1024 * 1024)).toFixed(2);
        const encMB = (bytesEncuestas / (1024 * 1024)).toFixed(2);

        res.json({
            success: true,
            stats: {
                fotos_totales: totalFotos,
                fotos_bytes: totalBytesFotos,
                fotos_mb: fotosMB,
                encuestas_respuestas: totalEncuestas || 0,
                encuestas_bytes: bytesEncuestas,
                encuestas_mb: encMB,
                fotos_registros: totalFotosRegistros || 0,
                registros_total: totalRespuestas || 0,
                total_mb: totalMB,
                total_gb: totalGB,
                porcentaje_usado: porcentaje,
                limite_gb: 1.0
            }
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// 🎮 ENDPOINTS NATIVOS DEL JUGADOR (CON ESCUDO CHRONOS DE VIGENCIA)
// =========================================================================
app.get('/api/cliente/misiones-disponibles/:userId', async (req, res) => {
    const { userId } = req.params;
    try {
        const { data: misiones, error: errorMisiones } = await supabase
            .from('misiones_diarias')
            .select('*, encuestas(nombre_encuesta, preguntas)'); 

        if (errorMisiones) throw errorMisiones;

        const { data: completadas, error: errorCompletadas } = await supabase
            .from('historial_misiones_clientes') 
            .select('mision_id')
            .eq('user_id', parseInt(userId, 10));

        if (errorCompletadas) throw errorCompletadas;

        const completadasSet = new Set(completadas ? completadas.map(c => c.mision_id) : []);
        const ahora = new Date();
        const diaActualCalculado = ahora.getDay();
        const hoyString = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;

        // Filtro estricto chronos de vigencia (oculta misiones de días anteriores)
        const misionesVigentes = misiones.filter(m => {
            if (m.activa === false) return false;

            if (!m.es_repetible && m.fecha_inicio) {
                const fechaMisionLimpia = m.fecha_inicio.split('T')[0];
                if (fechaMisionLimpia < hoyString) return false;
            }
            return true;
        });

        const misionesProcesadas = misionesVigentes.map(m => ({
            ...m,
            recompensa_minutos: m.recompensa_segundos ? Math.floor((m.recompensa_seconds || m.recompensa_segundos) / 60) : 0,
            completada: completadasSet.has(m.id)
        }));

        return res.json({ success: true, misiones: misionesProcesadas, dia_actual: diaActualCalculado });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/cliente/misiones/completar-encuesta', async (req, res) => {
    const { userId, misionId, respuestas } = req.body;
    const fechaHoy = new Date().toISOString().split('T')[0];
    try {
        const { data: mision, error: errM } = await supabase.from('misiones_diarias').select('*').eq('id', misionId).single();
        if (errM || !mision) return res.status(400).json({ error: "Misión inválida." });

        const minutosPremio = Math.floor(mision.recompensa_segundos / 60);
        const invoiceId = await inyectarTiempoGizmo(userId, minutosPremio);

        const { error: errH } = await supabase.from('historial_misiones_clientes').insert([{
            user_id: parseInt(userId, 10), 
            mision_id: parseInt(misionId, 10), 
            fecha_completado: fechaHoy, 
            respuestas_encuesta: respuestas
        }]);
        if (errH) return res.status(400).json({ error: "Esta actividad ya fue reclamada el día de hoy." });

        return res.json({ success: true, orderId: invoiceId });
    } catch (e) { 
        return res.status(400).json({ error: e.message || "Error en el motor Gizmo." });
    }
});

app.post('/api/cliente/misiones/completar-foto', async (req, res) => {
    const { userId, misionId, foto } = req.body;
    const fechaHoy = new Date().toISOString().split('T')[0];
    try {
        const { data: mision, error: errM } = await supabase.from('misiones_diarias').select('*').eq('id', misionId).single();
        if (errM || !mision) return res.status(400).json({ error: "Misión inválida." });

        const minutes = Math.floor(mision.recompensa_segundos / 60);
        const invoiceId = await inyectarTiempoGizmo(userId, minutes);

        let fotoUrlFinal = foto;
        if (foto && foto.startsWith('data:image')) {
            try {
                const matches = foto.match(/^data:image\/(\w+);base64,(.+)$/);
                if (matches) {
                    const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
                    const base64Data = matches[2];
                    const buffer = Buffer.from(base64Data, 'base64');
                    const fileName = `fotos/${misionId}/${userId}_${Date.now()}.${ext}`;

                    const { error: uploadError } = await supabase.storage
                        .from('misiones-fotos')
                        .upload(fileName, buffer, {
                            contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`
                        });

                    if (uploadError) {
                        console.error('[SUPABASE] Error subiendo foto:', uploadError.message);
                    } else {
                        const { data: urlData } = supabase.storage
                            .from('misiones-fotos')
                            .getPublicUrl(fileName);
                        fotoUrlFinal = urlData.publicUrl;
                        console.log(`📷 [SUPABASE] Foto subida: ${fileName}`);
                    }
                }
            } catch(err) {
                console.error('[SUPABASE] Fallo subida foto:', err.message);
            }
        }

        const { error: errH } = await supabase.from('historial_misiones_clientes').insert([{
            user_id: parseInt(userId, 10), 
            mision_id: parseInt(misionId, 10), 
            fecha_completado: fechaHoy, 
            foto_url_cloud: fotoUrlFinal
        }]);
        if (errH) return res.status(400).json({ error: "Esta actividad ya fue reclamada." });

        return res.json({ success: true, orderId: invoiceId });
    } catch (e) { 
        return res.status(400).json({ error: "Error en el motor Gizmo." }); 
    }
});

app.post('/api/cliente/misiones/completar-enlace', async (req, res) => {
    const { userId, misionId } = req.body;
    const fechaHoy = new Date().toISOString().split('T')[0];
    try {
        const { data: mision, error: errM } = await supabase.from('misiones_diarias').select('*').eq('id', misionId).single();
        if (errM || !mision) return res.status(400).json({ error: "Misión no encontrada." });

        const minutes = Math.floor(mision.recompensa_segundos / 60);
        const invoiceId = await inyectarTiempoGizmo(userId, minutes);

        const { error: errH } = await supabase.from('historial_misiones_clientes').insert([{
            user_id: parseInt(userId, 10), mision_id: parseInt(misionId, 10), fecha_completado: fechaHoy
        }]);
        if (errH) return res.status(400).json({ error: "Ya se reclamó hoy." });

        return res.json({ success: true, orderId: invoiceId });
    } catch(e) { return res.status(400).json({ error: "Error en el motor Gizmo." }); }
});

// =========================================================================
// 🔒 SECCIÓN GESTIÓN DE USUARIOS GIZMO
// =========================================================================
const registrosTemporales = new Map();

app.post('/api/cliente/iniciar-verificacion', async (req, res) => {
    let { username, password, email, firstname, lastname, phone, avatar, esMenor, birthdate, representante_nombre, representante_apellido, representante_telefono, representante_email } = req.body;
    if (!username || !password || !firstname || !lastname || !birthdate || !email) {
        return res.status(400).json({ error: "Campos faltantes obligatorios." });
    }
    try {
        const urlCheckUser = `http://${targetIP}:${targetPort}/api/users/${encodeURIComponent(username)}/username`;
        const checkUser = await axios.get(urlCheckUser, configHeaders);
        if (checkUser.data && checkUser.data.result && checkUser.data.result.username) {
            return res.status(400).json({ error: "El nombre de jugador ya existe." });
        }
    } catch (err) {}

    let emailFinalParaGizmo = email.trim();

    if (esMenor) {
        const arroba = emailFinalParaGizmo.indexOf('@');
        if (arroba > 0) {
            const base = emailFinalParaGizmo.substring(0, arroba);
            const dominio = emailFinalParaGizmo.substring(arroba);

            let siguienteNumero = null;

            for (let i = 1; i <= 30; i++) {
                const emailCandidato = `${base}+${i}${dominio}`;
                try {
                    const urlVerificar = `http://${targetIP}:${targetPort}/api/users/email/${encodeURIComponent(emailCandidato)}/exist`;
                    const resVerificar = await axios.get(urlVerificar, configHeaders);
                    const existe = resVerificar.data?.result === true;
                    if (!existe) {
                        siguienteNumero = i;
                        break;
                    }
                } catch (e) {
                    siguienteNumero = i;
                    break;
                }
            }

            if (siguienteNumero === null) {
                return res.status(400).json({ error: "Este correo de representante ya alcanzó el límite máximo de 30 niños registrados. Por favor utiliza otro correo electrónico." });
            }

            emailFinalParaGizmo = `${base}+${siguienteNumero}${dominio}`;
        }
    }

    const urlGizmoEnviar = `http://${targetIP}:${targetPort}/api/v2.0/verifications/email/${encodeURIComponent(emailFinalParaGizmo)}`;
    try {
        const resGizmoEmail = await axios.post(urlGizmoEnviar, {}, configHeaders);
        const tokenPeticion = resGizmoEmail.data?.result?.token || resGizmoEmail.data?.token;
        registrosTemporales.set(tokenPeticion, { username, password, email: emailFinalParaGizmo, emailOriginal: email.trim(), firstname, lastname, phone, avatar, esMenor, birthdate, representante_nombre: representante_nombre || '', representante_apellido: representante_apellido || '', representante_telefono: representante_telefono || '', representante_email: representante_email || '' });
        return res.json({ success: true, token: tokenPeticion });
    } catch (error) { return res.status(400).json({ error: "No se pudo despachar el correo." }); }
});

app.post('/api/cliente/confirmar-codigo', async (req, res) => {
    const { token, code } = req.body;
    const datosRetenidos = registrosTemporales.get(token);
    if (!datosRetenidos) return res.status(400).json({ error: "Sesión expirada." });

    try {
        const urlGizmoValidar = `http://${targetIP}:${targetPort}/api/v2.0/verifications/email/${encodeURIComponent(token)}/${encodeURIComponent(code)}/complete`;
        let resVerify;
        try {
            resVerify = await axios.post(urlGizmoValidar, {}, configHeaders);
        } catch (e) { console.error('[STEP1] Error validando código:', e.response?.data || e.message); throw e; }
        if (resVerify.data?.result == 101) return res.status(422).json({ error: "CÓDIGO_ERRONEO" });

        const gizmoPayload = {
            username: datosRetenidos.username, password: datosRetenidos.password, email: datosRetenidos.email, userGroupId: 1,
            isNegativeBalanceAllowed: false, isPersonalInfoRequested: false, enableDate: new Date().toISOString(), disabledDate: null,
            firstName: datosRetenidos.firstname, lastName: datosRetenidos.lastname, birthDate: new Date(datosRetenidos.birthdate).toISOString(),
            phone: datosRetenidos.phone || "", mobilePhone: datosRetenidos.phone || "", sex: 0, isDeleted: false, isDisabled: false
        };
        let resGizmoUser;
        try {
            resGizmoUser = await axios.post(`http://${targetIP}:${targetPort}/api/v2.0/users`, gizmoPayload, configHeaders);
        } catch (e) { console.error('[STEP2] Error creando usuario en Gizmo:', e.response?.data || e.message); throw e; }
        const newUserId = resGizmoUser.data?.result?.id || resGizmoUser.data?.id;

        if (datosRetenidos.avatar && newUserId) {
            try {
                await axios.put(`http://${targetIP}:${targetPort}/api/v2.0/users/${newUserId}/picture`, { picture: datosRetenidos.avatar.replace(/^data:image\/\w+;base64,/, "") }, configHeaders);
            } catch (e) { console.error('[STEP3] Error subiendo avatar:', e.response?.data || e.message); }
        }

        try {
            const correoParaSupabase = datosRetenidos.esMenor
                ? (datosRetenidos.representante_email || datosRetenidos.emailOriginal || '')
                : (datosRetenidos.emailOriginal || datosRetenidos.email || '');

            const { error: supaErr } = await supabase.from('registros_usuarios').insert([{
                nombre_completo: `${datosRetenidos.firstname} ${datosRetenidos.lastname}`,
                telefono: datosRetenidos.phone || '',
                correo: correoParaSupabase,
                fecha_nacimiento: datosRetenidos.birthdate || null,
                fecha_registro: new Date().toISOString(),
                notas: `Gizmo UserID: ${newUserId}`,
                es_menor: datosRetenidos.esMenor || false,
                representante_nombre: datosRetenidos.representante_nombre || '',
                representante_apellido: datosRetenidos.representante_apellido || '',
                representante_telefono: datosRetenidos.representante_telefono || '',
                representante_email: datosRetenidos.representante_email || ''
            }]);
            if (supaErr) console.error('Supabase insert error:', supaErr.message);
        } catch (e) { console.error('Error guardando registro en Supabase:', e.message); }

        registrosTemporales.delete(token);
        return res.json({ success: true });
    } catch (error) { console.error('Error completo en confirmar-codigo:', error.message); return res.status(400).json({ error: "Error registrando cuenta." }); }
});

app.post('/api/cliente/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const rV = await axios.get(`http://${targetIP}:${targetPort}/api/users/${encodeURIComponent(username)}/${encodeURIComponent(password)}/valid`, configHeaders);
        if (rV.data?.result?.result !== 0) return res.status(401).json({ error: "Credenciales incorrectas." });
        
        const rU = await axios.get(`http://${targetIP}:${targetPort}/api/users/${encodeURIComponent(username)}/username`, configHeaders);
        const uD = rU.data?.result;

        let fotoBase64 = null;
        try {
            const resPicture = await axios.get(`http://${targetIP}:${targetPort}/api/v2.0/users/${uD.id}/picture`, configHeaders);
            if (resPicture.data?.result?.picture) fotoBase64 = "data:image/jpeg;base64," + resPicture.data.result.picture.trim();
        } catch(e) {}

        return res.json({ success: true, id: uD.id, username: uD.username, firstname: uD.firstName, lastname: uD.lastName, email: uD.email, birthdate: uD.birthDate?.split('T')[0], phone: uD.phone || "", foto: fotoBase64 });
    } catch (e) { return res.status(500).json({ error: "Gizmo inalcanzable." }); }
});

app.get('/api/cliente/perfil-balance/:id', async (req, res) => {
    try {
        const rB = await axios.get(`http://${targetIP}:${targetPort}/api/users/${req.params.id}/balance`, configHeaders);
        let seg = rB.data?.result?.availableTime || 0;
        let tF = `${String(Math.floor(seg/3600)).padStart(2,'0')}:${String(Math.floor((seg%3600)/60)).padStart(2,'0')}:${String(seg%60).padStart(2,'0')}`;
        return res.json({ success: true, tiempoFormateado: tF });
    } catch (e) { return res.status(500).json({ error: "Error balance." }); }
});

app.put('/api/cliente/actualizar/:id', async (req, res) => {
    const { username, firstname, lastname, email, birthdate, phone, foto } = req.body;
    try {
        const rO = await axios.get(`http://${targetIP}:${targetPort}/api/v2.0/users/${req.params.id}`, configHeaders);
        const oD = rO.data?.result;
        const payload = { ...oD, username, firstName: firstname, lastName: lastname, email, birthDate: new Date(birthdate).toISOString(), phone, mobilePhone: phone };
        await axios.put(`http://${targetIP}:${targetPort}/api/v2.0/users`, payload, configHeaders);
        if (foto?.startsWith("data:image")) {
            await axios.put(`http://${targetIP}:${targetPort}/api/v2.0/users/${req.params.id}/picture`, { picture: foto.replace(/^data:image\/\w+;base64,/, "") }, configHeaders);
        }
        return res.json({ success: true });
    } catch (error) { return res.status(400).json({ error: "Fallo actualización." }); }
});

// =========================================================================
// 🔑 RECUPERACIÓN DE CONTRASEÑA - CLIENTES
// =========================================================================
const recuperacionesClientes = new Map();

app.post('/api/cliente/verificar-usuario-recuperacion', async (req, res) => {
    const { username, email } = req.body;
    if (!username || !email) return res.status(400).json({ error: "Usuario y correo son obligatorios." });

    try {
        const rU = await axios.get(`http://${targetIP}:${targetPort}/api/users/${encodeURIComponent(username)}/username`, configHeaders);
        const uD = rU.data?.result;
        if (!uD || !uD.id) return res.status(404).json({ error: "El usuario no existe en la Arena." });

        if (uD.email && uD.email.toLowerCase().trim() !== email.toLowerCase().trim()) {
            return res.status(400).json({ error: "El correo ingresado no coincide con el registrado." });
        }

        const urlEnviar = `http://${targetIP}:${targetPort}/api/v2.0/verifications/email/${encodeURIComponent(email)}`;
        const resEmail = await axios.post(urlEnviar, {}, configHeaders);
        const tokenPeticion = resEmail.data?.result?.token || resEmail.data?.token;

        if (!tokenPeticion) return res.status(400).json({ error: "No se pudo enviar el código de verificación." });

        recuperacionesClientes.set(tokenPeticion, { userId: uD.id, username: uD.username, email });

        return res.json({ success: true, token: tokenPeticion, email });
    } catch (e) {
        return res.status(400).json({ error: "No se pudo verificar el usuario." });
    }
});

app.post('/api/cliente/confirmar-codigo-recuperacion', async (req, res) => {
    const { token, code } = req.body;
    const datos = recuperacionesClientes.get(token);
    if (!datos) return res.status(400).json({ error: "Sesión expirada. Intenta de nuevo." });

    try {
        const urlValidar = `http://${targetIP}:${targetPort}/api/v2.0/verifications/email/${encodeURIComponent(token)}/${encodeURIComponent(code)}/complete`;
        const resVerify = await axios.post(urlValidar, {}, configHeaders);
        if (resVerify.data?.result == 101) return res.status(422).json({ error: "CÓDIGO_ERRONEO" });

        return res.json({ success: true, userId: datos.userId, username: datos.username });
    } catch (error) {
        return res.status(400).json({ error: "Error al validar el código." });
    }
});

app.post('/api/cliente/cambiar-password', async (req, res) => {
    const { userId, nuevaPassword } = req.body;
    if (!userId || !nuevaPassword) return res.status(400).json({ error: "Faltan datos." });
    if (nuevaPassword.length < 8) return res.status(400).json({ error: "La contraseña debe tener mínimo 8 caracteres." });

    try {
        const urlPassword = `http://${targetIP}:${targetPort}/api/users/${userId}/password/${encodeURIComponent(nuevaPassword)}`;
        const rP = await axios.post(urlPassword, {}, configHeaders);
        if (rP.data?.isError) return res.status(400).json({ error: rP.data?.message || "No se pudo cambiar la contraseña." });

        recuperacionesClientes.delete(req.body.token);
        return res.json({ success: true });
    } catch (e) {
        return res.status(400).json({ error: "No se pudo cambiar la contraseña." });
    }
});

// =========================================================================
// 🔒 RECUPERACIÓN MANAGER & INICIO DE ESCUCHA
// =========================================================================
const recuperacionesManager = new Map();

app.post('/api/manager/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const { data: manager, error } = await supabase.from('usuarios_manager').select('*').eq('username', username.trim()).single();
        if (error || manager.password !== password) return res.status(401).json({ error: "Usuario o contraseña inválidos." });
        return res.json({ success: true, id: manager.id, username: manager.username, role: manager.rol || "SuperAdmin" });
    } catch (e) { return res.status(500).json({ error: "Error interno." }); }
});

function obtenerIPLocal() {
    const interfaces = os.networkInterfaces();
    for (const nombreInterface in interfaces) {
        for (const red of interfaces[nombreInterface]) {
            if (red.family === 'IPv4' && !red.internal) return red.address;
        }
    }
    return '127.0.0.1';
}

app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 SERVIDOR ARENA PANTER ACTIVO - PUERTO ${PORT}`);
    console.log(`📌 IP LOCAL: http://${IP_AUTOMATICA_SERVIDOR}:${PORT}`);
    console.log(`🎮 CLIENTES: http://${IP_AUTOMATICA_SERVIDOR}:${PORT}/cliente`);
    console.log(`⚙️  MANAGER:  http://${IP_AUTOMATICA_SERVIDOR}:${PORT}/manager`);
});