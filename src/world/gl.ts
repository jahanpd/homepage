/**
 * A very small WebGL2 renderer for the world: instanced cubes and balls, the icon's box,
 * and pools of colour on the page. Everything is shaded with four tones per colour and an
 * ordered dither, drawn at about one pixel per CSS pixel, to match the grain of the icon.
 */
import { boxMesh, skinPixels, SKIN_COLORS } from "./box"
import { FLESH, type Flesh } from "./flesh"

const C45 = Math.SQRT1_2, ELEVATION = 40 * Math.PI / 180
const SIN = Math.sin(ELEVATION), COS = Math.cos(ELEVATION)
/** CSS pixels per unit when the 3D box is exactly the size of the 200px icon. */
export const ICON_SCALE = 19.04

export type Point = { x: number, y: number, z: number }
export type Flat = { x: number, y: number }
/** World to page, in units, y down. +x is right-and-down, +z is left-and-down. */
export const flatten = (x: number, y: number, z: number): Flat => ({ x: (x - z) * C45, y: (x + z) * C45 * SIN - y * COS })
/** Page to the floor of the world. */
export const unflatten = ({ x, y }: Flat): { x: number, z: number } => {
	const across = x / C45, down = y / (C45 * SIN)
	return { x: (down + across) / 2, z: (down - across) / 2 }
}

/** A 3x4 transform. Each call returns a new one, applied after (inside) the current one. */
export class M {
	constructor(readonly m: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]) {}
	t(x: number, y: number, z: number) {
		const m = this.m.slice()
		for (let i = 0; i < 3; i++) m[9 + i] += m[i] * x + m[3 + i] * y + m[6 + i] * z
		return new M(m)
	}
	s(x: number, y = x, z = x) {
		const m = this.m.slice()
		for (let i = 0; i < 3; i++) { m[i] *= x; m[3 + i] *= y; m[6 + i] *= z }
		return new M(m)
	}
	private turn(a: number, from: number, to: number) {
		const m = this.m.slice(), c = Math.cos(a), s = Math.sin(a)
		for (let i = 0; i < 3; i++) {
			const p = this.m[from + i], q = this.m[to + i]
			m[from + i] = c * p + s * q
			m[to + i] = c * q - s * p
		}
		return new M(m)
	}
	rx(a: number) { return this.turn(a, 3, 6) }
	ry(a: number) { return this.turn(a, 6, 0) }
	rz(a: number) { return this.turn(a, 0, 3) }
	at(): Point { return { x: this.m[9], y: this.m[10], z: this.m[11] } }
}

export type Camera = {
	/** What the camera looks at, in flattened units. */
	x: number, y: number
	/** CSS pixels per unit. */
	scale: number
	/** Where on screen that point appears, in CSS pixels. */
	atX: number, atY: number
}

const HEAD = `#version 300 es
precision highp float; precision highp int;
uniform vec4 uCam; uniform vec4 uIso;
uniform highp sampler2D uRamp; uniform ivec2 uAnchor;
`
const PROJECT = `
vec4 project(vec3 p){
  vec2 s=vec2((p.x-p.z)*uIso.x, -(p.x+p.z)*uIso.y+p.y*uIso.z);
  float d=(p.x+p.z)*.5417+p.y*.6428;
  return vec4((s-uCam.xy)*uCam.zw, -d*uIso.w, 1.);
}
float lightOf(vec3 n){ return .30+.36*max(n.y,0.)+.16*max(n.z,0.)+.06*max(n.x,0.)-.2*max(-n.y,0.); }
`
const DITHER = `
float threshold(){ ivec2 p=ivec2(gl_FragCoord.xy)+uAnchor; int v=0;
  for(int i=0;i<2;i++){ int x=(p.x>>i)&1, y=(p.y>>i)&1; v|=((x^y)<<1|y)<<(2*(1-i)); } return (float(v)+.5)/16.; }
vec4 tone(float level,int mat){ return texelFetch(uRamp, ivec2(clamp(int(floor(clamp(level,0.,1.)*3.+threshold())),0,3),mat),0); }
`
const SOLID_VS = `
in vec3 aPos; in vec3 aNor; in vec3 iX,iY,iZ,iT,iM; uniform float uLine; out float vL; flat out int vMat; ${PROJECT}
void main(){
  if(uLine>0. && iM.z<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 n=normalize(iX/dot(iX,iX)*aNor.x+iY/dot(iY,iY)*aNor.y+iZ/dot(iZ,iZ)*aNor.z);
  vec3 p=iX*aPos.x+iY*aPos.y+iZ*aPos.z+iT+n*uLine*iM.z;
  vL=lightOf(n)+iM.y; vMat=int(iM.x); gl_Position=project(p); }`
