// โทนสีภาพ + ปรับผิวเนียน — ใช้ตัวประมวลผลเดียวกันทั้งภาพสดและภาพที่ถ่ายแล้ว จึงได้ผลตรงกับที่เห็นบนจอ
// ทำด้วย WebGL ไม่ใช้ ctx.filter เพราะ Safari (iPad/iPhone) รุ่นที่ยังใช้กันอยู่มากไม่รองรับ ภาพที่ได้จะไม่ติดฟิลเตอร์
// เครื่องที่ไม่มี WebGL จะใช้การคำนวณทีละพิกเซลแทน (ได้โทนสี แต่ไม่มีปรับผิว)

/** เมทริกซ์สี 3×4 (แถวละ r g b offset) ค่าสี 0..1 */
type M = number[];
const mul = (a: M, b: M): M => {
  const o: M = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) o.push(a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0));
  }
  return o;
};
const chain = (...ms: M[]) => ms.reduce((acc, m) => mul(m, acc));
const gain = (r: number, g = r, b = r, o = 0): M => [r, 0, 0, o, 0, g, 0, o, 0, 0, b, o];
const contrast = (c: number) => gain(c, c, c, 0.5 - c / 2);
const saturate = (s: number): M => {
  const [r, g, b] = [0.213 * (1 - s), 0.715 * (1 - s), 0.072 * (1 - s)];
  return [r + s, g, b, 0, r, g + s, b, 0, r, g, b + s, 0];
};

export type Look = { id: string; name: string; m: M; vignette: number; grain: number; smooth?: number };
export const LOOKS: Look[] = [
  { id: "natural", name: "ธรรมชาติ", m: gain(1), vignette: 0, grain: 0 },
  { id: "bright", name: "สดใส", m: chain(gain(1.08), contrast(1.06), saturate(1.22)), vignette: 0, grain: 0 },
  { id: "glow", name: "ผิวออร่า", m: chain(gain(1.12, 1.09, 1.08), contrast(0.94), saturate(1.04), gain(1, 1, 1, 0.02)), vignette: 0, grain: 0, smooth: 0.25 },
  { id: "seoul", name: "โซลคูล", m: chain(gain(1.05, 1.08, 1.13), contrast(0.92), saturate(0.88), gain(1, 1, 1, 0.03)), vignette: 0, grain: 0 },
  { id: "peach", name: "พีชอุ่น", m: chain(gain(1.12, 1.03, 0.94), contrast(0.98), saturate(1.08)), vignette: 0, grain: 0 },
  { id: "pink", name: "ชมพูฝัน", m: chain(gain(1.1, 0.99, 1.07), contrast(0.9), saturate(1.02), gain(1, 1, 1, 0.03)), vignette: 0, grain: 0 },
  { id: "film", name: "ฟิล์มเก่า", m: chain(saturate(0.78), gain(1.1, 1.02, 0.84), contrast(0.92), gain(1, 1, 1, 0.03)), vignette: 0.45, grain: 0.09 },
  { id: "mono", name: "ขาวดำ", m: chain(saturate(0), gain(1.06), contrast(1.08)), vignette: 0, grain: 0.03 },
  { id: "noir", name: "นัวร์", m: chain(saturate(0), contrast(1.4)), vignette: 0.7, grain: 0.08 },
];
export const lookById = (id: string) => LOOKS.find((l) => l.id === id) ?? LOOKS[0];

export type Source = HTMLVideoElement | HTMLCanvasElement;
export type Crop = { x: number; y: number; w: number; h: number };

/** กรอบตัดกึ่งกลางให้ได้สัดส่วน aspect */
export function centerCrop(sw: number, sh: number, aspect: number): Crop {
  const w = Math.min(sw, sh * aspect);
  const h = w / aspect;
  return { x: (sw - w) / 2, y: (sh - h) / 2, w, h };
}

