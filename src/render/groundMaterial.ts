import { MeshStandardMaterial, type Texture } from 'three';

const NOISE = /* glsl */ `
varying vec3 vRrWorldPos;
varying vec3 vRrWorldNormal;
float rrHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rrNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rrHash(i), rrHash(i + vec2(1, 0)), u.x), mix(rrHash(i + vec2(0, 1)), rrHash(i + vec2(1, 1)), u.x), u.y);
}`;

/**
 * Sol : photo aérienne + détail procédural en coordonnées monde (grain fin à 0,1-0,5 m, variations à 3 m)
 * qui casse le flou de la photo vue à hauteur de voiture, et teinte rocheuse sur les fortes pentes.
 */
export function createGroundMaterial(map: Texture | null): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ color: map ? '#ffffff' : '#7a8f5a', map, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRrWorldPos;\nvarying vec3 vRrWorldNormal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRrWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRrWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 wp = vRrWorldPos.xz;
        float d = 0.80 + 0.20 * rrNoise(wp * 2.3) + 0.10 * (rrNoise(wp * 0.33) - 0.5) + 0.10 * (rrNoise(wp * 9.0) - 0.5);
        float slope = 1.0 - clamp(vRrWorldNormal.y, 0.0, 1.0);
        float rock = smoothstep(0.30, 0.55, slope);
        diffuseColor.rgb = mix(diffuseColor.rgb * d, vec3(0.45, 0.43, 0.40) * d, rock * 0.55);`);
  };
  mat.customProgramCacheKey = () => 'rr-ground-v1';
  return mat;
}
