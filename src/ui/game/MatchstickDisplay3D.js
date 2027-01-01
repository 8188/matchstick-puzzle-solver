/**
 * 3D火柴棒显示组件
 * 使用Three.js创建3D火柴棒模型
 */

import { tokenizeEquation } from '../../core/tokenizer.js';
import { getDisplaySegments } from '../../core/display-segments.js';
import { EmberEffect } from './EmberEffect.js';

const THREE = window.THREE;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smoothstep = (edge0, edge1, x) => {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
};

const CONSUME_FACTOR = 0.9;
const STICK_CHUNK = `
float matchHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}
float matchNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = matchHash(i);
    float b = matchHash(i + vec2(1.0, 0.0));
    float c = matchHash(i + vec2(0.0, 1.0));
    float d = matchHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float matchFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
        v += a * matchNoise(p);
        p *= 2.03;
        a *= 0.5;
    }
    return v;
}
vec3 matchRamp(float t) {
    vec3 c = vec3(0.0);
    c = mix(c, vec3(0.45, 0.03, 0.005), smoothstep(0.0, 0.25, t));
    c = mix(c, vec3(1.0, 0.28, 0.03), smoothstep(0.2, 0.55, t));
    c = mix(c, vec3(1.0, 0.62, 0.18), smoothstep(0.5, 0.8, t));
    c = mix(c, vec3(1.0, 0.92, 0.75), smoothstep(0.78, 1.0, t));
    return c;
}
`;

