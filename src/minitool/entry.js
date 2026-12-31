import '../ui/app.js';
import { GameController } from '../ui/game/GameController.js';

const isVisibleRect = (rect) => !!rect && Number(rect.width) > 0 && Number(rect.height) > 0;

function readCssSafeTop() {
    try {
        const value = getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top');
        const parsed = parseFloat(value);
        return Number.isFinite(parsed) ? parsed : 0;
    } catch (e) {
        return 0;
    }
}

function applyWindowInfo(info) {
    if (!info) return;
    const safeTop = Math.max(
        Number(info.safeArea && info.safeArea.top) || 0,
        readCssSafeTop()
    );
    const menuButtons = info.menuButtons || {};
    const capsule = menuButtons.capsule;
    const buttonRects = isVisibleRect(capsule)
        ? [capsule]
        : [menuButtons.back, menuButtons.me, menuButtons.share].filter(isVisibleRect);
    const contentTop = buttonRects.reduce(
        (top, rect) => Math.max(top, Number(rect.bottom) || 0),
        safeTop
    );
    document.documentElement.style.setProperty('--content-top', `${contentTop + 8}px`);
}

function initHostContentInsets() {
    const xhs = window.xhs;
    const launchOptions = xhs && xhs.launchOptions;
    const launchEnv = launchOptions && launchOptions.miniToolEnv;
    const snapshot = launchEnv && launchEnv.windowInfo;
    if (snapshot) applyWindowInfo(snapshot);

    const miniTool = xhs && xhs.miniTool;
    if (!miniTool || typeof miniTool.getWindowInfo !== 'function') return;

    const refresh = () => {
        try {
            const result = miniTool.getWindowInfo();
            if (result && typeof result.then === 'function') {
                result.then(applyWindowInfo).catch(() => {});
            } else if (result) {
                applyWindowInfo(result);
            }
        } catch (e) { /* ignore host layout errors */ }
    };

    refresh();
    window.setTimeout(refresh, 300);

    let resizeTimer = null;
    window.addEventListener('resize', () => {
        if (resizeTimer) window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => {
            resizeTimer = null;
            refresh();
        }, 120);
    }, { passive: true });
}

function initMinitoolShell() {
    const appShell = document.getElementById('app-shell');
    const gameView = document.getElementById('view-game');
    const openGameBtn = document.getElementById('open-game');
    const gameBackBtn = document.getElementById('game-back');
    if (!appShell || !gameView) return;

    let game = null;

    const showGame = () => {
        if (!gameView.classList.contains('hidden')) return;
        appShell.classList.add('hidden');
        gameView.classList.remove('hidden');
        gameView.scrollTop = 0;
        if (window.scrollTo) window.scrollTo(0, 0);
        if (!game) {
            game = new GameController();
            game.init();
        } else {
            game.resume();
        }
    };

    const hideGame = () => {
        if (game) game.pause();
        gameView.classList.add('hidden');
        appShell.classList.remove('hidden');
        if (window.scrollTo) window.scrollTo(0, 0);
    };

    if (openGameBtn) openGameBtn.addEventListener('click', showGame);
    if (gameBackBtn) gameBackBtn.addEventListener('click', hideGame);
}

window.addEventListener('DOMContentLoaded', () => {
    initHostContentInsets();
    initMinitoolShell();
});
