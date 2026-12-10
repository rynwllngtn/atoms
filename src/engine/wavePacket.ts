import * as THREE from 'three'

export interface WavePacketGeometryOptions {
  readonly length: number
  readonly amplitude: number
  readonly cycles: number
  readonly tubeRadius: number
  readonly samples?: number
}

export interface WavePacketUniforms {
  [uniform: string]: THREE.IUniform<unknown>
  readonly uColor: THREE.IUniform<THREE.Color>
  readonly uCoreHighlight: THREE.IUniform<number>
  readonly uOpacity: THREE.IUniform<number>
  readonly uPhase: THREE.IUniform<number>
  readonly uRipples: THREE.IUniform<number>
}

const WAVE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const WAVE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uCoreHighlight;
  uniform float uOpacity;
  uniform float uPhase;
  uniform float uRipples;

  varying vec2 vUv;

  void main() {
    float centered = (vUv.x - 0.5) * 2.0;
    float envelope = exp(-centered * centered * 4.4);
    float edgeFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
    float shimmer = 0.78 + 0.22 * sin(vUv.x * uRipples * 6.2831853 - uPhase);

    vec3 color = mix(uColor, vec3(1.0), envelope * uCoreHighlight * shimmer);
    float alpha = envelope * edgeFade * shimmer * uOpacity;

    if (alpha < 0.005) discard;
    gl_FragColor = vec4(color, alpha);
  }
`

/**
 * Generates a centered Gaussian-enveloped transverse sine wave tube propagating
 * along local +X and oscillating in local Y to represent electromagnetic wavelets
 * and quantized photons.
 */
export function createWavePacketGeometry(
  options: WavePacketGeometryOptions,
): THREE.TubeGeometry {
  const samples = options.samples ?? 56
  const points: THREE.Vector3[] = []

  for (let i = 0; i <= samples; i++) {
    const t = i / samples
    const centered = (t - 0.5) * 2
    const x = centered * (options.length * 0.5)
    const envelope = Math.exp(-centered * centered * 3.1)
    const y = Math.sin(centered * options.cycles * Math.PI) * options.amplitude * envelope
    points.push(new THREE.Vector3(x, y, 0))
  }

  const curve = new THREE.CatmullRomCurve3(points)
  return new THREE.TubeGeometry(curve, samples, options.tubeRadius, 6, false)
}

export function createWavePacketMaterial(
  color: THREE.ColorRepresentation,
  ripples: number,
  darkTheme: boolean,
  opacity = 1,
): THREE.ShaderMaterial {
  const uniforms: WavePacketUniforms = {
    uColor: { value: new THREE.Color(color) },
    uCoreHighlight: { value: darkTheme ? 0.52 : 0.1 },
    uOpacity: { value: opacity },
    uPhase: { value: 0 },
    uRipples: { value: ripples },
  }
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WAVE_VERTEX_SHADER,
    fragmentShader: WAVE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
}