function applyMatchBurnShader(material, uniforms) {
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = uniforms.uTime;
        shader.uniforms.uBurn = uniforms.uBurn;
        shader.uniforms.uActive = uniforms.uActive;
        shader.uniforms.uSeed = uniforms.uSeed;
        shader.uniforms.uStickLength = uniforms.uStickLength;
        shader.uniforms.uBendSign = uniforms.uBendSign;
        shader.uniforms.uSideBias = uniforms.uSideBias;
        shader.uniforms.uOutBias = uniforms.uOutBias;

        shader.vertexShader = `
attribute float aPart;
uniform float uBurn;
uniform float uStickLength;
uniform float uBendSign;
uniform float uSideBias;
uniform float uOutBias;
varying vec3 vEmberPos;
varying float vPart;
` + shader.vertexShader;

        shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
vEmberPos = position;
vPart = aPart;
float stickLenV = max(uStickLength, 0.0001);
float ebT = clamp(position.y / stickLenV + 0.5, 0.0, 1.0);
float tFront = 1.0 - uBurn * 0.9;
float curlProg = uBurn * uBurn;
if (aPart < 0.5) {
    float heatBehind = max(tFront - ebT, 0.0);
    float heatProx = (1.0 - smoothstep(0.0, 0.30, heatBehind)) * smoothstep(0.0, 0.12, uBurn);
    float thin = 1.0 - 0.62 * heatProx;
    transformed.x *= thin;
    transformed.z *= thin;
    float s = clamp(ebT / max(tFront, 0.001), 0.0, 1.0);
    float bendAmt = (0.12 + 0.85 * s) * s * s;
    float curlScale = curlProg * uStickLength * tFront;
    transformed.x += curlScale * uBendSign * bendAmt;
    transformed.z += curlScale * uOutBias * 3.0 * bendAmt;
    transformed.y -= curlScale * 0.18 * bendAmt;
} else {
    vec3 hp = vec3(position.x, position.y - uStickLength * 0.5, position.z);
    float hs = max(0.22, 1.0 - uBurn * 0.78);
    hp = vec3(hp.x * hs, hp.y * hs * 0.94, hp.z * hs);
    float ang = (uBendSign * 0.5 + uSideBias * 1.6) * curlProg * 1.4;
    float ca = cos(ang);
    float sa = sin(ang);
    hp = vec3(hp.x * ca - hp.y * sa, hp.x * sa + hp.y * ca, hp.z);
    float tipT = tFront;
    float tipBend = curlProg * uStickLength * tipT * 0.97;
    float remainTip = uStickLength * (0.5 - uBurn * 0.9);
    hp.x += uBendSign * tipBend;
    hp.z += uOutBias * 3.0 * tipBend;
    hp.y += remainTip - 0.008 - 0.18 * tipBend;
    transformed = hp;
}`
        );

        shader.fragmentShader = `
uniform float uTime;
uniform float uBurn;
uniform float uActive;
uniform float uSeed;
uniform float uStickLength;
varying vec3 vEmberPos;
varying float vPart;
${STICK_CHUNK}
` + shader.fragmentShader;

        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
float matchLen = max(uStickLength, 0.0001);
if (vPart < 0.5) {
    float t = clamp((vEmberPos.y + matchLen * 0.5) / matchLen, 0.0, 1.0);
    float ang = atan(vEmberPos.z, vEmberPos.x);
    float tFront = 1.0 - uBurn * 0.9;
    float edgeNoise = matchNoise(vec2(ang * 1.5 + uSeed * 3.0, uSeed * 4.0));
    float ragged = (edgeNoise - 0.5) * 0.075 * smoothstep(0.0, 0.08, uBurn);
    if (uActive > 0.5 && t > tFront + ragged) discard;
    vec3 wood = diffuseColor.rgb * vec3(0.914, 0.788, 0.584);
    if (uActive > 0.01) {
        float spatial = matchNoise(vec2(t * 8.0 + uSeed * 2.0, ang * 1.2 + uSeed * 1.7));
        float spatial2 = matchNoise(vec2(t * 19.0 + uSeed * 3.1, ang * 2.6 + uSeed * 4.3));
        float d = t - tFront + (spatial - 0.5) * 0.15;
        float toast = smoothstep(-0.52, -0.26, d);
        float char = smoothstep(-0.3, -0.09, d);
        float tailFade = 1.0 - 0.85 * smoothstep(0.82, 1.0, uBurn);
        float flame = smoothstep(-0.14, -0.02, d) * (1.0 - smoothstep(0.02, 0.16, d)) * tailFade;
        float core = smoothstep(-0.06, 0.0, d) * (1.0 - smoothstep(0.0, 0.08, d)) * tailFade;
        float flicker = 0.78
            + 0.22 * sin(uTime * 17.0 + uSeed * 6.0 + t * 9.0)
            + 0.12 * sin(uTime * 31.0 + uSeed * 12.0 + t * 4.0);
        float coalN = matchNoise(vec2(t * 13.0 + uSeed * 4.0, ang * 3.0 + uSeed * 2.0));
        float coal = smoothstep(0.5, 0.8, coalN) * char * (1.0 - flame);
        float veinBase = matchFbm(vec2(t * 13.0 + uSeed * 2.0, ang * 2.3 + uSeed));
        float vein = pow(clamp(1.0 - abs(veinBase * 2.0 - 1.0), 0.0, 1.0), 3.5) * char * (1.0 - flame);
        float near = exp(min(d, 0.0) * 2.4) * (1.0 - char);
        vec3 toasted = mix(wood, wood * vec3(0.62, 0.4, 0.22), toast);
        vec3 charred = vec3(0.03, 0.022, 0.018) * (0.65 + 0.7 * spatial2);
        diffuseColor.rgb = mix(toasted, charred, char);
        roughnessFactor = mix(roughnessFactor, 0.95, char);
        float charGlow = char * (1.0 - flame);
        vec3 emis = vec3(0.0);
        emis += vec3(1.0, 0.14, 0.02) * charGlow * 0.22;
        emis += vec3(1.0, 0.36, 0.04) * flame * flame * 2.2;
        emis += vec3(1.0, 0.82, 0.48) * core * 3.0;
        emis += vec3(1.0, 0.24, 0.03) * coal * 2.0;
        emis += matchRamp(0.42) * vein * 1.25;
        emis += matchRamp(0.45) * near * 0.18;
        totalEmissiveRadiance += emis * 0.78 * flicker;
    } else {
        diffuseColor.rgb = wood;
    }
} else {
    float hy = vEmberPos.y - matchLen * 0.5;
    float ang = atan(vEmberPos.z, vEmberPos.x);
    float bulb = smoothstep(-0.02, 0.02, hy);
    float speck = matchNoise(vec2(hy * 85.0 + uSeed * 7.0, ang * 4.0 + uSeed * 3.0));
    vec3 wax = mix(vec3(0.694, 0.263, 0.227), vec3(0.918, 0.333, 0.290), bulb) * (0.84 + 0.32 * speck);
    if (uActive > 0.01) {
        float headChar = smoothstep(0.05, 0.95, uBurn);
        float headHeat = clamp(1.0 - uBurn * 0.95, 0.0, 1.0);
        float headFlicker = 0.78
            + 0.22 * sin(uTime * 19.0 + uSeed * 6.0)
            + 0.12 * sin(uTime * 37.0 + uSeed * 12.6);
        float headGlow = (0.45 + 0.75 * headHeat) * headFlicker;
        vec3 headRamp = matchRamp(headHeat * 0.9 + 0.08);
        float mottle = 0.72 + 0.45 * matchNoise(vec2(hy * 55.0 + uSeed * 9.0, ang * 3.0 + uSeed * 2.0));
        vec3 charCol = vec3(0.035, 0.03, 0.025) * (0.65 + 0.6 * speck);
        diffuseColor.rgb = mix(wax, charCol, headChar);
        roughnessFactor = mix(0.9, 0.96, headChar);
        totalEmissiveRadiance += headRamp * headGlow * mix(0.55, 1.0, bulb) * mottle;
    } else {
        diffuseColor.rgb = wax;
        roughnessFactor = 0.9;
    }
}`
        );
    };
    material.customProgramCacheKey = () => 'matchstick-burn-v1';
}

