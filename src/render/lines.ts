/**
 * Straight strokes that change every frame (goals and their nets follow the perspective): one
 * mesh with room for a fixed number of them, so drawing them reserves no memory.
 */
import { Buffer, BufferUsage, Geometry, Mesh, Shader } from 'pixi.js';

const VERTEX = /* glsl */ `
in vec2 aPosition;
in vec4 aColor;
out vec4 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vColor = vec4(aColor.rgb * aColor.a, aColor.a);
}
`;
const FRAGMENT = /* glsl */ `
precision mediump float;
in vec4 vColor;
out vec4 finalColor;
void main() { finalColor = vColor; }
`;

const FLOATS = 6;

export class StrokeMesh {
  readonly view: Mesh<Geometry, Shader>;
  private readonly data: Float32Array;
  private readonly buffer: Buffer;
  private count = 0;

  constructor(private readonly capacity: number) {
    this.data = new Float32Array(capacity * 4 * FLOATS);
    const index = new Uint32Array(capacity * 6);
    for (let i = 0; i < capacity; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    this.buffer = new Buffer({ data: this.data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    const geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.buffer, format: 'float32x2', stride: FLOATS * 4, offset: 0 },
        aColor: { buffer: this.buffer, format: 'float32x4', stride: FLOATS * 4, offset: 8 },
      },
      indexBuffer: index,
    });
    this.view = new Mesh({ geometry, shader: Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT, name: 'wis-strokes' }, resources: {} }) });
  }

  begin(): void {
    this.count = 0;
  }

  stroke(ax: number, ay: number, bx: number, by: number, width: number, color: number, alpha = 1): void {
    if (this.count >= this.capacity) return;
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const nx = ((ay - by) / length) * width * 0.5;
    const ny = ((bx - ax) / length) * width * 0.5;
    const d = this.data;
    let o = this.count++ * 4 * FLOATS;
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    for (let i = 0; i < 4; i++) {
      const end = i === 1 || i === 3;
      const sign = i < 2 ? 1 : -1;
      d[o++] = (end ? bx : ax) + nx * sign;
      d[o++] = (end ? by : ay) + ny * sign;
      d[o++] = r;
      d[o++] = g;
      d[o++] = b;
      d[o++] = alpha;
    }
  }

  end(): void {
    // What is left from the last frame collapses to nothing.
    this.data.fill(0, this.count * 4 * FLOATS);
    this.buffer.update();
  }
}