const SOLID_FS = `
in float vL; flat in int vMat; uniform float uLine; out vec4 o; ${DITHER}
void main(){ o = uLine>0. ? vec4(.063,.043,.24,1.) : tone(vL,vMat); }`
const BOX_VS = `
in vec3 aPos; in vec3 aNor; in vec3 aUv; uniform mat4 uPart[8]; out vec2 vUv; out float vL; flat out int vMat; ${PROJECT}
void main(){ mat4 m=uPart[int(aUv.z)]; vUv=aUv.xy; vMat=aUv.x<-.5?int(-aUv.x-.5):-1;
  vL=lightOf(mat3(m)*aNor)+aPos.y*.05; gl_Position=project((m*vec4(aPos,1.)).xyz); }`
const BOX_FS = `
in vec2 vUv; in float vL; flat in int vMat; uniform highp sampler2D uSkin; uniform float uClosed; out vec4 o; ${DITHER}
float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
void main(){ int m=vMat<0?int(texture(uSkin,vUv).r*255.+.5):vMat; float l=vL; vec2 q=vec2(vUv.x,vUv.y*6.);
  if(vMat<0){ l+=(vn(q*17.)-.5)*.34+(vn(q*41.)-.5)*.2;
    if(m==0){ l=mix(l,max(l,.62),uClosed);
      if(q.y>3.&&q.y<4.){ float v=q.y-3., heat=smoothstep(.25,1.,q.x)*(1.-smoothstep(.45,1.05,v))*uClosed*.9; if(heat>threshold()) m=1; } } }
  o=tone(l,m); }`
// Pools and shadows lie flat on the page behind everything. Alpha is only ever 0 or 1, so there are no fringes on white.
const POOL_VS = `
in vec2 aQ; in vec4 iP; in vec4 iQ; out vec2 vP; flat out vec4 vA; flat out vec4 vB; ${PROJECT}
void main(){ vP=aQ*iP.z; vA=iP; vB=iQ; gl_Position=project(vec3(iP.x+vP.x,0.,iP.y+vP.y)); gl_Position.z=.999; }`
const POOL_FS = `
in vec2 vP; flat in vec4 vA; flat in vec4 vB; uniform vec2 uFrame; out vec4 o; ${DITHER}
void main(){ float r=length(vP), t=threshold();
  if(uFrame.x>0. && 1.-smoothstep(.62,1.,length(gl_FragCoord.xy/uFrame*2.-1.))<t) discard;
  if((1.-smoothstep(vA.z-vA.w,vA.z,r))*vB.y<t) discard;
  o=tone(vB.z+vB.w*sin(r*1.35),int(vB.x)); }`

// The creature. Each piece is a flat square with a sphere worked out on it pixel by pixel, depth
// included, so overlapping pieces melt together. The same sums as the one hiding in the icon.
const FLESH_VS = `
in vec2 aQ; in vec4 iP; in vec4 iQ; in vec4 iR; out vec2 vP; flat out vec4 vA; flat out vec4 vB; flat out vec4 vC; ${PROJECT}
void main(){ float px=iP.w*uIso.x*1.41421356; vP=vec2(aQ.x,-aQ.y)*(1.+1./max(px,1.)); vA=iQ; vB=iR;
  vC=vec4((iP.x+iP.z)*.5417+iP.y*.6428, iP.w, px, 0.);
  gl_Position=project(iP.xyz); gl_Position.xy+=vec2(vP.x,-vP.y)*px*uCam.zw; }`
