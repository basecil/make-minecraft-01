// DWINDLE's own WebGL2 voxel renderer: one sky pass (dusk gradient + sun), one
// lit pass for the island mesh, a wireframe pass for the aimed block and a
// point pass for break/collapse particles. No library, no textures, no network.
//
// The world is Y-up and block-aligned. A mesh is an interleaved Float32Array:
//   px py pz  nx ny nz  r g b  emissive
// ten floats per vertex; triangles only.

import { clamp, multiply, perspective, viewMatrix } from './math.js';

const SKY_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p * 2.0 - 1.0;
  gl_Position = vec4(vUv, 0.999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyLow;
uniform vec3 uGround;
uniform vec3 uSunColor;
uniform vec3 uSunView;
uniform float uTanHalf;
uniform float uAspect;
uniform float uTime;

void main() {
  float h = vUv.y;
  vec3 sky;
  if (h >= 0.0) {
    float t = pow(clamp(h, 0.0, 1.0), 0.62);
    sky = mix(uSkyLow, uSkyTop, t);
    sky = mix(sky, uSkyMid, smoothstep(0.05, 0.5, t) * (1.0 - smoothstep(0.5, 0.98, t)));
  } else {
    sky = mix(uSkyLow, uGround, smoothstep(0.0, 0.4, -h));
  }
  vec3 ray = normalize(vec3(vUv.x * uAspect * uTanHalf, vUv.y * uTanHalf, -1.0));
  float sd = max(dot(ray, normalize(uSunView)), 0.0);
  float bands = 0.97 + 0.03 * sin(vUv.y * 19.0 + uTime * 0.15);
  sky += uSunColor * pow(sd, 260.0) * 1.5;
  sky += uSunColor * pow(sd, 7.0) * 0.2;
  sky *= bands;
  outColor = vec4(sky, 1.0);
}`;

const VOXEL_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aEmissive;
uniform mat4 uViewProj;
uniform vec3 uEye;
out vec3 vColor;
out vec3 vNormal;
out vec3 vWorld;
out float vEmissive;
out float vDist;
void main() {
  vColor = aColor;
  vNormal = aNormal;
  vWorld = aPos;
  vEmissive = aEmissive;
  vDist = length(aPos - uEye);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const VOXEL_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in vec3 vNormal;
in vec3 vWorld;
in float vEmissive;
in float vDist;
out vec4 outColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyLight;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uTime;
uniform vec3 uEye;

void main() {
  vec3 n = normalize(vNormal);
  float wrap = max(dot(n, normalize(uSunDir)), 0.0);
  float bounce = max(dot(n, vec3(0.0, -1.0, 0.0)), 0.0);
  vec3 light = uSkyLight * (0.52 + 0.48 * max(n.y, 0.0))
             + uSunColor * wrap * 0.95
             + vec3(0.9, 0.45, 0.32) * bounce * 0.16;
  vec3 color = vColor * light;

  // A little per-face grain so large flat faces do not read as plastic.
  float grain = 0.94 + 0.06 * fract(sin(dot(floor(vWorld * 7.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  color *= grain;

  // The heart-gem pulses; emissive vertices ignore most of the shading. The
  // glow is scaled just below 1 so a close-up gem keeps its cyan hue instead
  // of clipping every channel to white.
  float pulse = 0.75 + 0.25 * sin(uTime * 2.2);
  vec3 glow = min(vColor * (0.80 + 0.22 * pulse) + vec3(0.0, 0.05, 0.08) * pulse, vec3(0.97));
  color = mix(color, glow, clamp(vEmissive, 0.0, 1.0));

  float fog = smoothstep(uFogNear, uFogFar, vDist);
  color = mix(color, uFogColor, fog * 0.92);
  outColor = vec4(color, 1.0);
}`;

const LINE_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
uniform vec3 uOffset;
uniform float uScale;
void main() {
  gl_Position = uViewProj * vec4(aPos * uScale + uOffset, 1.0);
}`;

const LINE_FS = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec3 uColor;
void main() { outColor = vec4(uColor, 0.95); }`;

const POINT_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aSize;
uniform mat4 uViewProj;
uniform float uPixels;
out vec3 vColor;
void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * uPixels / max(clip.w, 0.35), 1.0, 26.0);
  vColor = aColor;
}`;

const POINT_FS = `#version 300 es
precision highp float;
in vec3 vColor;
out vec4 outColor;
void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r = length(d);
  if (r > 0.5) discard;
  float a = smoothstep(0.5, 0.28, r);
  outColor = vec4(vColor, a);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`shader compile failed: ${log}`);
  }
  return shader;
}

