import {
  ACESFilmicToneMapping, Color, DirectionalLight, FogExp2, HemisphereLight, MathUtils, PMREMGenerator, Scene, Vector3, WebGLRenderer,
} from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { pickSunTime, sunDirection, sunPosition } from './sun';

const SKY_SIZE = 20_000;
const SHADOW_HALF = 70;

/**
 * Ciel physique (diffusion atmosphérique), soleil à sa position réelle (date, heure, lieu),
 * éclairage d'environnement tiré du ciel, brume qui bleuit les lointains, rendu « cinéma ».
 */
export function setupLighting(scene: Scene, renderer: WebGLRenderer, lat: number, lon: number, when = new Date()) {
  const t = pickSunTime(when, lat, lon);
  const { azimuth, elevation } = sunPosition(t, lat, lon);
  const dir = new Vector3(...sunDirection(azimuth, elevation));

  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const sky = new Sky();
  sky.scale.setScalar(SKY_SIZE);
  const u = sky.material.uniforms;
  u.turbidity.value = 4;
  u.rayleigh.value = 1.4;
  u.mieCoefficient.value = 0.004;
  u.mieDirectionalG.value = 0.8;
  u.sunPosition.value.copy(dir);
  scene.add(sky);

  // Éclairage d'environnement (reflets, lumière d'ambiance) calculé à partir du ciel.
  const pmrem = new PMREMGenerator(renderer);
  const envScene = new Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(1000);
  Object.assign(envSky.material.uniforms.sunPosition.value, dir);
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG'] as const) envSky.material.uniforms[k].value = u[k].value;
  envScene.add(envSky);
  const env = pmrem.fromScene(envScene).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.9;
  pmrem.dispose();

  // Lumière du soleil : plus chaude quand il est bas.
  const warm = MathUtils.clamp(1 - elevation / (35 * MathUtils.DEG2RAD), 0, 1);
  const sunColor = new Color('#fff6ea').lerp(new Color('#ffb46b'), warm * 0.7);
  const sun = new DirectionalLight(sunColor, 3.2 - warm * 1.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  const sc = sun.shadow.camera;
  sc.left = -SHADOW_HALF; sc.right = SHADOW_HALF; sc.top = SHADOW_HALF; sc.bottom = -SHADOW_HALF; sc.near = 1; sc.far = 600;
  scene.add(sun, sun.target, new HemisphereLight("#cfe3ff", "#5a5040", 0.5));

  // Brume exponentielle couleur d'horizon : bleuit les reliefs lointains.
  const haze = new Color('#a9bfd6').lerp(new Color('#e8c7a2'), warm * 0.5);
  scene.fog = new FogExp2(haze, 0.00006);
  scene.background = haze;

  /** Le soleil (et sa zone d'ombre) suit la voiture. */
  const follow = (x: number, y: number, z: number) => {
    sun.position.set(x + dir.x * 300, y + dir.y * 300, z + dir.z * 300);
    sun.target.position.set(x, y, z);
  };
  return { sun, follow, time: t, elevation, dispose: () => env.dispose() };
}
