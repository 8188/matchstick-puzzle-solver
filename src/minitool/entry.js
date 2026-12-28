import '../ui/app.js';
import { GameController } from '../ui/game/GameController.js';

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

window.addEventListener('DOMContentLoaded', initMinitoolShell);
