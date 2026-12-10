import * as THREE from 'three'

export interface VolumetricFluidUniforms {
  [uniform: string]: THREE.IUniform<unknown>
  readonly uTime: THREE.IUniform<number>
  readonly uPhase: THREE.IUniform<number>
  readonly uDisplace: THREE.IUniform<number>
  readonly uFreq: THREE.IUniform<number>
  readonly uSpeed: THREE.IUniform<number>
  readonly uEdgeSoftness: THREE.IUniform<number>
  readonly uThicknessPower: THREE.IUniform<number>
  readonly uMeniscusStrength: THREE.IUniform<number>
  readonly uOpacity: THREE.IUniform<number>
  readonly uColorCore: THREE.IUniform<THREE.Color>
  readonly uColorMid: THREE.IUniform<THREE.Color>
  readonly uColorRim: THREE.IUniform<THREE.Color>
}

export interface VolumetricFluidOptions {
  readonly side: THREE.Side
  readonly phase: number
  readonly displace: number
  readonly coreHex: number
  readonly midHex: number
  readonly rimHex: number
  readonly opacity: number
  readonly freq?: number
  readonly speed?: number
  readonly edgeSoftness?: number
  readonly thicknessPower?: number
  readonly meniscusStrength?: number
}

const FLUID_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uDisplace;
  uniform float uFreq;
  uniform float uSpeed;

  varying vec3 vObjDir;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vWave;

  float gyroid(vec3 p) {
    return dot(sin(p), cos(p.yzx));
  }

  void main() {
    float t = uTime * uSpeed;
    vec3 dir = normalize(position);
    vec3 flowA = dir * (uFreq * 0.82) + vec3(t * 0.4, -t * 0.3, t * 0.24) + uPhase;
    vec3 flowB = dir * (uFreq * 1.46) - vec3(t * 0.52, t * 0.36, -t * 0.2) + uPhase * 1.73;
    float wave = gyroid(flowA) * 0.64 + gyroid(flowB) * 0.36;

    vec3 displaced = position + normal * (wave * uDisplace);
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);

    vObjDir = dir;
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    vWave = wave;

    gl_Position = projectionMatrix * mvPos;
  }
`

const FLUID_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uFreq;
  uniform float uSpeed;
  uniform float uEdgeSoftness;
  uniform float uThicknessPower;
  uniform float uMeniscusStrength;
  uniform float uOpacity;
  uniform vec3 uColorCore;
  uniform vec3 uColorMid;
  uniform vec3 uColorRim;

  varying vec3 vObjDir;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vWave;

  float gyroid(vec3 p) {
    return dot(sin(p), cos(p.yzx));
  }

  void main() {
    float t = uTime * uSpeed;
    vec3 dir = normalize(vObjDir);
    float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);

    // Domain-warped 3D convection eddies evoking a continuous swirling fluid medium
    vec3 p = dir * uFreq + vec3(t * 0.32, -t * 0.45, t * 0.21) + uPhase;
    vec3 warp = vec3(
      gyroid(p + vec3(1.3, 0.0, 0.7)),
      gyroid(p + vec3(-0.6, 2.1, -0.9)),
      gyroid(p + vec3(0.4, -1.5, 1.8))
    );
    float f1 = gyroid(p + warp * 0.48) * 0.5 + 0.5;
    float f2 = gyroid(dir * (uFreq * 1.95) - warp * 0.58 - vec3(0.0, t * 0.58, t * 0.26) + uPhase) * 0.5 + 0.5;
    float swirl = clamp(f1 * 0.64 + f2 * 0.36, 0.0, 1.0);
    float current = smoothstep(0.24, 0.84, swirl);

    float thickness = pow(ndotv, uThicknessPower);
    float edgeBand = smoothstep(0.02, 0.26, ndotv) * (1.0 - smoothstep(0.26, 0.68, ndotv));
    float meniscus = edgeBand * (0.38 + 0.62 * current) * uMeniscusStrength;
    float crest = smoothstep(-0.65, 0.95, vWave) * 0.36 + current * 0.64;

    vec3 color = mix(uColorCore, uColorMid, clamp(thickness * 0.45 + current * 0.58, 0.0, 1.0));
    color = mix(color, uColorRim, clamp(edgeBand * 0.56 + crest * 0.3, 0.0, 1.0));

    float silhouette = smoothstep(0.0, uEdgeSoftness, ndotv + vWave * 0.055);
    float density = (thickness * (0.34 + 0.66 * current) + meniscus) * silhouette;
    float alpha = clamp(density * uOpacity, 0.0, 0.72);

    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color, alpha);
  }
`

/**
 * Creates a lightweight procedural 3D volumetric fluid shader material driven by
 * domain-warped gyroid harmonics. Shared by Dalton's subtle caloric atmosphere and
 * Thomson's continuous sphere of positive electrification.
 */
export function createVolumetricFluidMaterial(
  options: VolumetricFluidOptions,
): THREE.ShaderMaterial {
  const uniforms: VolumetricFluidUniforms = {
    uTime: { value: 0 },
    uPhase: { value: options.phase },
    uDisplace: { value: options.displace },
    uFreq: { value: options.freq ?? 2.85 },
    uSpeed: { value: options.speed ?? 1.0 },
    uEdgeSoftness: { value: options.edgeSoftness ?? 0.24 },
    uThicknessPower: { value: options.thicknessPower ?? 1.32 },
    uMeniscusStrength: { value: options.meniscusStrength ?? 0.48 },
    uOpacity: { value: options.opacity },
    uColorCore: { value: new THREE.Color(options.coreHex) },
    uColorMid: { value: new THREE.Color(options.midHex) },
    uColorRim: { value: new THREE.Color(options.rimHex) },
  }
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FLUID_VERTEX_SHADER,
    fragmentShader: FLUID_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: options.side,
  })
}

export function setVolumetricFluidColors(
  material: THREE.ShaderMaterial,
  coreHex: number,
  midHex: number,
  rimHex: number,
): void {
  const uniforms = material.uniforms as VolumetricFluidUniforms
  uniforms.uColorCore.value.setHex(coreHex)
  uniforms.uColorMid.value.setHex(midHex)
  uniforms.uColorRim.value.setHex(rimHex)
}
