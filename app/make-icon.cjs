// Gera o icon.ico do .exe a partir do logo do site (512 → 256 via png-to-ico).
const fs = require('node:fs')
const path = require('node:path')

const pngToIco = require('png-to-ico')

pngToIco([path.join(__dirname, '..', 'public', 'logo.png')])
  .then((buffer) => {
    fs.writeFileSync(path.join(__dirname, 'icon.ico'), buffer)
    console.log('icon.ico escrito')
  })
  .catch((error) => {
    console.error('falha ao gerar o ícone:', error.message)
    process.exitCode = 1
  })