export class MatchstickDisplay3D {
    constructor(scene, mode = 'standard') {
        this.scene = scene;
        this.mode = mode;
        this.matchsticks = []; // 存储所有火柴棒mesh
        this.digitGroups = []; // 存储数字组
        this.equationRoot = null;
        
        // 火柴棒尺寸参数
        this.stickWidth = 0.1;
        this.stickDepth = 0.12;
        this.headRadius = 0.11;
        this.unitScale = 0.03; // 将 SVG 坐标映射到 Three.js 世界坐标
        this.spacing = 1.25;
        this._time = 0;
        this._stickGeometryCache = new Map();
        this._ownedResources = new Set();
        this._tmpVec = new THREE.Vector3();
        this._tmpVec2 = new THREE.Vector3();
        this._tmpVec3 = new THREE.Vector3();
        this._glowCenter = new THREE.Vector3();
        this.burnLight = new THREE.PointLight(0xff8a3d, 0, 2.8, 2);
        this.burnLight.position.set(0, 0, 1);
        this.scene.add(this.burnLight);
        this.burnLight2 = new THREE.PointLight(0xff4f16, 0, 2.4, 2);
        this.burnLight2.position.set(0, 0, 0.8);
        this.scene.add(this.burnLight2);
        this._burnRoamTimer = 0;
        this._burnRoamPos = new THREE.Vector3();
        this._burnRoamTarget = new THREE.Vector3();
        this._activeBurnList = [];
        this.effectsEnabled = true;
        this.emberEffect = new EmberEffect();

        this.woodTexture = this._createWoodTexture();
        this.ashTexture = this._createAshTexture();
        this.flameTexture = this._createFlameTexture();

        this.baseStickMaterial = new THREE.MeshStandardMaterial({
            map: this.woodTexture,
            bumpMap: this.woodTexture,
            bumpScale: 0.04,
            color: 0xffffff,
            roughness: 0.88,
            metalness: 0.02,
        });
    }

    _getStickGeometry(length) {
        const key = length.toFixed(4);
        let geo = this._stickGeometryCache.get(key);
        if (geo) return geo;

        const positions = [];
        const normals = [];
        const uvs = [];
        const parts = [];
        const radius = this.stickWidth * 0.5;

        // 低模木杆：八边圆柱，略带锥度和椭圆截面
        const cyl = new THREE.CylinderGeometry(radius * 0.88, radius * 1.05, length, 8, 10, false);
        cyl.applyMatrix4(new THREE.Matrix4().makeScale(1.0, 1.0, 1.12));
        const stick = cyl.index ? cyl.toNonIndexed() : cyl;
        const sp = stick.attributes.position;
        const sn = stick.attributes.normal;
        for (let i = 0; i < sp.count; i++) {
            const x = sp.getX(i);
            const y = sp.getY(i);
            const z = sp.getZ(i);
            positions.push(x, y, z);
            normals.push(sn.getX(i), sn.getY(i), sn.getZ(i));
            uvs.push(clamp01((y + length * 0.5) / length), Math.atan2(z, x) / (Math.PI * 2) + 0.5);
            parts.push(0);
        }
        if (stick !== cyl) stick.dispose();
        cyl.dispose();

        // 低模火柴头：车削出圆润的蜡头和收窄的颈部
        const R = this.headRadius;
        const profile = [
            new THREE.Vector2(R * 0.22, -R * 1.30),
            new THREE.Vector2(R * 0.42, -R * 1.15),
            new THREE.Vector2(R * 0.56, -R * 0.86),
            new THREE.Vector2(R * 0.58, -R * 0.35),
            new THREE.Vector2(R * 0.60, 0),
            new THREE.Vector2(R * 0.65, R * 0.30),
            new THREE.Vector2(R * 0.64, R * 0.62),
            new THREE.Vector2(R * 0.56, R * 0.86),
            new THREE.Vector2(R * 0.36, R * 1.00),
            new THREE.Vector2(R * 0.12, R * 1.06),
            new THREE.Vector2(0, R * 1.08),
        ];
        const lathe = new THREE.LatheGeometry(profile, 10);
        const headGeo = lathe.index ? lathe.toNonIndexed() : lathe;
        const hp = headGeo.attributes.position;
        const hn = headGeo.attributes.normal;
        for (let i = 0; i < hp.count; i++) {
            positions.push(hp.getX(i), hp.getY(i) + length * 0.5, hp.getZ(i));
            normals.push(hn.getX(i), hn.getY(i), hn.getZ(i));
            uvs.push(0.5, 0.5);
            parts.push(1);
        }
        if (headGeo !== lathe) headGeo.dispose();
        lathe.dispose();

        geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setAttribute('aPart', new THREE.Float32BufferAttribute(parts, 1));
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        this._stickGeometryCache.set(key, geo);
        this._ownedResources.add(geo);
        return geo;
    }