const FLESH_FS = `
in vec2 vP; flat in vec4 vA; flat in vec4 vB; flat in vec4 vC; uniform vec3 uFlesh[${Object.keys(FLESH).length * 5}]; out vec4 o; ${DITHER}
void flesh(int ramp, float level){ o=vec4(uFlesh[ramp*5+clamp(int(floor(level*4.+threshold())),0,4)],1.); }
void main(){
  float rr=dot(vP,vP); if(rr>1.) discard;
  float nz=sqrt(1.-rr); gl_FragDepth=.5-.5*(vC.x+nz*vC.y)*uIso.w;
  vec2 q=floor(vP*vC.z+.5); float grain=fract(sin(q.x*12.99+q.y*78.23)*43758.5)-.5;
  if(vB.x<0.){ flesh(int(vA.x), .17+max(0.,-vP.x*.42-vP.y*.62+nz*.66)*.8+grain*.13-vA.y); return; }
  // An eye: mostly lid, a warm iris, one point of light.
  vec2 gaze=vA.zw*vec2(.42,.36), off=vP-gaze; float bow=vP.x*vP.x*.5, upper=mix(1.,-.62,vB.x), lower=mix(1.,.86,vB.x);
  float light=.2+max(0.,-vP.x*.3-vP.y*.35+nz*.75)*.7-vA.y;
  if(vP.y<upper+bow || vP.y>lower-bow*.6){ flesh(0, light+vB.z+grain*.12); return; }
  float far=length(off), under=clamp(1.-(vP.y-upper-bow)*2.4,0.,1.)*.3;
  if(length(off+vec2(.2,.22))<max(1.15/vC.z,.1)) o=vec4(uFlesh[19],1.);
  else if(far<.24+vB.y*.1) o=vec4(uFlesh[25],1.);
  else if(far<.6) flesh(4, light-under-(.6-far)*.3+off.y*.35+.26);
  else flesh(3, light-under-.04); }`

function cubeMesh() {
	const pos: number[] = [], nor: number[] = []
	for (let axis = 0; axis < 3; axis++) for (const side of [1, -1]) {
		const u = (axis + 1) % 3, v = (axis + 2) % 3
		const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
		for (const [a, b] of side > 0 ? corners : corners.reverse()) {
			const p = [0, 0, 0], n = [0, 0, 0]
			p[axis] = side / 2; p[u] = a / 2; p[v] = b / 2; n[axis] = side
			pos.push(...p); nor.push(...n)
		}
	}
	return { pos, nor }
}
function ballMesh(around = 14, down = 9) {
	const pos: number[] = []
	const at = (i: number, j: number) => {
		const a = i / around * Math.PI * 2, b = j / down * Math.PI
		return [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)]
	}
	for (let j = 0; j < down; j++) for (let i = 0; i < around; i++) {
		const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j)
		if (j < down - 1) pos.push(...a, ...b, ...c)
		if (j > 0) pos.push(...a, ...c, ...d)
	}
	return { pos, nor: pos }
}

const clamp = (n: number) => Math.min(1, Math.max(-1, n))
const RAMPS: Record<string, string[]> = SKIN_COLORS
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
function ramp(hex: string): number[] {
	if (RAMPS[hex]) return RAMPS[hex].flatMap(step => [...rgb(step), 255])
	const base = rgb(hex), towards = (to: number[], k: number) => [...base.map((v, i) => Math.round(v + (to[i] - v) * k)), 255]
	return [...towards([14, 6, 44], 0.5), ...towards([14, 6, 44], 0.2), ...base, 255, ...towards([255, 246, 226], 0.4)]
}

const FLOATS = 15, POOL_FLOATS = 8, FLESH_FLOATS = 12, MAX_COLORS = 96

export type Renderer = ReturnType<typeof createRenderer> & {}

