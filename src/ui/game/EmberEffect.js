const THREE = window.THREE;

const HALO = 1.8;
const QUAD_POSITIONS = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
const QUAD_INDEX = [0, 1, 2, 0, 2, 3];

const NOISE_GLSL = `
float emberHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}
float emberNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = emberHash(i);
    float b = emberHash(i + vec2(1.0, 0.0));
    float c = emberHash(i + vec2(0.0, 1.0));
    float d = emberHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float emberFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
        v += a * emberNoise(p);
        p *= 2.03;
        a *= 0.5;
    }
    return v;
}
vec3 emberRamp(float t) {
    vec3 c = vec3(0.0);
    c = mix(c, vec3(0.45, 0.03, 0.005), smoothstep(0.0, 0.25, t));
    c = mix(c, vec3(1.0, 0.28, 0.03), smoothstep(0.2, 0.55, t));
    c = mix(c, vec3(1.0, 0.62, 0.18), smoothstep(0.5, 0.8, t));
    c = mix(c, vec3(1.0, 0.92, 0.75), smoothstep(0.78, 1.0, t));
    return c;
}
`;

function createQuad(count, attributes) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(QUAD_POSITIONS, 3));
    geometry.setIndex(QUAD_INDEX);
    geometry.instanceCount = count;
    const attrs = {};
    attributes.forEach((name) => {
        const attr = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        attr.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute(name, attr);
        attrs[name] = attr;
    });
    return { geometry, attrs };
}

const SPARK_VERTEX = `
attribute vec4 aAt;
attribute vec4 aVel;
attribute vec4 aLife;
varying vec2 vLocal;
varying vec4 vLife;
varying float vKind;

void main() {
    vec4 center4 = modelMatrix * vec4(aAt.xyz, 1.0);
    vec3 center = center4.xyz;
    float modelScale = length(modelMatrix[0].xyz);
    vec3 toEye = normalize(cameraPosition - center);
    vec3 along;
    if (aVel.w < 0.5) {
        along = normalize(aVel.xyz + vec3(0.0, 0.0001, 0.0));
    } else {
        float ang = aLife.z;
        along = normalize(vec3(cos(ang), sin(ang), sin(ang * 0.7) * 0.6));
    }
    vec3 side = normalize(cross(along, toEye));
    vec3 up = normalize(cross(toEye, side));
    float speed = length(aVel.xyz);
    float wide = aAt.w;
    float longSize = aAt.w;
    if (aVel.w < 0.5) {
        longSize = aAt.w + speed * 0.035;
    } else {
        wide = aAt.w * (abs(sin(aLife.z * 1.7)) * 0.65 + 0.35);
    }
    vec3 worldPos = center
        + side * position.x * wide * modelScale * ${HALO.toFixed(1)}
        + up * position.y * longSize * modelScale * ${HALO.toFixed(1)};
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
    vLocal = position.xy;
    vLife = aLife;
    vKind = aVel.w;
}
`;