const VERT = `attribute vec2 p; varying vec2 v; void main(){ v = p*.5+.5; gl_Position = vec4(p,0.,1.); }`;
const FRAG = `precision highp float;
varying vec2 v; uniform sampler2D t; uniform vec4 crop; uniform float mirror; uniform vec2 px;
uniform mat3 m; uniform vec3 o; uniform float smoothAmt, vig, grain;
vec3 at(vec2 q){ return texture2D(t, q).rgb; }
void main(){
  vec2 q = vec2(mirror > .5 ? 1.-v.x : v.x, 1.-v.y);
  vec2 uv = crop.xy + q*crop.zw;
  vec3 c = at(uv);
  if (smoothAmt > 0.) {
    // เบลอเฉพาะพิกเซลที่สีใกล้กัน (ขอบตา ผม เส้นขอบยังคม) และเฉพาะโทนสีผิว
    vec3 sum = c; float tot = 1.;
    for (int i = 0; i < 24; i++) {
      float fi = float(i);
      float a = fi*2.39996; float r = sqrt((fi+1.)/24.);
      vec3 s = at(uv + vec2(cos(a), sin(a))*r*px);
      vec3 d = s-c; float w = exp(-dot(d,d)*90.);
      sum += s*w; tot += w;
    }
    float cb = dot(c, vec3(-.169,-.331,.5)); float cr = dot(c, vec3(.5,-.419,-.081));
    float skin = smoothstep(.0,.045,cr)*(1.-smoothstep(.2,.28,cr))*(1.-smoothstep(-.01,.05,cb));
    c = mix(c, sum/tot, smoothAmt*skin);
  }
  c = clamp(m*c+o, 0., 1.);
  float d = distance(v, vec2(.5));
  c *= 1.-vig*smoothstep(.35,.8,d);
  c += (fract(sin(dot(floor(v*700.), vec2(12.9898,78.233)))*43758.5453)-.5)*grain;
  gl_FragColor = vec4(c,1.);
}`;

export class LookRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  constructor(canvas = document.createElement("canvas")) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, alpha: false, antialias: false });
    if (gl) this.setup(gl);
    if (!this.prog && !gl) this.ctx = canvas.getContext("2d", { willReadFrequently: true });
    // GPU ถูกยึดคืน (สลับแอปนานๆ บนมือถือ) — สร้างใหม่เมื่อได้คืน
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.prog = null;
    });
    canvas.addEventListener("webglcontextrestored", () => gl && this.setup(gl));
  }

  private setup(gl: WebGLRenderingContext) {
    const prog = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VERT],
      [gl.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const s = gl.createShader(type);
      if (!s) return;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    this.gl = gl;
    this.prog = prog;
  }

  /** คืน false = วาดไม่ได้ (GPU หลุด) */
  render(src: Source, sw: number, sh: number, crop: Crop, mirror: boolean, w: number, h: number, look: Look, smooth: number): boolean {
    const { canvas, gl, prog, ctx } = this;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const m = look.m;
    if (gl && prog) {
      const u = (n: string) => gl.getUniformLocation(prog, n);
      const amt = Math.min(1, smooth > 0 ? smooth + (look.smooth ?? 0) : 0);
      const r = Math.min(crop.w, crop.h) * 0.011;
      gl.viewport(0, 0, w, h);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
      gl.uniform4f(u("crop"), crop.x / sw, crop.y / sh, crop.w / sw, crop.h / sh);
      gl.uniform1f(u("mirror"), mirror ? 1 : 0);
      gl.uniform2f(u("px"), r / sw, r / sh);
      gl.uniformMatrix3fv(u("m"), false, [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]]);
      gl.uniform3f(u("o"), m[3], m[7], m[11]);
      gl.uniform1f(u("smoothAmt"), amt);
      gl.uniform1f(u("vig"), look.vignette);
      gl.uniform1f(u("grain"), look.grain);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    }
    if (!ctx) return false;
    ctx.save();
    if (mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
    ctx.restore();
    if (look.id !== "natural") {
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
        d[i] = m[0] * r + m[1] * g + m[2] * b + m[3] * 255;
        d[i + 1] = m[4] * r + m[5] * g + m[6] * b + m[7] * 255;
        d[i + 2] = m[8] * r + m[9] * g + m[10] * b + m[11] * 255;
      }
      ctx.putImageData(img, 0, 0);
    }
    return true;
  }
}
