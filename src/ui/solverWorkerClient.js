export function createSolverWorker() {
    return new Worker(new URL('../workers/solver.worker.js', import.meta.url), { type: 'module' });
}