const SPARK_FRAGMENT = `
uniform float uTime;
varying vec2 vLocal;
varying vec4 vLife;
varying float vKind;
${NOISE_GLSL}

void main() {
    float radius = length(vLocal);
    float halo = max(exp(-radius * 4.6) - 0.02, 0.0);
    float core = 1.0 - smoothstep(0.0, 1.0, radius * 2.2);
    core = core * core;
    float age = vLife.x;
    float heat = clamp((1.0 - age * 0.85) * vLife.w, 0.0, 1.0);
    float flicker = 0.82 + 0.26 * sin(uTime * (vLife.y * 9.0 + 6.0) + vLife.y * 40.0);
    float ragged = emberFbm(vLocal * 2.2 + vLife.y * 50.0) * 0.35;
    float fade = smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.62, 1.0, age));
    float edgeFade = 1.0 - smoothstep(0.8, 1.15, radius);

    vec3 sparkCore = emberRamp(0.5 + heat * 0.32);
    vec3 sparkHalo = emberRamp(0.18 + heat * 0.26);
    vec3 sparkColor = mix(sparkHalo, sparkCore, clamp(core * 1.15, 0.0, 1.0)) * (0.86 + 0.14 * flicker);
    float sparkAlpha = clamp(core * (0.72 + 0.25 * heat) + halo * (0.28 + 0.34 * heat), 0.0, 0.96);

    float flakeBody = 1.0 - smoothstep(0.42, 1.0, radius * 2.0 + ragged);
    float flakeCore = 1.0 - smoothstep(0.0, 0.72, radius * 2.4 + ragged * 0.4);
    vec3 flakeColor = mix(emberRamp(0.26 + heat * 0.22), emberRamp(0.55 + heat * 0.3), flakeCore)
        * (0.9 + 0.1 * flicker);
    float flakeAlpha = clamp(flakeBody * (0.5 + 0.32 * heat) + flakeCore * 0.35 + halo * 0.16 * heat, 0.0, 0.95);

    vec3 color = (vKind < 0.5 ? sparkColor : flakeColor) * fade * edgeFade;
    float alpha = (vKind < 0.5 ? sparkAlpha : flakeAlpha) * fade * edgeFade;
    gl_FragColor = vec4(color, alpha);
}
`;

const SMOKE_VERTEX = `
attribute vec4 aAt;
attribute vec4 aLife;
varying vec2 vLocal;
varying vec4 vLife;

void main() {
    vec4 center4 = modelMatrix * vec4(aAt.xyz, 1.0);
    vec3 center = center4.xyz;
    float modelScale = length(modelMatrix[0].xyz);
    vec3 toEye = normalize(cameraPosition - center);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toEye));
    vec3 upward = normalize(cross(toEye, right));
    float ang = aLife.w;
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 g = position.xy;
    vec2 spun = vec2(g.x * ca - g.y * sa, g.x * sa + g.y * ca);
    vec3 worldPos = center
        + right * spun.x * aAt.w * modelScale
        + upward * spun.y * aAt.w * modelScale;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
    vLocal = position.xy;
    vLife = aLife;
}
`;

const SMOKE_FRAGMENT = `
varying vec2 vLocal;
varying vec4 vLife;
${NOISE_GLSL}

void main() {
    float r = length(vLocal);
    float wisp = emberFbm(vLocal * 1.5 + vLife.y * 17.0);
    float holes = smoothstep(0.28, 0.72, emberFbm(vLocal * 2.6 + vLife.y * 31.0));
    float body = 1.0 - smoothstep(0.05, 0.95, r + (wisp - 0.5) * 0.8);
    float age = vLife.x;
    float alpha = body
        * (0.45 + 0.55 * holes)
        * smoothstep(0.0, 0.22, age)
        * (1.0 - smoothstep(0.48, 1.0, age))
        * 0.085;
    float under = smoothstep(0.6, -0.9, vLocal.y) * pow(1.0 - age, 2.0) * vLife.z;
    vec3 rgb = mix(vec3(0.085, 0.078, 0.075), vec3(0.16, 0.15, 0.145), smoothstep(-1.0, 1.0, vLocal.y))
        + vec3(1.0, 0.36, 0.08) * under * 0.5;
    gl_FragColor = vec4(rgb, alpha);
}
`;

