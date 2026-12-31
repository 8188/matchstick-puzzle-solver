import { MatchstickDisplay3D } from './MatchstickDisplay3D.js';
import { PuzzleGenerator } from './PuzzleGenerator.js';
import { MatchstickSolver } from '../../core/solver.js';
import { RuleManager } from '../../core/rules.js';
import { StandardMode } from '../../modes/standard.js';
import { HandwrittenMode } from '../../modes/handwritten.js';
import { Evaluator } from '../../core/evaluator.js';
import { tokenizeEquation } from '../../core/tokenizer.js';
import { normalizeInputForMode, humanizeHandwrittenEquation } from '../../core/handwritten-input.js';
import { I18n } from '../../utils/i18n.js';
import casesData from '../../data/cases.js';

const THREE = window.THREE;

export class GameController {
    constructor() {
        this.canvas = document.getElementById('game-canvas');
        this.container = document.getElementById('game-container');
        this.viewGame = document.getElementById('view-game');
        this.equationDisplay = document.getElementById('equation-display');
        this.paperElement = document.getElementById('puzzle-container');
        this.answerInput = document.getElementById('answer-input');
        this.burnSfx = document.getElementById('burn-sfx');
        this.feedback = document.getElementById('feedback');
        this.levelEl = document.getElementById('level');
        this.scoreEl = document.getElementById('score');
        this.moveCountEl = document.getElementById('move-count');
        this.hintBtn = document.getElementById('hint-btn');
        this.langToggleBtn = document.getElementById('lang-toggle-game');
        this.hintSection = document.getElementById('hint-section');
        this.hintText = document.getElementById('hint-text');
        this.modeSelect = document.getElementById('mode-select');
        this.moveSelect = document.getElementById('move-select');
        this.difficultySelect = document.getElementById('difficulty-select');
        this.currentGroup = null;
        this._equationRect = null;
        this.equationZ = 0.2;
        this.isBurning = false;
        this.isFlipping = false;
        this.nextPreparedPuzzle = null;
        this.isPreparingNextPuzzle = false;
        this.vantaEffect = null;
        this.paperDoodleCanvas = null;
        this.paperDoodleCtx = null;
        this.doodleResizeTimer = null;
        this.isActive = false;
        this._initialized = false;
        this._initializing = false;
        this.rafId = null;
        this.contextLost = false;
        this.contextRecoveryTimer = null;
        this.fallbackMode = false;
        this.vantaUnavailable = false;
        this.qualityTier = 0;
        this._frameWarmup = 0;
        this._frameSampleTime = 0;
        this._frameSamples = 0;
        this._vantaContextLostBound = null;
        this.layoutSyncRaf = null;
        this.layoutSyncTimers = [];
        this.flipTimers = [];
        this.i18n = new I18n();
        this.i18n.loadSavedLanguage();

        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.clock = null;

        this.level = 1;
        this.score = 0;
        this.currentPuzzle = null;
        this.currentMode = 'standard';
        this.currentMoveCount = 1;
        this.currentDifficulty = 1;
        this.casePools = {
            standard: [],
            handwritten: [],
        };
    }

    _t(key) {
        return this.i18n.t(key);
    }

    _updateInstruction() {
        const el = document.getElementById('puzzle-instruction');
        if (!el) return;
        const template = this._t('gameInstruction');
        el.innerHTML = String(template).replace('{n}', String(this.currentMoveCount));
    }

    _applyI18n() {
        const setText = (id, text) => {
            const el = document.getElementById(id);
            if (el) el.textContent = text;
        };

        setText('game-title', this._t('gameTitle'));
        setText('label-level', this._t('gameLevel'));
        setText('label-score', this._t('gameScore'));
        setText('label-mode', this._t('gameMode'));
        setText('label-move', this._t('gameMove'));
        setText('label-difficulty', this._t('gameDifficulty'));
        setText('answer-label', this._t('gameAnswer'));
        setText('submit-btn', this._t('gameSubmit'));
        setText('hint-btn', this._t('gameHint'));
        setText('new-puzzle-btn', this._t('gameNewPuzzle'));
        setText('show-solution-btn', this._t('gameShowSolution'));
        setText('opt-mode-standard', this._t('gameModeStandard'));
        setText('opt-mode-handwritten', this._t('gameModeHandwritten'));
        setText('opt-move-1', this._t('gameMove1'));
        setText('opt-move-2', this._t('gameMove2'));

        const d = this._t('gameDifficulties');
        for (let i = 1; i <= 8; i++) {
            setText(`opt-diff-${i}`, d[i - 1]);
        }

        if (this.answerInput) this.answerInput.placeholder = this._t('gameAnswerPlaceholder');
        if (this.langToggleBtn) {
            this.langToggleBtn.textContent = this.i18n.getCurrentLanguage() === 'zh' ? 'EN' : '中';
            this.langToggleBtn.title = this._t('langToggle');
            this.langToggleBtn.setAttribute('aria-label', this._t('langToggle'));
        }
        this._updateInstruction();
        if (this.fallbackMode && this.currentPuzzle) {
            this._renderFallbackEquation(this.currentPuzzle.eq);
        } else {
            this._updateEquationLayout();
        }
    }

