const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    getEstado: () => ipcRenderer.invoke('get-estado'),
    toggleServicio: (key) => ipcRenderer.invoke('toggle-servicio', key),
    cerrarApp: () => ipcRenderer.invoke('cerrar-app'),
    minimizarApp: () => ipcRenderer.invoke('minimizar-app'),
    onEstadoUpdate: (callback) => {
        ipcRenderer.on('estado-actualizado', (event, data) => callback(data));
    }
});