function program(gl, vsSource, fsSource) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`program link failed: ${gl.getProgramInfoLog(prog)}`);
  }
  const uniforms = {};
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(prog, i);
    uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog, info.name);
  }
  return { prog, uniforms };
}

const HIGHLIGHT_EDGES = (() => {
  const corners = [
    [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
    [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1],
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const data = new Float32Array(edges.length * 2 * 3);
  let at = 0;
  for (const [a, b] of edges) {
    data.set(corners[a], at); at += 3;
    data.set(corners[b], at); at += 3;
  }
  return data;
})();

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    depth: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  if (!gl) throw new Error('WebGL2 is not available in this browser');

  const sky = program(gl, SKY_VS, SKY_FS);
  const voxel = program(gl, VOXEL_VS, VOXEL_FS);
  const line = program(gl, LINE_VS, LINE_FS);
  const point = program(gl, POINT_VS, POINT_FS);

  const skyVao = gl.createVertexArray();

  const meshVao = gl.createVertexArray();
  const meshBuffer = gl.createBuffer();
  gl.bindVertexArray(meshVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
  const stride = 10 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 36);
  gl.bindVertexArray(null);

  const lineVao = gl.createVertexArray();
  const lineBuffer = gl.createBuffer();
  gl.bindVertexArray(lineVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, HIGHLIGHT_EDGES, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const ghostVao = gl.createVertexArray();
  const ghostBuffer = gl.createBuffer();
  gl.bindVertexArray(ghostVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, ghostBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 36);
  gl.bindVertexArray(null);
  let ghostCount = 0;

  const pointVao = gl.createVertexArray();
  const pointBuffer = gl.createBuffer();
  gl.bindVertexArray(pointVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
  gl.bindVertexArray(null);

  // A VAO keeps its own attribute -> buffer bindings, so the glow needs its
  // own array object; sharing the particle one would upload into the wrong
  // buffer and draw nothing.
  const glowVao = gl.createVertexArray();
  const glowBuffer = gl.createBuffer();
  gl.bindVertexArray(glowVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, glowBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
  gl.bindVertexArray(null);

  const proj = new Float32Array(16);
  const view = new Float32Array(16);
  const viewProj = new Float32Array(16);

  const state = {
    width: 1,
    height: 1,
    dpr: 1,
    eye: [0, 0, 0],
    yaw: 0,
    pitch: 0,
    fov: 68 * Math.PI / 180,
    near: 0.06,
    far: 240,
    vertexCount: 0,
    fogNear: 34,
    fogFar: 128,
    sunDir: [0.55, 0.34, 0.42],
    sunView: [0, 0, 1],
    time: 0,
    skyTop: [0.14, 0.11, 0.27],
    skyMid: [0.42, 0.2, 0.37],
    skyLow: [0.93, 0.58, 0.34],
    ground: [0.16, 0.1, 0.18],
    sunColor: [1.0, 0.66, 0.36],
    skyLight: [0.52, 0.56, 0.78],
    fogColor: [0.72, 0.42, 0.36],
    // Draw counters: the harness uses these to prove a pass actually ran.
    drawn: { highlight: 0, particles: 0, glow: 0, ghost: 0 },
  };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    state.dpr = dpr;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    state.width = width;
    state.height = height;
    gl.viewport(0, 0, width, height);
  }

  function setCamera(eye, yaw, pitch) {
    state.eye = eye;
    state.yaw = yaw;
    state.pitch = pitch;
  }

  function setMesh(mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
    state.vertexCount = mesh.vertices.length / 10;
  }

  function frame(time) {
    state.time = time;
    resize();
    const aspect = state.width / state.height;
    perspective(proj, state.fov, aspect, state.near, state.far);
    viewMatrix(view, state.eye, state.yaw, state.pitch);
    multiply(viewProj, proj, view);

    const d = state.sunDir;
    // Sun direction in view space, using the same basis as viewMatrix: the
    // camera looks down -Z, so z is minus the dot with forward.
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
    const fx = -sy * cp, fy = sp, fz = -cy * cp;
    let rx = -fz, rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    state.sunView = [
      rx * d[0] + rz * d[2],
      ux * d[0] + uy * d[1] + uz * d[2],
      -(fx * d[0] + fy * d[1] + fz * d[2]),
    ];
  }

  function drawSky() {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(sky.prog);
    gl.bindVertexArray(skyVao);
    const u = sky.uniforms;
    gl.uniform3fv(u.uSkyTop, state.skyTop);
    gl.uniform3fv(u.uSkyMid, state.skyMid);
    gl.uniform3fv(u.uSkyLow, state.skyLow);
    gl.uniform3fv(u.uGround, state.ground);
    gl.uniform3fv(u.uSunColor, state.sunColor);
    gl.uniform3fv(u.uSunView, state.sunView);
    gl.uniform1f(u.uTanHalf, Math.tan(state.fov / 2));
    gl.uniform1f(u.uAspect, state.width / state.height);
    gl.uniform1f(u.uTime, state.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  /** Shared draw for the static island mesh and the loose falling cubes. */
  function drawVoxels(vao, count) {
    if (count === 0) return;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(voxel.prog);
    gl.bindVertexArray(vao);
    const u = voxel.uniforms;
    gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    gl.uniform3fv(u.uEye, state.eye);
    gl.uniform3fv(u.uSunDir, state.sunDir);
    gl.uniform3fv(u.uSunColor, state.sunColor);
    gl.uniform3fv(u.uSkyLight, state.skyLight);
    gl.uniform3fv(u.uFogColor, state.fogColor);
    gl.uniform1f(u.uFogNear, state.fogNear);
    gl.uniform1f(u.uFogFar, state.fogFar);
    gl.uniform1f(u.uTime, state.time);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.bindVertexArray(null);
  }

  function drawWorld() {
    drawVoxels(meshVao, state.vertexCount);
  }

  /** Rim blocks tumbling into the void are drawn from their own buffer. */
  function setGhostMesh(mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, ghostBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
    ghostCount = mesh.vertices.length / 10;
  }

  function drawGhost() {
    if (ghostCount === 0) return;
    state.drawn.ghost++;
    drawVoxels(ghostVao, ghostCount);
  }

  /**
   * Soft additive halo for the heart-gem: a few stacked points down the line of
   * sight to the gem, drawn without depth so it reads as light, not geometry.
   */
  function drawGlow(points, depthTest = true) {
    if (!points || points.length === 0) return;
    state.drawn.glow++;
    if (depthTest) gl.enable(gl.DEPTH_TEST);
    else gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, glowBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.DYNAMIC_DRAW);
    gl.useProgram(point.prog);
    gl.bindVertexArray(glowVao);
    const u = point.uniforms;
    gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    gl.uniform1f(u.uPixels, state.height / (2 * Math.tan(state.fov / 2)));
    gl.drawArrays(gl.POINTS, 0, points.length / 7);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
  }

  function drawHighlight(block, color, grow = 0.004) {
    if (!block) return;
    state.drawn.highlight++;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(line.prog);
    gl.bindVertexArray(lineVao);
    const u = line.uniforms;
    gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    gl.uniform3f(u.uOffset, block[0] - grow, block[1] - grow, block[2] - grow);
    gl.uniform1f(u.uScale, 1 + grow * 2);
    gl.uniform3fv(u.uColor, color);
    gl.drawArrays(gl.LINES, 0, HIGHLIGHT_EDGES.length / 3);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
  }

  function drawParticles(data, count) {
    if (count <= 0) return;
    state.drawn.particles++;
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 7), gl.DYNAMIC_DRAW);
    gl.useProgram(point.prog);
    gl.bindVertexArray(pointVao);
    const u = point.uniforms;
    gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    gl.uniform1f(u.uPixels, state.height / (2 * Math.tan(state.fov / 2)));
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }

  function clear() {
    gl.clearColor(state.skyLow[0], state.skyLow[1], state.skyLow[2], 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /** Project a world point to CSS pixels: [x, y, ndcDepth]. Used by the
   * screenshot/verification harness to aim at a real block centre. */
  function project(point) {
    const v = viewProj;
    const x = point[0], y = point[1], z = point[2];
    const cx = v[0] * x + v[4] * y + v[8] * z + v[12];
    const cy = v[1] * x + v[5] * y + v[9] * z + v[13];
    const cw = v[3] * x + v[7] * y + v[11] * z + v[15];
    if (Math.abs(cw) < 1e-6) return null;
    return [
      ((cx / cw) * 0.5 + 0.5) * state.width / state.dpr,
      (1 - ((cy / cw) * 0.5 + 0.5)) * state.height / state.dpr,
      cw,
    ];
  }

  return {
    gl, state, resize, setCamera, setMesh, frame, drawSky, drawWorld, drawHighlight,
    drawParticles, setGhostMesh, drawGhost, drawGlow, project, clear,
  };
}