    _normalizeEquationString(eq) {
        const tokens = tokenizeEquation(String(eq || '').trim());
        return tokens
            .filter(t => t !== ' ')
            .map(t => (t === 'x' || t === '×') ? '*' : t)
            .join('');
    }

    _methodDescription(method) {
        const key = `gameMethod_${method || 'unknown'}`;
        const translated = this._t(key);
        if (translated !== key) return translated;
        return `${this._t('gameMethodUnknown')}${method || 'unknown'}`;
    }

    _screenToWorldAtZ(clientX, clientY, targetZ = 0) {
        const rect = this.canvas.getBoundingClientRect();
        const w = Math.max(1, rect.width);
        const h = Math.max(1, rect.height);
        const x = clientX - rect.left;
        const y = clientY - rect.top;

        const ndc = new THREE.Vector3(
            (x / w) * 2 - 1,
            -(y / h) * 2 + 1,
            0.5
        );
        ndc.unproject(this.camera);
        const dir = ndc.sub(this.camera.position).normalize();
        const t = (targetZ - this.camera.position.z) / dir.z;
        return this.camera.position.clone().add(dir.multiplyScalar(t));
    }

    _updateEquationLayout() {
        if (this.fallbackMode || !this.currentGroup || !this.display3D) return;

        let rect = this._equationRect;
        if (!this.isFlipping || !rect) {
            const measured = this.equationDisplay.getBoundingClientRect();
            if (measured.width <= 0 || measured.height <= 0) return;
            rect = {
                left: measured.left,
                top: measured.top,
                right: measured.right,
                bottom: measured.bottom,
                width: measured.width,
                height: measured.height,
            };
            if (!this.isFlipping) {
                this._equationRect = rect;
            }
        }
        const isNarrow = rect.width < 560;
        const sidePaddingPx = isNarrow ? 6 : 12;

        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const worldCenter = this._screenToWorldAtZ(centerX, centerY, this.equationZ);
        this.currentGroup.position.copy(worldCenter);

        const worldTop = this._screenToWorldAtZ(centerX, rect.top, this.equationZ);
        const worldBottom = this._screenToWorldAtZ(centerX, rect.bottom, this.equationZ);
        const leftAnchor = this._screenToWorldAtZ(rect.left + sidePaddingPx, centerY, this.equationZ);
        const rightAnchor = this._screenToWorldAtZ(rect.right - sidePaddingPx, centerY, this.equationZ);
        const targetHeight = worldTop.distanceTo(worldBottom) * 0.72;
        const availableWidth = Math.max(0.0001, rightAnchor.x - leftAnchor.x);

        // 固定基准缩放：所有题目共用同一套尺寸，不再随题面长度/字符包围盒忽大忽小
        const display = this.display3D;
        const referenceHeight = (70 - 10) * display.unitScale + display.stickWidth * 2;
        const referenceWidth = 9 * display.spacing;
        const heightScale = targetHeight / referenceHeight;
        const widthScale = availableWidth / referenceWidth;
        const s = Math.max(isNarrow ? 0.16 : 0.32, Math.min(heightScale, widthScale, 2.6));
        this.currentGroup.scale.setScalar(s);

        // 固定缩放后左对齐；只有封面超出右边界时才按真实宽度收缩
        let box = new THREE.Box3().setFromObject(this.currentGroup);
        this.currentGroup.position.x += leftAnchor.x - box.min.x;

        box = new THREE.Box3().setFromObject(this.currentGroup);
        const currentWidth = Math.max(0.0001, box.max.x - box.min.x);
        if (currentWidth > availableWidth) {
            const fit = (availableWidth / currentWidth) * 0.985;
            this.currentGroup.scale.setScalar(Math.max(0.14, this.currentGroup.scale.x * fit));
            box = new THREE.Box3().setFromObject(this.currentGroup);
            this.currentGroup.position.x += leftAnchor.x - box.min.x;
        }
    }

    _startBurnSfx() {
        if (!this.burnSfx) return;
        this.burnSfx.loop = true;
        this.burnSfx.volume = 0.45;
        this.burnSfx.currentTime = 0;
        this.burnSfx.play().catch(() => {});
    }

    _stopBurnSfx() {
        if (this.burnSfx) {
            this.burnSfx.pause();
            this.burnSfx.currentTime = 0;
        }
    }

