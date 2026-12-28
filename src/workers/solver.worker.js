import { RuleManager } from '../core/rules.js';
import { MatchstickSolver } from '../core/solver.js';
import { StandardMode } from '../modes/standard.js';
import { HandwrittenMode } from '../modes/handwritten.js';

const ruleManager = new RuleManager();
ruleManager.registerMode(StandardMode.getName(), new StandardMode().build());
ruleManager.registerMode(HandwrittenMode.getName(), new HandwrittenMode().build());

const solvers = new Map();
const getSolver = (moveCount) => {
    let solver = solvers.get(moveCount);
    if (!solver) {
        solver = new MatchstickSolver(ruleManager, moveCount);
        solvers.set(moveCount, solver);
    }
    return solver;
};

self.onmessage = (event) => {
    const { id, equation, mode, moveCount, maxMutations } = event.data || {};
    try {
        ruleManager.switchMode(mode);
        const start = performance.now();
        const result = getSolver(moveCount).solve(equation, { maxMutations });
        const duration = performance.now() - start;
        self.postMessage({ id, result, duration });
    } catch (err) {
        self.postMessage({ id, error: String((err && err.message) || err) });
    }
};
