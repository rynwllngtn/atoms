import * as THREE from 'three'

const TEXTURE_KEYS = [
    'map',
    'alphaMap',
    'aoMap',
    'bumpMap',
    'displacementMap',
    'emissiveMap',
    'envMap',
    'lightMap',
    'metalnessMap',
    'normalMap',
    'roughnessMap',
] as const

function disposeMaterial(
    material: THREE.Material,
    disposedMaterials: Set<THREE.Material>,
    disposedTextures: Set<THREE.Texture>,
): void {
    if (disposedMaterials.has(material)) return
    disposedMaterials.add(material)

    const record = material as unknown as Record<string, unknown>
    for (const key of TEXTURE_KEYS) {
        const candidate = record[key]
        if (candidate instanceof THREE.Texture && !disposedTextures.has(candidate)) {
            disposedTextures.add(candidate)
            candidate.dispose()
        }
    }

    material.dispose()
}

/**
 * Releases all unique BufferGeometries, Materials, and bound Textures within a subtree,
 * then clears the root's child list.
 */
export function disposeObjectTree(root: THREE.Object3D): void {
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    const textures = new Set<THREE.Texture>()

    root.traverse((node) => {
        if (
            node instanceof THREE.Mesh ||
            node instanceof THREE.Points ||
            node instanceof THREE.Line ||
            node instanceof THREE.Sprite
        ) {
            if (node.geometry instanceof THREE.BufferGeometry) {
                geometries.add(node.geometry)
            }
            if (Array.isArray(node.material)) {
                for (const mat of node.material) {
                    if (mat instanceof THREE.Material) {
                        disposeMaterial(mat, materials, textures)
                    }
                }
            } else if (node.material instanceof THREE.Material) {
                disposeMaterial(node.material, materials, textures)
            }
        }
    })

    for (const geometry of geometries) {
        geometry.dispose()
    }

    root.clear()
}