    _initVantaBackground() {
        if (this.fallbackMode || this.vantaUnavailable) return;
        if (!window.THREE || !window.VANTA || !window.VANTA.CELLS) return;
        this._destroyVanta();

        try {
            const scale = this._getVantaScale();
            this.vantaEffect = window.VANTA.CELLS({
                el: this.container || document.body,
                mouseControls: true,
                touchControls: true,
                gyroControls: false,
                minHeight: 200,
                minWidth: 200,
                scale,
                scaleMobile: scale,
                color1: 0x008c8c,
                color2: 0xf2e735,
                size: 1.5,
                speed: 1,
                backgroundColor: 0x060b16,
            });
            const canvas = this.vantaEffect
                && this.vantaEffect.renderer
                && this.vantaEffect.renderer.domElement;
            if (canvas) {
                this._vantaContextLostBound = (event) => {
                    if (event && event.preventDefault) event.preventDefault();
                    this.vantaUnavailable = true;
                    this._destroyVanta();
                };
                canvas.addEventListener('webglcontextlost', this._vantaContextLostBound, false);
            }
        } catch (err) {
            console.warn('Vanta CELLS init failed:', err);
            this.vantaEffect = null;
        }
    }

    _destroyVanta() {
        if (this._vantaContextLostBound && this.vantaEffect
            && this.vantaEffect.renderer && this.vantaEffect.renderer.domElement) {
            this.vantaEffect.renderer.domElement.removeEventListener(
                'webglcontextlost',
                this._vantaContextLostBound,
                false
            );
        }
        this._vantaContextLostBound = null;
        if (this.vantaEffect) {
            try { this.vantaEffect.destroy(); } catch (e) { /* ignore */ }
            this.vantaEffect = null;
        }
    }

    _getVantaScale() {
        const dpr = window.devicePixelRatio || 1;
        const maxDpr = this.qualityTier >= 1 ? 1 : 1.5;
        const maxPixels = this.qualityTier >= 1 ? 1000000 : 2000000;
        const w = Math.max(200, (this.container && this.container.offsetWidth) || window.innerWidth || 1);
        const h = Math.max(200, (this.container && this.container.offsetHeight) || window.innerHeight || 1);
        const desired = Math.max(0.5, Math.min(dpr, maxDpr, Math.sqrt(maxPixels / (w * h))));
        return Math.max(1, dpr / desired);
    }

    _resizeVanta() {
        if (!this.vantaEffect) return;
        const scale = this._getVantaScale();
        if (this.vantaEffect.options) {
            this.vantaEffect.options.scale = scale;
            this.vantaEffect.options.scaleMobile = scale;
        }
        if (typeof this.vantaEffect.resize === 'function') {
            this.vantaEffect.resize();
        }
    }

    _pauseVanta() {
        if (!this.vantaEffect || !this.vantaEffect.req) return;
        window.cancelAnimationFrame(this.vantaEffect.req);
        this.vantaEffect.req = null;
    }

    _resumeVanta() {
        if (!this.vantaEffect || this.vantaEffect.req) return;
        this.vantaEffect.prevNow = 0;
        this.vantaEffect.req = window.requestAnimationFrame(this.vantaEffect.animationLoop);
    }

    _initPaperDoodles() {
        if (!this.paperElement) return;

        let canvas = this.paperElement.querySelector('#paper-doodles');
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.id = 'paper-doodles';
            this.paperElement.appendChild(canvas);
        }

