import * as THREE from 'three'

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0xffffffff
  }
}

/**
 * Generates a tileable grayscale bump texture giving Dalton's solid cores
 * subtle ceramic/mineral tactile depth without external asset fetches.
 */
export function createCeramicBumpTexture(seed = 42, size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const imageData = ctx.createImageData(size, size)
    const data = imageData.data
    const rand = createSeededRandom(seed)

    for (let i = 0; i < data.length; i += 4) {
      const grain = Math.floor(108 + rand() * 40)
      data[i] = grain
      data[i + 1] = grain
      data[i + 2] = grain
      data[i + 3] = 255
    }
    ctx.putImageData(imageData, 0, 0)

    const gradient = ctx.createLinearGradient(0, 0, size, size)
    gradient.addColorStop(0, 'rgba(255,255,255,0.06)')
    gradient.addColorStop(0.5, 'rgba(0,0,0,0.06)')
    gradient.addColorStop(1, 'rgba(255,255,255,0.06)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(2, 2)
  texture.needsUpdate = true
  return texture
}

/**
 * Generates a smooth radial falloff texture for orbital points, photon halos,
 * and Thomson's diffuse positive fluid core.
 */
export function createRadialGlowTexture(
  innerStop = 0.18,
  midAlpha = 0.48,
  size = 64,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const half = size / 2
    const gradient = ctx.createRadialGradient(half, half, 0, half, half, half)
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)')
    gradient.addColorStop(innerStop, 'rgba(255, 255, 255, 0.92)')
    gradient.addColorStop(0.52, `rgba(255, 255, 255, ${midAlpha})`)
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')

    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

/**
 * Generates an engraving-inspired radial caloric atmosphere halo (fading fluid
 * cloud with faint concentric density ripples evoking Dalton's 1808 plates).
 */
export function createCaloricHaloTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const half = size / 2
    const glow = ctx.createRadialGradient(half, half, half * 0.24, half, half, half)
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.88)')
    glow.addColorStop(0.46, 'rgba(255, 255, 255, 0.42)')
    glow.addColorStop(0.76, 'rgba(255, 255, 255, 0.14)')
    glow.addColorStop(0.95, 'rgba(255, 255, 255, 0.04)')
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, size, size)

    // Subtle delicate boundary hatching inspired by Dalton's original diagrams
    ctx.save()
    ctx.translate(half, half)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)'
    ctx.lineWidth = 1.6
    ctx.setLineDash([4, 6])
    ctx.beginPath()
    ctx.arc(0, 0, half * 0.92, 0, Math.PI * 2)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)'
    ctx.lineWidth = 1.1
    ctx.setLineDash([])
    const rays = 24
    for (let i = 0; i < rays; i++) {
      const angle = (i / rays) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(Math.cos(angle) * half * 0.45, Math.sin(angle) * half * 0.45)
      ctx.lineTo(Math.cos(angle) * half * 0.89, Math.sin(angle) * half * 0.89)
      ctx.stroke()
    }
    ctx.restore()
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

/**
 * Generates a sharp tabular-monospace badge texture for in-scene 3D annotations
 * (such as Bohr's n=1..4 shell identifiers).
 */
export function createLabelSpriteTexture(
  text: string,
  options: {
    readonly textColor: string
    readonly bgColor: string
    readonly borderColor: string
  },
): THREE.CanvasTexture {
  const width = 160
  const height = 72
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const pad = 6
    const radius = 14
    const x = pad
    const y = pad
    const w = width - pad * 2
    const h = height - pad * 2

    ctx.beginPath()
    ctx.moveTo(x + radius, y)
    ctx.arcTo(x + w, y, x + w, y + h, radius)
    ctx.arcTo(x + w, y + h, x, y + h, radius)
    ctx.arcTo(x, y + h, x, y, radius)
    ctx.arcTo(x, y, x + w, y, radius)
    ctx.closePath()

    ctx.fillStyle = options.bgColor
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = options.borderColor
    ctx.stroke()

    ctx.fillStyle = options.textColor
    ctx.font = '700 32px ui-monospace, Consolas, "SFMono-Regular", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, width / 2, height / 2 + 1)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}