export function createRenderer(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, powerPreference: "low-power" })!
	if (!gl) return null

	const colors = new Map<string, number>()
	const color = (hex: string) => {
		let row = colors.get(hex)
		if (row === undefined) { row = Math.min(colors.size, MAX_COLORS - 1); colors.set(hex, row); fresh = true }
		return row
	}
	let fresh = true, lost = false
	// The box's skin refers to the first few rows by number.
	Object.keys(SKIN_COLORS).forEach(color)

	const cubes: number[] = [], balls: number[] = [], pools: number[] = [], lumps: number[] = []
	const fleshNames = Object.keys(FLESH), fleshTones = new Float32Array(Object.values(FLESH).flat().flatMap(hex => rgb(hex).map(v => v / 255)))
	const parts = new Float32Array(128)
	let hasBox = false, closed = 1
	let width = 1, height = 1, grain = 1

	type Program = { program: WebGLProgram, at: Record<string, WebGLUniformLocation | null> }
	type Mesh = { vao: WebGLVertexArrayObject, buffer: WebGLBuffer, vertices: number }
	let solid: Program, box: Program, pool: Program, flesh: Program, cube: Mesh, ball: Mesh, quad: Mesh, lump: Mesh, boxVao: WebGLVertexArrayObject, boxIndices = 0
	let rampTexture: WebGLTexture

	const compile = (vs: string, fs: string): Program => {
		const program = gl.createProgram()!
		for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as [number, string][]) {
			const shader = gl.createShader(type)!
			gl.shaderSource(shader, HEAD + source)
			gl.compileShader(shader)
			gl.attachShader(program, shader)
			if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(shader)!)
		}
		gl.linkProgram(program)
		const at: Program["at"] = {}
		for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) {
			const name = gl.getActiveUniform(program, i)!.name
			at[name.replace("[0]", "")] = gl.getUniformLocation(program, name)
		}
		return { program, at }
	}
	const attributes = ({ program }: Program, data: Float32Array | null, stride: number, list: [string, number, number][], each = 0) => {
		const buffer = gl.createBuffer()!
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
		if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
		for (const [name, size, offset] of list) {
			const where = gl.getAttribLocation(program, name)
			if (where < 0) continue
			gl.enableVertexAttribArray(where)
			gl.vertexAttribPointer(where, size, gl.FLOAT, false, stride * 4, offset * 4)
			gl.vertexAttribDivisor(where, each)
		}
		return buffer
	}
	const vertexArray = () => { const vao = gl.createVertexArray()!; gl.bindVertexArray(vao); return vao }
	const mesh = ({ pos, nor }: { pos: number[], nor: number[] }): Mesh => {
		const vao = vertexArray()
		attributes(solid, new Float32Array(pos), 3, [["aPos", 3, 0]])
		attributes(solid, new Float32Array(nor), 3, [["aNor", 3, 0]])
		const buffer = attributes(solid, null, FLOATS, [["iX", 3, 0], ["iY", 3, 3], ["iZ", 3, 6], ["iT", 3, 9], ["iM", 3, 12]], 1)
		return { vao, buffer, vertices: pos.length / 3 }
	}
	const texture = (unit: number) => {
		const made = gl.createTexture()!
		gl.activeTexture(gl.TEXTURE0 + unit)
		gl.bindTexture(gl.TEXTURE_2D, made)
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
		return made
	}
	/** Everything on the GPU is made here, so a lost context is restored by calling it again. */
	const init = () => {
		solid = compile(SOLID_VS, SOLID_FS); box = compile(BOX_VS, BOX_FS); pool = compile(POOL_VS, POOL_FS); flesh = compile(FLESH_VS, FLESH_FS)
		cube = mesh(cubeMesh()); ball = mesh(ballMesh())
		const vao = vertexArray()
		attributes(pool, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, [["aQ", 2, 0]])
		quad = { vao, buffer: attributes(pool, null, POOL_FLOATS, [["iP", 4, 0], ["iQ", 4, 4]], 1), vertices: 4 }
		const lumpVao = vertexArray()
		attributes(flesh, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, [["aQ", 2, 0]])
		lump = { vao: lumpVao, buffer: attributes(flesh, null, FLESH_FLOATS, [["iP", 4, 0], ["iQ", 4, 4], ["iR", 4, 8]], 1), vertices: 4 }
		const skin = boxMesh()
		boxVao = vertexArray(); boxIndices = skin.index.length
		attributes(box, skin.verts, 9, [["aPos", 3, 0], ["aNor", 3, 3], ["aUv", 3, 6]])
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, skin.index, gl.STATIC_DRAW)
		rampTexture = texture(0)
		texture(1)
		const { data, w, h } = skinPixels()
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data)
		gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 0)
		fresh = true
	}
	canvas.addEventListener("webglcontextlost", event => { event.preventDefault(); lost = true })
	canvas.addEventListener("webglcontextrestored", () => { init(); lost = false })
	init()

	const push = (list: number[], m: M, hex: string, light: number, line: number) => {
		const v = m.m
		list.push(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11], color(hex), light, line)
	}

	return {
		/** One dither pixel is always a whole number of device pixels, or the pattern goes uneven. */
		resize(cssWidth: number, cssHeight: number) {
			const dpr = devicePixelRatio || 1, n = Math.max(1, Math.round(dpr))
			grain = n / dpr
			const w = Math.ceil(cssWidth / grain), h = Math.ceil(cssHeight / grain)
			if (canvas.width != w || canvas.height != h) { canvas.width = w; canvas.height = h }
			width = w; height = h
			canvas.style.width = `${w * grain}px`
			canvas.style.height = `${h * grain}px`
		},
		cube: (m: M, hex: string, light = 0) => push(cubes, m, hex, light, 0),
		/** `line` is the thickness of the dark outline, in units. */
		ball: (m: M, hex: string, light = 0, line = 0) => push(balls, m, hex, light, line),
		/** One lump of creature. It keeps the size of `m`, but not its stretch. */
		flesh: ({ m }: M, radius: number, ramp: Flesh = "skin", dark = 0) => { lumps.push(m[9], m[10], m[11], radius * Math.hypot(m[0], m[1], m[2]), fleshNames.indexOf(ramp), dark, 0, 0, -1, 0, 0, 0) },
		/** One of its eyes. `lid` is how much darker the skin around it is. */
		eye: ({ m }: M, radius: number, { x = 0, y = 0, open = 1, wide = 0, lid = -0.04, dark = 0 } = {}) => { lumps.push(m[9], m[10], m[11], radius * Math.hypot(m[0], m[1], m[2]), 0, dark, clamp(x), clamp(y), Math.max(0, open), wide, lid, 0) },
		pool: (x: number, z: number, radius: number, soft: number, hex: string, { alpha = 1, light = 0.66, rings = 0 } = {}) => {
			if (radius > 0.01) pools.push(x, z, radius, Math.min(soft, radius), color(hex), alpha, light, rings)
		},
		/** The home box, as eight pieces. `closedness` keeps the icon's painted-on glow. */
		home(pieces: M[], closedness: number) {
			hasBox = true
			closed = closedness
			pieces.forEach(({ m }, i) => parts.set([m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, m[9], m[10], m[11], 1], i * 16))
		},
		/** Draw everything asked for since the last call. `framed` fades the ground out before the canvas ends. */
		draw(camera: Camera, framed = false) {
			const k = camera.scale / grain
			const iso = [k * C45, k * C45 * SIN, k * COS, 1 / 160] as const
			// Snap to whole pixels, and move the dither pattern with the page, so nothing shimmers as it slides.
			const x = Math.round(camera.x * k + width / 2 - camera.atX / grain), y = Math.round(-camera.y * k - height / 2 + camera.atY / grain)
			if (!lost) {
				gl.viewport(0, 0, width, height)
				gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
				if (fresh) {
					const pixels = new Uint8Array(MAX_COLORS * 16)
					for (const [hex, row] of colors) pixels.set(ramp(hex), row * 16)
					gl.activeTexture(gl.TEXTURE0)
					gl.bindTexture(gl.TEXTURE_2D, rampTexture)
					gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 4, MAX_COLORS, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
					fresh = false
				}
				const use = ({ program, at }: Program) => {
					gl.useProgram(program)
					gl.uniform4f(at.uCam, x, y, 2 / width, 2 / height)
					gl.uniform4f(at.uIso, ...iso)
					gl.uniform2i(at.uAnchor, x + 8192 - (width >> 1), y + 8192 - (height >> 1))
					gl.uniform1i(at.uRamp, 0)
					return at
				}
				const fill = ({ vao, buffer }: Mesh, data: number[]) => {
					gl.bindVertexArray(vao)
					gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
					gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW)
				}
				if (pools.length) {
					gl.uniform2f(use(pool).uFrame, framed ? width : 0, height)
					gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST)
					fill(quad, pools)
					gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pools.length / POOL_FLOATS)
					gl.enable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST)
				}
				if (hasBox) {
					const at = use(box)
					gl.uniformMatrix4fv(at.uPart, false, parts)
					gl.uniform1i(at.uSkin, 1)
					gl.uniform1f(at.uClosed, closed)
					gl.bindVertexArray(boxVao)
					gl.drawElements(gl.TRIANGLES, boxIndices, gl.UNSIGNED_SHORT, 0)
				}
				const at = use(solid)
				gl.uniform1f(at.uLine, 0)
				if (cubes.length) { fill(cube, cubes); gl.drawArraysInstanced(gl.TRIANGLES, 0, cube.vertices, cubes.length / FLOATS) }
				if (balls.length) {
					fill(ball, balls)
					gl.drawArraysInstanced(gl.TRIANGLES, 0, ball.vertices, balls.length / FLOATS)
					// Outlines: the same balls, a little bigger, inside out.
					gl.uniform1f(at.uLine, 1)
					gl.cullFace(gl.FRONT)
					gl.drawArraysInstanced(gl.TRIANGLES, 0, ball.vertices, balls.length / FLOATS)
					gl.cullFace(gl.BACK)
				}
				if (lumps.length) {
					gl.uniform3fv(use(flesh).uFlesh, fleshTones)
					gl.disable(gl.CULL_FACE)
					fill(lump, lumps)
					gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lumps.length / FLESH_FLOATS)
					gl.enable(gl.CULL_FACE)
				}
			}
			cubes.length = balls.length = pools.length = lumps.length = 0
			hasBox = false
		},
	}
}
