// Ponte entre o site (dentro da janela) e o processo principal.
//
// Com `sandbox: true` + `contextIsolation: true` o site não tem acesso a
// Electron nenhum — ele continua sendo só um site. Aqui expomos o mínimo para
// as contas: listar/gravar/esquecer e trocar de conta. As leituras são
// síncronas (`sendSync`) porque a interface lê a lista ao montar o painel.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('brainup', {
  isApp: true,
  state: () => ipcRenderer.sendSync('brainup:state'),
  report: (account) => ipcRenderer.invoke('brainup:report', account),
  switchTo: (sub) => ipcRenderer.invoke('brainup:switch', sub),
  startAdd: () => ipcRenderer.invoke('brainup:add'),
  forget: (sub) => ipcRenderer.invoke('brainup:forget', sub),
})
