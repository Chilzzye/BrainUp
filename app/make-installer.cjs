// Gera o instalador do Windows (Squirrel.Windows) a partir da pasta que o
// electron-packager já montou.
//
//   bun run build && bun run installer
//   → dist/installer/BrainUp-Setup.exe
//
// O Setup cria o atalho no Menu Iniciar e na Área de Trabalho e deixa um
// desinstalador em "Aplicativos" do Windows. O app precisa do guarda de
// eventos do Squirrel (electron-squirrel-startup) senão abre a janela no
// meio da instalação e o Setup espera para sempre.
const fs = require('node:fs')
const path = require('node:path')
const { createWindowsInstaller } = require('electron-winstaller')

const appDirectory = path.join(__dirname, 'dist', 'BrainUp-win32-x64')
const outputDirectory = path.join(__dirname, 'dist', 'installer')

if (!fs.existsSync(path.join(appDirectory, 'BrainUp.exe'))) {
  console.error('BrainUp.exe não encontrado — rode `bun run build` antes.')
  process.exit(1)
}

createWindowsInstaller({
  appDirectory,
  outputDirectory,
  setupExe: 'BrainUp-Setup.exe',
  setupIcon: path.join(__dirname, 'icon.ico'),
  exe: 'BrainUp.exe',
  title: 'BrainUp',
  authors: 'BrainUp',
  description: 'BrainUp — estudar do seu jeito',
  // Sem atualização remota: o instalador é avulso, o app não tem servidor de
  // update, e deixar isso ligado só faria o Setup procurar algo que não existe.
  noUpdate: true,
  // Sem MSI: o pacote MSI passa pelo WiX e quebra na versão do arquivo
  // (ele procura um `brainup-app.exe` que não existe). O Setup.exe é o que
  // interessa — é ele que o Windows executa e ele já traz o desinstalador.
  noMsi: true,
})
  .then(() => {
    const setup = path.join(outputDirectory, 'BrainUp-Setup.exe')
    const { size } = fs.statSync(setup)
    console.log(`Instalador pronto: ${setup} (${(size / 1024 / 1024).toFixed(1)} MB)`)
  })
  .catch((err) => {
    console.error('Falha ao gerar o instalador:', err && err.message ? err.message : err)
    process.exit(1)
  })
