const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('database', {
    getMachines: () => ipcRenderer.invoke('db-get-machines'),
    getClients: () => ipcRenderer.invoke('db-get-clients'),
    getParts: () => ipcRenderer.invoke('db-get-parts'),
    addPart: (part) => ipcRenderer.invoke('db-add-part', part),
    addClient: (client) => ipcRenderer.invoke('db-add-client', client),
    addMachine: (machine) => ipcRenderer.invoke('db-add-machine', machine),
    updateMachine: (machine) => ipcRenderer.invoke('db-update-machine', machine),
});

contextBridge.exposeInMainWorld('modal', {
    open: (htmlContent, title) => ipcRenderer.invoke('open-details-modal', htmlContent, title),
});