    _createWoodTexture() {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 64;
        const ctx = c.getContext('2d');

        const g = ctx.createLinearGradient(0, 0, c.width, 0);
        g.addColorStop(0, '#e8c892');
        g.addColorStop(0.25, '#dcb981');
        g.addColorStop(0.5, '#cfa86d');
        g.addColorStop(0.75, '#dcb981');
        g.addColorStop(1, '#e8c892');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, c.width, c.height);

        // 木纤维细丝
        for (let i = 0; i < 520; i++) {
            const x = Math.random() * c.width;
            const y = Math.random() * c.height;
            const len = 20 + Math.random() * 70;
            ctx.strokeStyle = `rgba(86, 58, 24, ${0.04 + Math.random() * 0.08})`;
            ctx.lineWidth = 0.4 + Math.random() * 1.4;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.bezierCurveTo(
                x + len * 0.25,
                y + (Math.random() - 0.5) * 6,
                x + len * 0.75,
                y + (Math.random() - 0.5) * 6,
                Math.min(c.width, x + len),
                y + (Math.random() - 0.5) * 2.6
            );
            ctx.stroke();
        }

        // 节疤（弱化，避免横向纹路感）
        for (let i = 0; i < 4; i++) {
            const kx = 24 + Math.random() * (c.width - 48);
            const ky = 10 + Math.random() * (c.height - 20);
            const rw = 6 + Math.random() * 14;
            const rh = 3 + Math.random() * 8;
            ctx.save();
            ctx.translate(kx, ky);
            ctx.rotate((Math.random() - 0.5) * 0.8);
            const knot = ctx.createRadialGradient(0, 0, 1, 0, 0, rw);
            knot.addColorStop(0, 'rgba(95, 58, 22, 0.2)');
            knot.addColorStop(0.5, 'rgba(120, 78, 35, 0.12)');
            knot.addColorStop(1, 'rgba(145, 98, 44, 0.02)');
            ctx.fillStyle = knot;
            ctx.beginPath();
            ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 1);
        tex.anisotropy = 8;
        return tex;
    }

    _createAshTexture() {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 128;
        const ctx = c.getContext('2d');

        const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
        g.addColorStop(0, 'rgba(220,220,220,0.85)');
        g.addColorStop(0.35, 'rgba(110,110,110,0.45)');
        g.addColorStop(1, 'rgba(20,20,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);

        for (let i = 0; i < 120; i++) {
            ctx.fillStyle = `rgba(${120 + Math.random() * 80},${120 + Math.random() * 80},${120 + Math.random() * 80},${0.15 + Math.random() * 0.35})`;
            ctx.beginPath();
            ctx.arc(Math.random() * 128, Math.random() * 128, 0.6 + Math.random() * 1.6, 0, Math.PI * 2);
            ctx.fill();
        }

        return new THREE.CanvasTexture(c);
    }

    _createFlameTexture() {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 192;
        const ctx = c.getContext('2d');

        // 外焰
        const g1 = ctx.createRadialGradient(64, 140, 8, 64, 120, 80);
        g1.addColorStop(0, 'rgba(255,255,180,0.95)');
        g1.addColorStop(0.35, 'rgba(255,170,40,0.85)');
        g1.addColorStop(0.7, 'rgba(255,90,0,0.45)');
        g1.addColorStop(1, 'rgba(255,40,0,0.0)');
        ctx.fillStyle = g1;
        ctx.beginPath();
        ctx.ellipse(64, 118, 42, 70, 0, 0, Math.PI * 2);
        ctx.fill();

        // 内焰
        const g2 = ctx.createRadialGradient(64, 140, 2, 64, 130, 36);
        g2.addColorStop(0, 'rgba(255,255,230,1.0)');
        g2.addColorStop(0.55, 'rgba(255,215,120,0.9)');
        g2.addColorStop(1, 'rgba(255,120,30,0.0)');
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.ellipse(64, 130, 18, 42, 0, 0, Math.PI * 2);
        ctx.fill();

        return new THREE.CanvasTexture(c);
    }

    /**
     * 创建单根3D火柴棒
     * @param {Object} segment - 线段定义 {x1, y1, x2, y2}
     * @param {boolean} burning - 是否燃烧状态
     * @returns {THREE.Group}
     */
    createMatchstick3D(segment, burning = false) {
        const group = new THREE.Group();
        
        // 将 SVG 坐标(0~50,0~80)转换到以中心为原点的世界坐标
        const p1 = new THREE.Vector3(
            (segment.x1 - 25) * this.unitScale,
            (40 - segment.y1) * this.unitScale,
            0
        );
        const p2 = new THREE.Vector3(
            (segment.x2 - 25) * this.unitScale,
            (40 - segment.y2) * this.unitScale,
            0
        );
        const center = p1.clone().add(p2).multiplyScalar(0.5);
        const dir = p2.clone().sub(p1);
        const length = Math.max(0.01, dir.length());
        const dirNorm = dir.clone().normalize();
        
        const yAxis = new THREE.Vector3(0, 1, 0);
        const bendSign = Math.random() > 0.5 ? 1 : -1;
        const sideBias = (Math.random() - 0.5) * 0.28; // 左右偏头
        const outBias = (Math.random() - 0.5) * 0.08; // 轻微离面偏转
        const seed = Math.random() * Math.PI * 2;

        // 整根火柴（木杆 + 火柴头）合并为单个低模 mesh
        const stickGeometry = this._getStickGeometry(length);
        const stickUniforms = {
            uTime: { value: 0 },
            uBurn: { value: 0 },
            uActive: { value: 0 },
            uSeed: { value: seed },
            uStickLength: { value: length },
            uBendSign: { value: bendSign },
            uSideBias: { value: sideBias },
            uOutBias: { value: outBias },
        };
        const stickMaterial = this.baseStickMaterial.clone();
        applyMatchBurnShader(stickMaterial, stickUniforms);
        this._ownedResources.add(stickMaterial);

        const stickMesh = new THREE.Mesh(stickGeometry, stickMaterial);
        stickMesh.quaternion.setFromUnitVectors(yAxis, dirNorm);
        stickMesh.castShadow = true;
        stickMesh.receiveShadow = true;

        // 不可见的火柴头标记，用于火苗、火星和光照位置计算
        const head = new THREE.Object3D();
        head.quaternion.setFromUnitVectors(yAxis, dirNorm);
        head.position.copy(p2.clone().sub(center));

        const ashMaterial = new THREE.SpriteMaterial({
            map: this.ashTexture,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            color: 0xffffff,
        });
        const flameMaterial = new THREE.SpriteMaterial({
            map: this.flameTexture,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            color: 0xffffff,
            blending: THREE.AdditiveBlending,
        });
        this._ownedResources.add(ashMaterial);
        this._ownedResources.add(flameMaterial);
        const ash = new THREE.Sprite(ashMaterial);
        ash.scale.set(0.20, 0.20, 0.20);

        const flame = new THREE.Sprite(flameMaterial);
        flame.scale.set(0.18, 0.28, 0.18);
        
        ash.position.copy(head.position.clone().add(new THREE.Vector3(0.02, 0.02, 0.05)));
        flame.position.copy(head.position.clone().add(new THREE.Vector3(0.0, 0.15, 0.08)));
        
        group.add(stickMesh);
        group.add(head);
        group.add(ash);
        group.add(flame);
        group.position.copy(center);
        
        // 存储引用以便后续动画
        group.userData = {
            head: head,
            stickMesh,
            stickMaterial,
            stickUniforms,
            stickLength: length,
            ash: ash,
            flame: flame,
            burning: burning,
            burnProgress: 0,
            burnDelay: 0,
            burnStarted: false,
            burnCompleted: false,
            emberAccum: 0,
            smokeAccum: 0,
            burnRate: 0.30 + Math.random() * 0.08,
            burnSeed: seed,
            baseHeadPos: head.position.clone(),
            baseHeadQuat: head.quaternion.clone(),
            bendSign,
            sideBias,
            outBias,
            tailPos: p1.clone().sub(center),
            headPos: p2.clone().sub(center),
            burnAxis: p1.clone().sub(p2).normalize(), // 从头指向尾的局部方向
        };
        
        return group;
    }

    /**
     * 获取数字/符号的线段定义（与SVG版本相同）
     */
    getSegments(char, handwritten = false) {
        return getDisplaySegments(char);
    }

    /**
     * 创建完整等式的3D显示
     * @param {string} equation - 等式字符串
     * @returns {THREE.Group}
     */
    createEquation3D(equation) {
        const container = new THREE.Group();
        const tokens = tokenizeEquation(equation);
        
        let offsetX = 0;
        const spacing = this.spacing;
        
        for (let token of tokens) {
            let displayToken = token.replace('*', 'x');
            
            if (displayToken !== ' ') {
                if (displayToken === '11' || displayToken === '(11)H') {
                    const isHandwritten = displayToken === '(11)H';
                    const digit1 = this.createDigit3D(isHandwritten ? '(1)H' : '1');
                    const digit2 = this.createDigit3D(isHandwritten ? '(1)H' : '1');
                    
                    digit1.position.x = offsetX;
                    digit2.position.x = offsetX + spacing;
                    
                    container.add(digit1);
                    container.add(digit2);
                    this.digitGroups.push(digit1, digit2);
                    
                    offsetX += spacing * 2;
                } else {
                    const digitGroup = this.createDigit3D(displayToken);
                    digitGroup.position.x = offsetX;
                    container.add(digitGroup);
                    this.digitGroups.push(digitGroup);
                    offsetX += spacing;
                }
            } else {
                offsetX += spacing * 0.35;
            }
        }
        
        // 使用包围盒精确居中，避免字符宽度差异导致看不清/偏移
        const box = new THREE.Box3().setFromObject(container);
        const center = new THREE.Vector3();
        box.getCenter(center);
        container.position.sub(center);
        
        this.equationRoot = container;
        if (this.emberEffect) {
            this.emberEffect.attach(container);
        }
        this._applyOverlapLift(container);
        
        return container;
    }

    _pointSegmentDist2D(p, a, b) {
        const ab = b.clone().sub(a);
        const ap = p.clone().sub(a);
        const abLen2 = Math.max(1e-8, ab.lengthSq());
        const t = THREE.MathUtils.clamp(ap.dot(ab) / abLen2, 0, 1);
        const proj = a.clone().add(ab.multiplyScalar(t));
        return proj.distanceTo(p);
    }

    _segmentDist2D(a1, a2, b1, b2) {
        const d1 = this._pointSegmentDist2D(a1, b1, b2);
        const d2 = this._pointSegmentDist2D(a2, b1, b2);
        const d3 = this._pointSegmentDist2D(b1, a1, a2);
        const d4 = this._pointSegmentDist2D(b2, a1, a2);
        return Math.min(d1, d2, d3, d4);
    }

    _applyOverlapLift(container) {
        const sticks = this.matchsticks;
        if (!sticks || sticks.length < 2) return;
        container.updateMatrixWorld(true);

        const overlapScore = new Array(sticks.length).fill(0);
        const threshold = this.stickWidth * 0.95;

        for (let i = 0; i < sticks.length; i++) {
            const a = sticks[i].userData;
            const a1 = container.worldToLocal(sticks[i].localToWorld(a.tailPos.clone()));
            const a2 = container.worldToLocal(sticks[i].localToWorld(a.headPos.clone()));
            for (let j = i + 1; j < sticks.length; j++) {
                const b = sticks[j].userData;
                const b1 = container.worldToLocal(sticks[j].localToWorld(b.tailPos.clone()));
                const b2 = container.worldToLocal(sticks[j].localToWorld(b.headPos.clone()));
                const dist = this._segmentDist2D(a1, a2, b1, b2);
                if (dist < threshold) {
                    overlapScore[j] += 1;
                }
            }
        }

        sticks.forEach((m, idx) => {
            const score = overlapScore[idx];
            if (score <= 0) return;
            const lift = Math.min(0.16, 0.045 * score);
            m.position.z += lift;
            m.rotation.x += 0.08 * Math.min(2.0, score);
            m.rotation.z += (idx % 2 === 0 ? 1 : -1) * 0.04 * Math.min(2.0, score);
        });
    }

    /**
     * 创建单个数字/符号的3D组
     */
    createDigit3D(char) {
        const group = new THREE.Group();
        const segments = this.getSegments(char);
        
        segments.forEach(segment => {
            const matchstick = this.createMatchstick3D(segment);
            group.add(matchstick);
            this.matchsticks.push(matchstick);
        });
        
        return group;
    }

    _resetBurnMaterialState(ud) {
        const u = ud.stickUniforms;
        u.uTime.value = 0;
        u.uBurn.value = 0;
        u.uActive.value = 0;
        u.uSeed.value = ud.burnSeed;
        u.uStickLength.value = ud.stickLength;
        u.uBendSign.value = ud.bendSign;
        u.uSideBias.value = ud.sideBias;
        u.uOutBias.value = ud.outBias;
        ud.emberAccum = 0;
        ud.smokeAccum = 0;
    }

    _applyBurnVisual(matchstick) {
        const ud = matchstick.userData;
        const p = clamp01(ud.burnProgress);
        const seed = ud.burnSeed || 0;
        const time = this._time;

        const u = ud.stickUniforms;
        u.uTime.value = time;
        u.uBurn.value = p;
        u.uActive.value = 1;

        // 燃烧前沿沿木杆从头部向尾部推进；shader 负责缺口、炭化和余烬
        const remainTipY = ud.stickLength * (0.5 - p * CONSUME_FACTOR);
        const tipT = 1 - p * CONSUME_FACTOR;
        const tipBend = p * p * ud.stickLength * tipT * 0.97;
        this._tmpVec.set(
            ud.bendSign * tipBend,
            remainTipY - 0.008 - 0.18 * tipBend,
            ud.outBias * 3.0 * tipBend
        ).applyQuaternion(ud.stickMesh.quaternion);
        ud.head.position.copy(this._tmpVec);

        // 火苗沿火柴从头向尾移动，随燃烧收小
        const flamePos = this._tmpVec2.copy(ud.head.position);
        flamePos.addScaledVector(ud.burnAxis, -ud.stickLength * 0.064);
        const flicker = 0.82
            + Math.sin(time * 27 + seed) * 0.13
            + Math.sin(time * 41 + seed * 2.3) * 0.06;
        const sway = Math.sin(time * 16 + seed * 1.7) * 0.018;
        ud.flame.position.copy(flamePos);
        ud.flame.position.x += sway;
        ud.flame.position.y += 0.1 + Math.sin(time * 21 + seed * 0.7) * 0.015;
        const flameLife = 1 - smoothstep(0.72, 1, p);
        const flameSize = (1 - 0.3 * p) * flicker;
        ud.flame.material.opacity = flameLife * 0.95;
        ud.flame.scale.set(0.2 * flameSize, 0.36 * flameSize, 0.2);

        // 点燃后残留的灰烬
        const ashP = clamp01((p - 0.2) / 0.8);
        const ashFade = 1 - smoothstep(0.85, 1, p);
        ud.ash.material.opacity = ashP * ashFade * 0.5;
        ud.ash.scale.setScalar(0.1 + ashP * 0.22);
        ud.ash.position.copy(flamePos);
        ud.ash.position.x += Math.sin(time * 3.2 + seed) * 0.025 * ashP;
        ud.ash.position.y += 0.03 + ashP * (0.06 + Math.sin(time * 2.4 + seed) * 0.03);
        ud.ash.position.z += 0.06;
    }

    update(delta) {
        this._time += delta;

        let activeCount = 0;
        const glowCenter = this._glowCenter.set(0, 0, 0);
        this._activeBurnList.length = 0;

        for (const matchstick of this.matchsticks) {
            const ud = matchstick.userData;
            if (!ud.burning) continue;

            if (ud.burnDelay > 0) {
                ud.burnDelay -= delta;
                continue;
            }

            if (!ud.burnStarted) {
                ud.burnStarted = true;
                ud.stickUniforms.uActive.value = 1;
                ud.flame.material.opacity = 0.85;
                if (this.effectsEnabled && this.emberEffect && this.equationRoot) {
                    ud.flame.getWorldPosition(this._tmpVec2);
                    const burstPos = this.equationRoot.worldToLocal(this._tmpVec3.copy(this._tmpVec2));
                    for (let k = 0; k < 5; k++) {
                        this.emberEffect.emitSpark(
                            burstPos.x + (Math.random() - 0.5) * 0.06,
                            burstPos.y + (Math.random() - 0.5) * 0.06,
                            burstPos.z + Math.random() * 0.03,
                            k === 1,
                            1.35
                        );
                    }
                }
            }

            ud.burnProgress = Math.min(1, ud.burnProgress + delta * ud.burnRate);
            this._applyBurnVisual(matchstick);

            if (ud.burnProgress >= 1) {
                ud.burning = false;
                ud.burnCompleted = true;
            } else {
                activeCount++;
                this._activeBurnList.push(matchstick);
                ud.flame.getWorldPosition(this._tmpVec2);
                glowCenter.add(this._tmpVec2);

                if (this.effectsEnabled && this.emberEffect && this.equationRoot) {
                    const front = this.equationRoot.worldToLocal(this._tmpVec3.copy(this._tmpVec2));
                    const rateScale = 0.55 + 0.45 * Math.sin(Math.PI * clamp01(ud.burnProgress));
                    ud.emberAccum += delta * 9 * rateScale;
                    while (ud.emberAccum >= 1) {
                        ud.emberAccum -= 1;
                        const flake = Math.random() < 0.2;
                        this.emberEffect.emitSpark(
                            front.x + (Math.random() - 0.5) * 0.05,
                            front.y + (Math.random() - 0.5) * 0.04,
                            front.z + (Math.random() - 0.5) * 0.03,
                            flake,
                            flake ? 0.8 : 1
                        );
                    }
                    ud.smokeAccum += delta * 0.55 * rateScale;
                    while (ud.smokeAccum >= 1) {
                        ud.smokeAccum -= 1;
                        this.emberEffect.emitSmoke(
                            front.x + (Math.random() - 0.5) * 0.04,
                            front.y + 0.02,
                            front.z,
                            0.85
                        );
                    }
                }
            }
        }

        // 两盏暖光：一盏跟着火线中心，一盏沿着火线游走并闪烁
        const level = Math.min(1, activeCount / 22);
        const flicker1 = 0.75
            + 0.15 * Math.sin(this._time * 13)
            + 0.1 * Math.sin(this._time * 29)
            + 0.08 * Math.sin(this._time * 5.3);
        const flicker2 = 0.75
            + 0.15 * Math.sin(this._time * 13 + 4)
            + 0.1 * Math.sin(this._time * 29 + 8)
            + 0.08 * Math.sin(this._time * 5.3 + 12);
        const lightTarget = activeCount > 0 ? (0.55 + 1.35 * level) * flicker1 : 0;
        const light2Target = activeCount > 0 && this.effectsEnabled ? (0.3 + 0.85 * level) * flicker2 : 0;
        this.burnLight.intensity += (lightTarget - this.burnLight.intensity) * Math.min(1, delta * 8);
        this.burnLight2.intensity += (light2Target - this.burnLight2.intensity) * Math.min(1, delta * 8);

        if (activeCount > 0) {
            glowCenter.multiplyScalar(1 / activeCount);
            this.burnLight.position.lerp(glowCenter, Math.min(1, delta * 6));

            this._burnRoamTimer -= delta;
            if (this._burnRoamTimer <= 0 && this._activeBurnList.length) {
                const pick = this._activeBurnList[Math.floor(Math.random() * this._activeBurnList.length)];
                pick.userData.flame.getWorldPosition(this._burnRoamTarget);
                this._burnRoamTimer = 0.4 + Math.random() * 0.5;
            }
            this._burnRoamPos.lerp(this._burnRoamTarget, Math.min(1, delta * 3));
            this.burnLight2.position.copy(this._burnRoamPos);
        }

        if (this.emberEffect) {
            this.emberEffect.update(delta, this._time);
        }
    }

    /**
     * 所有火柴头同时点燃（带轻微错峰）
     * @returns {THREE.Vector3|null} 所有火柴头中心世界坐标（用于纸张燃烧起点）
     */
    igniteAll() {
        if (!this.matchsticks.length) return null;

        const center = new THREE.Vector3();
        const positions = [];
        let minX = Infinity;
        let maxX = -Infinity;
        let count = 0;

        this.matchsticks.forEach(matchstick => {
            const ud = matchstick.userData;
            const headWorld = ud.head.getWorldPosition(new THREE.Vector3());
            positions.push(headWorld);
            center.add(headWorld);
            minX = Math.min(minX, headWorld.x);
            maxX = Math.max(maxX, headWorld.x);
            count++;
        });

        const spanX = Math.max(0.001, maxX - minX);
        this.matchsticks.forEach((matchstick, index) => {
            const ud = matchstick.userData;
            const wave = (positions[index].x - minX) / spanX;
            ud.burning = true;
            ud.burnStarted = false;
            ud.burnCompleted = false;
            ud.burnProgress = 0;
            ud.burnDelay = wave * 0.36 + Math.random() * 0.12;
            this._resetBurnMaterialState(ud);

            ud.head.position.copy(ud.baseHeadPos);
            ud.head.quaternion.copy(ud.baseHeadQuat);
            ud.flame.position.copy(ud.baseHeadPos).add(new THREE.Vector3(0.0, 0.15, 0.08));
            ud.flame.material.opacity = 0;
            ud.ash.material.opacity = 0;
        });
        if (this.emberEffect) {
            this.emberEffect.reset();
        }
        const centerWorld = center.multiplyScalar(1 / Math.max(1, count));
        this.burnLight.position.copy(centerWorld);
        this.burnLight.intensity = 0;
        this.burnLight2.position.copy(centerWorld);
        this.burnLight2.intensity = 0;
        this._burnRoamPos.copy(centerWorld);
        this._burnRoamTarget.copy(centerWorld);
        this._burnRoamTimer = 0;
        this._activeBurnList.length = 0;

        return count > 0 ? centerWorld : null;
    }

    areAllBurned() {
        if (!this.matchsticks.length) return false;
        return this.matchsticks.every(m => m.userData.burnCompleted === true);
    }

    /**
     * 清除所有火柴棒
     */
    setEffectsEnabled(enabled) {
        this.effectsEnabled = !!enabled;
        if (!enabled && this.emberEffect) {
            this.emberEffect.reset();
        }
    }

    clear() {
        if (this.emberEffect) {
            this.emberEffect.reset();
            this.emberEffect.detach();
        }
        if (this.equationRoot) {
            this.scene.remove(this.equationRoot);
            this.equationRoot = null;
        }
        this.burnLight.intensity = 0;
        this.burnLight2.intensity = 0;
        this._activeBurnList.length = 0;
        for (const res of this._ownedResources) {
            if (res && typeof res.dispose === 'function') res.dispose();
        }
        this._ownedResources.clear();
        this._stickGeometryCache.clear();
        this.digitGroups = [];
        this.matchsticks = [];
    }

    /**
     * 获取所有火柴棒（用于动画）
     */
    getAllMatchsticks() {
        return this.matchsticks;
    }
}