function buildSparks(count) {
    const { geometry, attrs } = createQuad(count, ['aAt', 'aVel', 'aLife']);
    const at = attrs.aAt;
    const vel = attrs.aVel;
    const life = attrs.aLife;
    const material = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: SPARK_VERTEX,
        fragmentShader: SPARK_FRAGMENT,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.visible = false;

    const P = new Float32Array(count * 3);
    const U = new Float32Array(count * 3);
    const age = new Float32Array(count);
    const span = new Float32Array(count).fill(1);
    const kind = new Uint8Array(count);
    const seed = new Float32Array(count);
    const spin = new Float32Array(count);
    const spinRate = new Float32Array(count);
    const size = new Float32Array(count);
    const heat = new Float32Array(count);
    const alive = new Uint8Array(count);
    let next = 0;

    const emit = (x, y, z, flake = false, push = 1) => {
        const i = next;
        next = (next + 1) % count;
        const r = Math.random;
        alive[i] = 1;
        kind[i] = flake ? 1 : 0;
        P[i * 3] = x;
        P[i * 3 + 1] = y;
        P[i * 3 + 2] = z;
        if (flake) {
            U[i * 3] = (r() - 0.5) * 0.32;
            U[i * 3 + 1] = 0.08 + r() * 0.24;
            U[i * 3 + 2] = (r() - 0.5) * 0.18 + 0.05;
            span[i] = 1.1 + r() * 1.4;
            size[i] = 0.05 + r() * r() * 0.07;
            heat[i] = 0.45 + r() * 0.4;
        } else {
            U[i * 3] = (r() - 0.5) * 0.9 * push;
            U[i * 3 + 1] = (0.35 + r() * 0.85) * push;
            U[i * 3 + 2] = 0.08 + r() * 0.32;
            span[i] = 0.4 + r() * r() * 0.85;
            size[i] = 0.02 + r() * 0.032;
            heat[i] = 0.55 + r() * 0.4;
        }
        age[i] = 0;
        seed[i] = r();
        spin[i] = r() * Math.PI * 2;
        spinRate[i] = (r() - 0.5) * 8;
    };

    const update = (dt, t) => {
        material.uniforms.uTime.value = t;
        const a = at.array;
        const v = vel.array;
        const l = life.array;
        let active = 0;
        for (let i = 0; i < count; i++) {
            if (!alive[i]) {
                if (a[i * 4 + 3] !== 0) a[i * 4 + 3] = 0;
                continue;
            }
            age[i] += dt / span[i];
            if (age[i] >= 1) {
                alive[i] = 0;
                a[i * 4 + 3] = 0;
                continue;
            }
            active++;
            const o = i * 3;
            const x = P[o];
            const y = P[o + 1];
            const z = P[o + 2];
            const s = seed[i] * 6.28;
            const flake = kind[i] === 1;
            const swirl = flake ? 0.38 : 0.85;
            U[o] += (Math.sin(y * 2.4 + t * 1.3 + s) + 0.6 * Math.sin(z * 3.0 - t * 0.9 + s * 2)) * swirl * dt;
            U[o + 2] += Math.sin(x * 2.5 + t * 1.1 + s * 3) * swirl * 0.6 * dt;
            U[o + 1] += (flake ? 0.14 : 0.45) * dt;
            const drag = Math.exp(-dt * (flake ? 1.25 : 0.9));
            U[o] *= drag;
            U[o + 1] *= drag;
            U[o + 2] *= drag;
            P[o] = x + U[o] * dt;
            P[o + 1] = y + U[o + 1] * dt;
            P[o + 2] = z + U[o + 2] * dt;
            spin[i] += spinRate[i] * dt;
            a[i * 4] = P[o];
            a[i * 4 + 1] = P[o + 1];
            a[i * 4 + 2] = P[o + 2];
            a[i * 4 + 3] = size[i];
            v[i * 4] = U[o];
            v[i * 4 + 1] = U[o + 1];
            v[i * 4 + 2] = U[o + 2];
            v[i * 4 + 3] = kind[i];
            l[i * 4] = age[i];
            l[i * 4 + 1] = seed[i];
            l[i * 4 + 2] = spin[i];
            l[i * 4 + 3] = heat[i];
        }
        if (active > 0) {
            at.needsUpdate = true;
            vel.needsUpdate = true;
            life.needsUpdate = true;
        }
        mesh.visible = active > 0;
        return active;
    };

    const clear = () => {
        alive.fill(0);
        at.array.fill(0);
        at.needsUpdate = true;
        mesh.visible = false;
    };

    return { mesh, geometry, material, emit, update, clear };
}

