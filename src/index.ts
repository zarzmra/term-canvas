export { BrailleBuffer, BRAILLE_BITS, type RGB } from "./core/braille-buffer.ts";
export {
  line, circle, fillCircle, rect, fillRect,
  cubicBezier, quadBezier, cubicPoint, polygon, fillPolygon, type Plot,
} from "./core/rasterizer.ts";
export {
  clamp, lerp, smoothstep, vec2, vec3, mat3, noise2D, fbm2D,
  type Vec2, type Vec3, type Mat3,
} from "./core/math.ts";
export {
  renderShader, BAYER_4X4, wavesShader, plasmaShader, gradientShader,
  VERTEX_GLSL, fragmentGLSL, WAVES_GLSL, PLASMA_GLSL,
  type ShaderFn, type ShaderRenderOptions,
} from "./core/shader.ts";