        this.paperDoodleCanvas = canvas;
        this.paperDoodleCtx = canvas.getContext('2d');
        this._drawPaperDoodles();
    }

    _drawPaperDoodles() {
        if (!this.paperDoodleCanvas || !this.paperDoodleCtx || !this.paperElement) return;

        const rect = this.paperElement.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(1, Math.floor(rect.width));
        const h = Math.max(1, Math.floor(rect.height));

        this.paperDoodleCanvas.width = Math.floor(w * dpr);
        this.paperDoodleCanvas.height = Math.floor(h * dpr);
        this.paperDoodleCanvas.style.width = `${w}px`;
        this.paperDoodleCanvas.style.height = `${h}px`;

        const ctx = this.paperDoodleCtx;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const inks = [
            'rgba(20, 40, 95, 0.22)',
            'rgba(55, 25, 90, 0.2)',
            'rgba(85, 20, 20, 0.16)',
            'rgba(30, 70, 60, 0.2)',
        ];
        const scribbleCount = 7 + Math.floor(Math.random() * 9);

        for (let i = 0; i < scribbleCount; i++) {
            ctx.strokeStyle = inks[Math.floor(Math.random() * inks.length)];
            ctx.lineWidth = 0.8 + Math.random() * 2.2;
            ctx.beginPath();
            const x0 = Math.random() * w;
            const y0 = Math.random() * h;
            ctx.moveTo(x0, y0);
            const seg = 2 + Math.floor(Math.random() * 4);
            for (let s = 0; s < seg; s++) {
                const cx = x0 + (Math.random() - 0.5) * (w * 0.28);
                const cy = y0 + (Math.random() - 0.5) * (h * 0.22);
                const ex = x0 + (Math.random() - 0.5) * (w * 0.36);
                const ey = y0 + (Math.random() - 0.5) * (h * 0.28);
                ctx.quadraticCurveTo(cx, cy, ex, ey);
            }
            ctx.stroke();
        }

        const marks = ['?', '✓', '!', 'x', '2+3=5', '7-1=6', 'a+b', '∴'];
        const markCount = 4 + Math.floor(Math.random() * 6);
        for (let i = 0; i < markCount; i++) {
            const txt = marks[Math.floor(Math.random() * marks.length)];
            const fs = 12 + Math.floor(Math.random() * 16);
            ctx.font = `${fs}px "Segoe Script", "Comic Sans MS", cursive`;
            ctx.fillStyle = inks[Math.floor(Math.random() * inks.length)];
            const x = 14 + Math.random() * (w - 28);
            const y = 22 + Math.random() * (h - 32);
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate((Math.random() - 0.5) * 0.7);
            ctx.fillText(txt, 0, 0);
            ctx.restore();
        }
    }

    _scheduleDoodleRedraw(delay = 160) {
        if (this.doodleResizeTimer) {
            window.clearTimeout(this.doodleResizeTimer);
        }
        this.doodleResizeTimer = window.setTimeout(() => {
            if (!this.isFlipping) {
                this._drawPaperDoodles();
            }
            this.doodleResizeTimer = null;
        }, delay);
    }

    _renderFallbackEquation(eq) {
        if (!this.equationDisplay) return;
        this.equationDisplay.textContent = '';
        const wrap = document.createElement('div');
        wrap.className = 'fallback-equation';
        const note = document.createElement('div');
        note.className = 'fallback-note';
        note.textContent = this.i18n.getCurrentLanguage() === 'zh'
            ? '当前为简化文字视图（3D 画面不可用）'
            : 'Simple text view (3D view unavailable)';
        const value = document.createElement('div');
        value.className = 'fallback-equation-text';
        value.textContent = String(eq || '');
        wrap.appendChild(note);
        wrap.appendChild(value);
        this.equationDisplay.appendChild(wrap);
    }

    _enterFallbackMode() {
        if (this.fallbackMode) return;
        this.fallbackMode = true;
        this._stopLoop();
        this._stopBurnSfx();
        this._destroyVanta();
        if (this.contextRecoveryTimer) {
            window.clearTimeout(this.contextRecoveryTimer);
            this.contextRecoveryTimer = null;
        }
        this.contextLost = false;
        if (this.renderer) {
            try { this.renderer.dispose(); } catch (e) { /* ignore */ }
            this.renderer = null;
        }
        if (this.canvas) this.canvas.style.display = 'none';
        if (this.feedback) this.feedback.classList.add('hidden');
        this.currentGroup = null;
        this.isBurning = false;
        if (this.currentPuzzle) {
            this._renderFallbackEquation(this.currentPuzzle.eq);
        }
    }

    init() {
        if (this._initialized || this._initializing) return;
        this._initializing = true;
        if (window.THREE) {
            this.clock = new THREE.Clock();
            try {
                this._setupThree();
            } catch (err) {
                console.warn('WebGL init failed:', err);
                this._enterFallbackMode();
            }
        } else {
            console.warn('THREE unavailable, using simplified view');
            this._enterFallbackMode();
        }
        this._setupRules();
        this._bindUI();
        this._initPaperDoodles();
        this.currentMode = this.modeSelect?.value === 'handwritten' ? 'handwritten' : 'standard';
        this.currentMoveCount = Number(this.moveSelect?.value || 1);
        this.currentDifficulty = Number(this.difficultySelect?.value || 1);
        this.ruleManager.switchMode(this.currentMode);
        if (this.display3D) this.display3D.mode = this.currentMode;
        this._applyI18n();
        this._loadCases();
        this._initialized = true;
        this._initializing = false;
        this.isActive = true;
        this._loadPuzzle();
        if (!this.fallbackMode) {
            this._initVantaBackground();
            this._startLoop();
        }
    }

    _applyRendererSize() {
        if (!this.renderer) return;
        const dprCap = this.qualityTier >= 2 ? 0.85 : (this.qualityTier >= 1 ? 1 : 1.5);
        const maxPixels = this.qualityTier >= 2 ? 1000000 : (this.qualityTier >= 1 ? 1200000 : 2000000);
        const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
        const budgetDpr = Math.sqrt(maxPixels / Math.max(1, this.width * this.height));
        this.renderer.setPixelRatio(Math.max(0.5, Math.min(dpr, budgetDpr)));
        this.renderer.setSize(this.width, this.height);
    }

    _setupThree() {
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: true,
        });
        this._applyRendererSize();

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(45, this.width / this.height, 0.1, 100);
        this.camera.position.set(0, 0.25, 8.0);
        this.camera.lookAt(0, 0, 0);
        this.camera.updateMatrixWorld();

        const ambient = new THREE.AmbientLight(0xffffff, 0.2);
        this.scene.add(ambient);
        const hemi = new THREE.HemisphereLight(0xfff4e2, 0x24324a, 0.5);
        this.scene.add(hemi);
        const key = new THREE.DirectionalLight(0xfff2dc, 0.95);
        key.position.set(2.5, 3.5, 4);
        this.scene.add(key);
        const rim = new THREE.DirectionalLight(0x8fc8ff, 0.6);
        rim.position.set(-3, 1.5, -2);
        this.scene.add(rim);

        this.display3D = new MatchstickDisplay3D(this.scene, 'standard');

        this._onResizeBound = () => this._onResize();
        window.addEventListener('resize', this._onResizeBound);
        this._onLayoutScrollBound = () => this._scheduleEquationLayoutSync();
        if (this.viewGame) {
            this.viewGame.addEventListener('scroll', this._onLayoutScrollBound, { passive: true });
        }
        window.addEventListener('scroll', this._onLayoutScrollBound, { passive: true, capture: true });
        document.addEventListener('scroll', this._onLayoutScrollBound, { passive: true, capture: true });
        this._onVisualViewportBound = (event) => {
            if (event && event.type === 'resize') {
                this._syncEquationLayoutWithFocusBurst();
            } else {
                this._scheduleEquationLayoutSync();
            }
        };
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', this._onVisualViewportBound, { passive: true });
            window.visualViewport.addEventListener('scroll', this._onVisualViewportBound, { passive: true });
        }
        this._onViewportFocusBound = (event) => {
            if (event && event.target === this.answerInput) {
                this._syncEquationLayoutWithFocusBurst();
            }
        };
        document.addEventListener('focusin', this._onViewportFocusBound, true);
        document.addEventListener('focusout', this._onViewportFocusBound, true);
        this._onVisibilityChangeBound = () => this._onVisibilityChange();
        document.addEventListener('visibilitychange', this._onVisibilityChangeBound);
        this._onContextLostBound = (event) => this._onContextLost(event);
        this.canvas.addEventListener('webglcontextlost', this._onContextLostBound, false);
        this._onContextRestoredBound = () => this._onContextRestored();
        this.canvas.addEventListener('webglcontextrestored', this._onContextRestoredBound, false);
    }

    _setupRules() {
        this.ruleManager = new RuleManager();
        this.ruleManager.registerMode(StandardMode.getName(), new StandardMode().build());
        this.ruleManager.registerMode(HandwrittenMode.getName(), new HandwrittenMode().build());
        this.ruleManager.switchMode(StandardMode.getName());
        this.solver = new MatchstickSolver(this.ruleManager, 1);
        this.puzzleGenerator = new PuzzleGenerator(this.solver, this.ruleManager);
    }

    _loadCases() {
        try {
            const json = casesData;
            const collect = (arr = []) => arr
                .map(item => ({
                    eq: item.equation || item.eq || item.question || item[0],
                    moves: item.moves || (item.maxMutations ? 2 : 1),
                }))
                .filter(item => !!item.eq);

            this.casePools.standard = [
                ...collect(json.standardMode1Match),
                ...collect(json.standardMode2Match),
            ];
            this.casePools.handwritten = [
                ...collect(json.handwrittenMode1Match),
                ...collect(json.handwrittenMode2Match),
            ];
        } catch (e) {
            console.info('Use built-in puzzles fallback.', e);
        }
    }

    _preparePuzzleSync(excludeEq = null) {
        if (!this.puzzleGenerator) return null;

        const generated = this.puzzleGenerator.generate({
            mode: this.currentMode,
            moveCount: this.currentMoveCount,
            difficulty: this.currentDifficulty,
            pool: this.casePools[this.currentMode] || [],
            excludeEq,
        });
        if (!generated) return null;

        const solutions = generated.solutions || [];
        return {
            puzzle: generated.puzzle,
            solutions,
            solutionSet: new Set(solutions.map(s => this._normalizeEquationString(s.str || s.solution || s))),
        };
    }

    _scheduleNextPuzzlePreparation() {
        if (this.isPreparingNextPuzzle || this.nextPreparedPuzzle) return;
        this.isPreparingNextPuzzle = true;
        const prepare = () => {
            if (!this.isActive) {
                this.isPreparingNextPuzzle = false;
                return;
            }
            this.nextPreparedPuzzle = this._preparePuzzleSync(this.currentPuzzle?.eq || null);
            this.isPreparingNextPuzzle = false;
        };
        if (window.requestIdleCallback) {
            window.requestIdleCallback(prepare, { timeout: 800 });
        } else {
            window.setTimeout(prepare, 0);
        }
    }

    _bindUI() {
        document.getElementById('submit-btn').addEventListener('click', () => this._submit());
        document.getElementById('answer-input').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this._submit();
        });
        document.getElementById('new-puzzle-btn').addEventListener('click', () => this._loadPuzzle());
        document.getElementById('show-solution-btn').addEventListener('click', () => this._showSolution());
        this.hintBtn.addEventListener('click', () => this._giveHint());
        this.langToggleBtn?.addEventListener('click', () => {
            const newLang = this.i18n.getCurrentLanguage() === 'zh' ? 'en' : 'zh';
            this.i18n.setLanguage(newLang);
            this._applyI18n();
        });

        if (this.modeSelect) {
            this.modeSelect.addEventListener('change', () => {
                this.currentMode = this.modeSelect.value === 'handwritten' ? 'handwritten' : 'standard';
                this.ruleManager.switchMode(this.currentMode);
                if (this.display3D) this.display3D.mode = this.currentMode;
                this.nextPreparedPuzzle = null;
                this._loadPuzzle();
            });
        }

        if (this.moveSelect) {
            this.moveSelect.addEventListener('change', () => {
                this.currentMoveCount = Number(this.moveSelect.value || 1);
                this._updateInstruction();
                this.nextPreparedPuzzle = null;
                this._loadPuzzle();
            });
        }

        if (this.difficultySelect) {
            this.difficultySelect.addEventListener('change', () => {
                this.currentDifficulty = Number(this.difficultySelect.value || 1);
                this.nextPreparedPuzzle = null;
                this._loadPuzzle();
            });
        }
    }

    _clearLayoutSyncTimers() {
        if (this.layoutSyncRaf !== null) {
            window.cancelAnimationFrame(this.layoutSyncRaf);
            this.layoutSyncRaf = null;
        }
        if (this.layoutSyncTimers.length) {
            this.layoutSyncTimers.forEach((id) => window.clearTimeout(id));
            this.layoutSyncTimers = [];
        }
    }

    _syncEquationLayout() {
        if (!this.isActive || this.fallbackMode || this.contextLost) return;
        if (!this.currentGroup || !this.display3D) return;
        this._updateEquationLayout();
    }

    _scheduleEquationLayoutSync() {
        if (!this.isActive || this.fallbackMode) return;
        if (this.layoutSyncRaf !== null) return;
        if (typeof window.requestAnimationFrame !== 'function') {
            this._syncEquationLayout();
            return;
        }
        this.layoutSyncRaf = window.requestAnimationFrame(() => {
            this.layoutSyncRaf = null;
            this._syncEquationLayout();
        });
    }

    _syncEquationLayoutWithFocusBurst() {
        if (!this.isActive || this.fallbackMode) return;
        this._clearLayoutSyncTimers();
        this._scheduleEquationLayoutSync();
        [80, 200, 400, 650, 900].forEach((delay) => {
            this.layoutSyncTimers.push(window.setTimeout(() => {
                this._syncEquationLayout();
            }, delay));
        });
    }

    _onResize() {
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        if (this.fallbackMode) {
            this._scheduleDoodleRedraw();
            return;
        }
        if (!this.renderer || !this.isActive || this.contextLost) return;
        this._applyRendererSize();
        this.camera.aspect = this.width / this.height;
        this.camera.updateProjectionMatrix();
        this._updateEquationLayout();
        this._scheduleDoodleRedraw();
        this._resizeVanta();
    }

    _onVisibilityChange() {
        if (!this._initialized) return;
        if (document.hidden) {
            this._stopLoop();
            this._stopBurnSfx();
            this._pauseVanta();
        } else if (this.isActive && !this.contextLost && !this.fallbackMode) {
            this._resumeVanta();
            this._startLoop();
        }
    }

    _onContextLost(event) {
        if (event && event.preventDefault) event.preventDefault();
        this.contextLost = true;
        this._stopLoop();
        this._stopBurnSfx();
        this._pauseVanta();
        this._showFeedback(this.i18n.getCurrentLanguage() === 'zh' ? '3D 画面已暂停，正在尝试恢复…' : '3D view paused, restoring…', false);
        if (this.contextRecoveryTimer) window.clearTimeout(this.contextRecoveryTimer);
        this.contextRecoveryTimer = window.setTimeout(() => {
            this.contextRecoveryTimer = null;
            if (this.contextLost && this.isActive && !this.fallbackMode) {
                this._enterFallbackMode();
            }
        }, 2500);
    }

    _onContextRestored() {
        if (this.contextRecoveryTimer) {
            window.clearTimeout(this.contextRecoveryTimer);
            this.contextRecoveryTimer = null;
        }
        if (this.fallbackMode) return;
        this.contextLost = false;
        if (!this.isActive) return;
        this._onResize();
        this._resumeVanta();
        if (this.feedback) this.feedback.classList.add('hidden');
        this._startLoop();
    }

    pause() {
        if (!this._initialized) return;
        this.isActive = false;
        this._stopLoop();
        this._stopBurnSfx();
        if (this.contextRecoveryTimer) {
            window.clearTimeout(this.contextRecoveryTimer);
            this.contextRecoveryTimer = null;
        }
        if (this.doodleResizeTimer) {
            window.clearTimeout(this.doodleResizeTimer);
            this.doodleResizeTimer = null;
        }
        if (this.flipTimers.length) {
            this.flipTimers.forEach((id) => window.clearTimeout(id));
            this.flipTimers = [];
            this.isFlipping = false;
            if (this.paperElement) this.paperElement.classList.remove('is-flipping');
        }
        if (this.fallbackMode) this.isBurning = false;
        this._clearLayoutSyncTimers();
        this._destroyVanta();
    }

    resume() {
        if (!this._initialized) {
            this.init();
            return;
        }
        if (this.isActive) return;
        this.isActive = true;
        if (this.fallbackMode) {
            this._scheduleDoodleRedraw(0);
            return;
        }
        this._onResize();
        if (!this.vantaEffect && !this.vantaUnavailable) this._initVantaBackground();
        this._scheduleDoodleRedraw(0);
        this._startLoop();
    }

    _loadPuzzle({ redrawDoodles = true } = {}) {
        if (this.display3D && !this.fallbackMode) {
            this.display3D.clear();
        }
        this.isBurning = false;
        this._stopBurnSfx();
        this.feedback.classList.add('hidden');
        this.hintText.textContent = '';
        if (redrawDoodles) {
            this._drawPaperDoodles();
        }

        let prepared = this.nextPreparedPuzzle;
        this.nextPreparedPuzzle = null;
        if (!prepared) {
            prepared = this._preparePuzzleSync();
        }
        if (!prepared) {
            this._showFeedback(this._t('gameNoPuzzle'), false);
            return;
        }

        this.currentPuzzle = prepared.puzzle;
        this._solutions = prepared.solutions;
        this._solutionSet = prepared.solutionSet;
        this.moveCountEl.textContent = this.currentMoveCount;
        this._updateInstruction();

        if (this.fallbackMode || !this.display3D) {
            this.currentGroup = null;
            this._renderFallbackEquation(this.currentPuzzle.eq);
        } else {
            // render equation in 3D
            const group = this.display3D.createEquation3D(this.currentPuzzle.eq);
            this.scene.add(group);
            this.currentGroup = group;
            this._updateEquationLayout();
        }

        // 后台准备下一题（保证有解）
        this._scheduleNextPuzzlePreparation();

        this.answerInput.value = '';
        this.answerInput.placeholder = this._t('gameAnswerPlaceholder');
        this.answerInput.focus();
        this._syncEquationLayoutWithFocusBurst();
    }

    _submit() {
        const ans = (this.answerInput.value || '').trim();
        if (this.isBurning) return;
        if (!ans) {
            this._showFeedback(this._t('gameEnterAnswer'), false);
            return;
        }

        const normalizedInput = normalizeInputForMode(ans, this.currentMode);
        const tokens = tokenizeEquation(normalizedInput);
        const legals = this.ruleManager.getRules().legals || this.ruleManager.getLegals();
        const illegal = tokens.some(t => !legals.includes(t));
        if (illegal) {
            this._showFeedback(this._t('gameIllegalChar'), false);
            return;
        }

        if (!Evaluator.evaluate(tokens)) {
            this._showFeedback(this._t('gameInvalidEquation'), false);
            return;
        }

        // 如果原式已经成立，不算作解
        if (Evaluator.evaluate(tokenizeEquation(this.currentPuzzle.eq)) && normalizedInput === this.currentPuzzle.eq.replace(/[x×]/g, '*')) {
            this._showFeedback(this._t('gameNeedModify'), false);
            return;
        }

        const normalizedAnswer = this._normalizeEquationString(normalizedInput);
        const isSolution = this._solutions.length === 0
            ? true
            : this._solutionSet.has(normalizedAnswer);

        if (isSolution) {
            this._onCorrect();
        } else {
            this._showFeedback(this._t('gameNotMatched'), false);
        }
    }

    _onCorrect() {
        this.score += 100;
        this.level += 1;
        this.scoreEl.textContent = this.score;
        this.levelEl.textContent = this.level;
        this.isBurning = true;

        this._showFeedback(this._t('gameCorrectBurning'), true);
        this._scheduleNextPuzzlePreparation();
        if (this.fallbackMode || !this.display3D) {
            this._stopBurnSfx();
            this.flipTimers = [
                window.setTimeout(() => {
                    this.flipTimers = [];
                    this._loadPuzzle();
                }, 900),
            ];
            return;
        }
        this.display3D.igniteAll();
        this._startBurnSfx();
    }

    _flipToNextPuzzle() {
        if (this.isFlipping || !this.paperElement) return;
        this.isFlipping = true;
        this.paperElement.classList.add('is-flipping');

        this.flipTimers = [
            window.setTimeout(() => {
                this._loadPuzzle({ redrawDoodles: false });
            }, 380),
            window.setTimeout(() => {
                this.paperElement.classList.remove('is-flipping');
                this.isFlipping = false;
                this._updateEquationLayout();
                this._drawPaperDoodles();
                this.flipTimers = [];
            }, 860),
        ];
    }

    _showSolution() {
        if (!this._solutions || this._solutions.length === 0) {
            this._showFeedback(this._t('gameNoSolution'), false);
            return;
        }
        const first = this._solutions[0];
        const s = first.str || first.solution || first;
        let answer = this._normalizeEquationString(s).replace(/\*/g, 'x');
        if (this.currentMode === 'handwritten') {
            answer = humanizeHandwrittenEquation(answer);
        }
        this.answerInput.value = answer;
        this.hintText.textContent = this._t('gameSolutionPrefix') + this._methodDescription(first.method);
    }

    _giveHint() {
        if (!this._solutions || this._solutions.length === 0) {
            this._showFeedback(this._t('gameNoHint'), false);
            return;
        }
        const pick = this._solutions[Math.floor(Math.random() * this._solutions.length)];
        this.hintText.textContent = this._t('gameHintPrefix') + this._methodDescription(pick.method);
    }

    _showFeedback(msg, ok) {
        this.feedback.textContent = msg;
        this.feedback.classList.remove('hidden');
        this.feedback.classList.toggle('success', !!ok);
        this.feedback.classList.toggle('error', !ok);
    }

    _startLoop() {
        if (this.fallbackMode || !this.renderer || this.rafId !== null || this.contextLost) return;
        if (document.hidden) return;
        if (this.clock) this.clock.getDelta();
        this.rafId = requestAnimationFrame(() => this._loop());
    }

    _stopLoop() {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
    }

    _recordFrameTiming(rawDelta) {
        if (this.qualityTier >= 2) return;
        if (this._frameWarmup < 30) {
            this._frameWarmup++;
            return;
        }
        this._frameSampleTime += rawDelta;
        this._frameSamples++;
        if (this._frameSamples >= 90) {
            const avg = this._frameSampleTime / this._frameSamples;
            this._frameSamples = 0;
            this._frameSampleTime = 0;
            if (avg > 0.04) this._degradeQuality();
        }
    }

    _degradeQuality() {
        if (this.qualityTier >= 2 || this.fallbackMode) return;
        this.qualityTier++;
        this._frameWarmup = 30;
        this._frameSamples = 0;
        this._frameSampleTime = 0;
        this._applyRendererSize();
        if (this.qualityTier >= 2) {
            this._destroyVanta();
            if (this.display3D && this.display3D.setEffectsEnabled) {
                this.display3D.setEffectsEnabled(false);
            }
        } else {
            this._resizeVanta();
        }
    }

    _loop() {
        this.rafId = null;
        if (!this.isActive || document.hidden || this.contextLost || this.fallbackMode || !this.renderer) return;
        const rawDelta = this.clock.getDelta();
        const delta = Math.min(rawDelta, 0.1);
        this._recordFrameTiming(rawDelta);

        this.display3D.update(delta);

        if (this.isBurning && this.display3D.areAllBurned()) {
            this._flipToNextPuzzle();
        }

        this.renderer.render(this.scene, this.camera);
        this.rafId = requestAnimationFrame(() => this._loop());
    }
}

if (!(typeof __XHS_MINITOOL__ !== 'undefined' && __XHS_MINITOOL__)) {
    window.addEventListener('DOMContentLoaded', () => {
        const game = new GameController();
        game.init();
    });
}