function buildSmoke(count) {
    const { geometry, attrs } = createQuad(count, ['aAt', 'aLife']);
    const at = attrs.aAt;
    const life = attrs.aLife;
    const material = new THREE.ShaderMaterial({
        vertexShader: SMOKE_VERTEX,
        fragmentShader: SMOKE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.visible = false;

    const P = new Float32Array(count * 3);
    const U = new Float32Array(count * 3);
    const age = new Float32Array(count);
    const span = new Float32Array(count).fill(1);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const warm = new Float32Array(count);
    const alive = new Uint8Array(count);
    let next = 0;

    const emit = (x, y, z, heat = 1) => {
        const i = next;
        next = (next + 1) % count;
        const r = Math.random;
        alive[i] = 1;
        P[i * 3] = x;
        P[i * 3 + 1] = y;
        P[i * 3 + 2] = z + 0.12;
        U[i * 3] = (r() - 0.5) * 0.14;
        U[i * 3 + 1] = 0.16 + r() * 0.2;
        U[i * 3 + 2] = 0.03 + r() * 0.08;
        age[i] = 0;
        span[i] = 1.8 + r() * 1.5;
        size[i] = 0.18 + r() * 0.18;
        seed[i] = r();
        warm[i] = heat;
    };

    const update = (dt, t) => {
        const a = at.array;
        const l = life.array;
        let active = 0;
        for (let i = 0; i < count; i++) {
            if (!alive[i]) {
                if (a[i * 4 + 3] !== 0) a[i * 4 + 3] = 0;
                continue;
            }
            age[i] += dt / span[i];
            if (age[i] >= 1) {
                alive[i] = 0;
                a[i * 4 + 3] = 0;
                continue;
            }
            active++;
            const o = i * 3;
            U[o] += Math.sin(P[o + 1] * 2.0 + t * 0.5 + seed[i] * 6.0) * 0.12 * dt;
            P[o] += U[o] * dt;
            P[o + 1] += U[o + 1] * dt;
            P[o + 2] += U[o + 2] * dt;
            a[i * 4] = P[o];
            a[i * 4 + 1] = P[o + 1];
            a[i * 4 + 2] = P[o + 2];
            a[i * 4 + 3] = size[i] * (1 + age[i] * 1.35);
            l[i * 4] = age[i];
            l[i * 4 + 1] = seed[i];
            l[i * 4 + 2] = warm[i];
            l[i * 4 + 3] = seed[i] * 6.28 + t * (seed[i] - 0.5) * 0.35;
        }
        if (active > 0) {
            at.needsUpdate = true;
            life.needsUpdate = true;
        }
        mesh.visible = active > 0;
        return active;
    };

    const clear = () => {
        alive.fill(0);
        at.array.fill(0);
        at.needsUpdate = true;
        mesh.visible = false;
    };

    return { mesh, geometry, material, emit, update, clear };
}

export class EmberEffect {
    constructor() {
        this.sparks = buildSparks(420);
        this.smoke = buildSmoke(56);
        this.group = new THREE.Group();
        this.group.name = 'ember-effects';
        this.group.add(this.smoke.mesh);
        this.group.add(this.sparks.mesh);
        this.group.visible = false;
    }

    attach(parent) {
        if (this.group.parent === parent) return;
        if (this.group.parent) this.group.parent.remove(this.group);
        if (parent) parent.add(this.group);
    }

    detach() {
        if (this.group.parent) this.group.parent.remove(this.group);
    }

    reset() {
        this.sparks.clear();
        this.smoke.clear();
        this.group.visible = false;
    }

    emitSpark(x, y, z, flake = false, push = 1) {
        this.group.visible = true;
        this.sparks.emit(x, y, z, flake, push);
    }

    emitSmoke(x, y, z, heat = 1) {
        this.group.visible = true;
        this.smoke.emit(x, y, z, heat);
    }

    update(dt, time) {
        if (!this.group.visible) return;
        const sparks = this.sparks.update(dt, time);
        const smoke = this.smoke.update(dt, time);
        if (sparks === 0 && smoke === 0) {
            this.group.visible = false;
        }
    }

    dispose() {
        this.detach();
        this.sparks.geometry.dispose();
        this.sparks.material.dispose();
        this.smoke.geometry.dispose();
        this.smoke.material.dispose();
    }
}
