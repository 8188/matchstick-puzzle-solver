import { Evaluator } from '../../core/evaluator.js';
import { tokenizeEquation } from '../../core/tokenizer.js';

const HANDWRITTEN_MAP = {
    '0': '(0)H',
    '1': '(1)H',
    '4': '(4)H',
    '6': '(6)H',
    '7': '(7)H',
    '9': '(9)H',
};

const NUMBER_PATTERNS = {
    1: [
        { lens: [1, 1, 1], ops: ['+', '-', '*', '/'] },
    ],
    2: [
        { lens: [1, 1, 2], ops: ['+', '*'] },
        { lens: [2, 1, 1], ops: ['-', '/'] },
    ],
    3: [
        { lens: [2, 1, 2], ops: ['+', '-', '*', '/'] },
        { lens: [1, 2, 2], ops: ['+', '*'] },
        { lens: [2, 2, 1], ops: ['-', '/'] },
    ],
    4: [
        { lens: [2, 2, 2], ops: ['+', '-'] },
    ],
    6: [
        { lens: [2, 1, 3], ops: ['*', '+'] },
        { lens: [1, 2, 3], ops: ['*', '+'] },
        { lens: [2, 2, 3], ops: ['+'] },
        { lens: [3, 1, 2], ops: ['/'] },
        { lens: [3, 2, 2], ops: ['/', '-'] },
        { lens: [3, 2, 1], ops: ['/', '-'] },
    ],
    8: [
        { lens: [2, 1, 3], ops: ['*'] },
        { lens: [1, 2, 3], ops: ['*'] },
        { lens: [2, 2, 3], ops: ['+'] },
        { lens: [3, 1, 2], ops: ['/'] },
        { lens: [3, 2, 2], ops: ['/', '-'] },
        { lens: [3, 2, 1], ops: ['/', '-'] },
    ],
};

const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (arr) => arr[randInt(0, arr.length - 1)];
const randByLen = (len) => {
    if (len <= 1) return String(randInt(0, 9));
    if (len === 2) return String(randInt(10, 99));
    return String(randInt(100, 999));
};

export function normalizeEquationString(eq) {
    return tokenizeEquation(String(eq || '').trim())
        .filter(t => t !== ' ')
        .map(t => (t === 'x' || t === '×') ? '*' : t)
        .join('');
}

export function getNumberLengths(eq) {
    const plain = String(eq).replace(/\((\d+)\)H/g, '$1');
    const nums = plain.match(/\d+/g) || [];
    return nums.map(n => n.length);
}

export function matchesDifficulty(eq, level) {
    const lengths = getNumberLengths(eq);
    const two = lengths.filter(n => n === 2).length;
    const three = lengths.filter(n => n === 3).length;

    switch (Number(level)) {
        case 1: return lengths.length === 3 && lengths.every(n => n === 1);
        case 2: return lengths.length === 3 && two === 1;
        case 3: return lengths.length === 3 && two === 2;
        case 4: return lengths.length === 3 && two === 3;
        case 5: return lengths.length === 4;
        case 6: return lengths.length >= 3 && three === 1;
        case 7: return lengths.length === 4 && two >= 1;
        case 8: return lengths.length >= 3 && three === 1 && two >= 1;
        default: return true;
    }
}

export function isCleanEquation(eq) {
    const plain = String(eq || '').replace(/\((\d+)\)H/g, '$1');
    if (!/^\d+(?:[+\-*/]\d+)*=\d+(?:[+\-*/]\d+)*$/.test(plain)) return false;
    if (/(^|[=+\-*/])0\d/.test(plain)) return false;
    if (/\/0(?!\d)/.test(plain)) return false;
    return true;
}

export class PuzzleGenerator {
    constructor(solver, ruleManager) {
        this.solver = solver;
        this.ruleManager = ruleManager;
        this.usedByMode = {
            standard: new Set(),
            handwritten: new Set(),
        };
    }

    generate({ mode, moveCount, difficulty, pool = [], excludeEq = null }) {
        this.ruleManager.switchMode(mode);
        const used = this.usedByMode[mode] || (this.usedByMode[mode] = new Set());
        const excludeNorm = excludeEq ? normalizeEquationString(excludeEq) : null;

        const maxAttempts = moveCount === 1 ? 90 : 50;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            const validEq = this._generateValidEquation(difficulty);
            if (!validEq) continue;

            const formatted = this._formatForMode(validEq, mode);
            const tokens = tokenizeEquation(formatted);
            const corrupted = this._corruptTokens(tokens, moveCount, this.ruleManager.getRules());
            if (!corrupted) continue;

            const eq = corrupted.join('');
            const norm = normalizeEquationString(eq);
            if (used.has(norm)) continue;
            if (excludeNorm && excludeNorm === norm) continue;
            if (!isCleanEquation(eq)) continue;
            if (Evaluator.evaluate(tokenizeEquation(eq))) continue;
            if (!matchesDifficulty(eq, difficulty)) continue;

            const result = this._tryPuzzle(eq, moveCount, used);
            if (result) return result;
        }

        const candidates = pool
            .filter(p => p && p.eq &&
                (p.moves || 1) === moveCount &&
                matchesDifficulty(p.eq, difficulty) &&
                !used.has(normalizeEquationString(p.eq)) &&
                normalizeEquationString(p.eq) !== excludeNorm)
            .sort(() => Math.random() - 0.5);

        for (const puzzle of candidates) {
            if (!isCleanEquation(puzzle.eq)) continue;
            if (Evaluator.evaluate(tokenizeEquation(puzzle.eq))) continue;
            const result = this._tryPuzzle(puzzle.eq, moveCount, used);
            if (result) return result;
        }

        return null;
    }

    _tryPuzzle(eq, moveCount, used) {
        this.solver.moveCount = moveCount;
        const solutions = this.solver.solve(eq, {
            maxMutations: moveCount === 1 ? 12000 : 14000,
        }).solutions || [];
        if (!solutions.length) return null;
        used.add(normalizeEquationString(eq));
        return {
            puzzle: { eq, moves: moveCount },
            solutions,
        };
    }

    _generateValidEquation(level) {
        switch (Number(level)) {
            case 5:
                return this._generateFourNumber(false);
            case 7:
                return this._generateFourNumber(true);
            default: {
                const patterns = NUMBER_PATTERNS[Number(level)];
                if (!patterns) return null;
                for (let attempts = 0; attempts < 40; attempts++) {
                    const pattern = pick(patterns);
                    const eq = this._buildThreeNumber(pattern.lens, pattern.ops);
                    if (eq && isCleanEquation(eq) && matchesDifficulty(eq, level) &&
                        Evaluator.evaluate(tokenizeEquation(eq))) {
                        return eq;
                    }
                }
                return null;
            }
        }
    }

    _buildThreeNumber([lenA, lenB, lenC], ops) {
        for (let tries = 0; tries < 60; tries++) {
            const op = pick(ops);
            let a;
            let b;
            let c;

            if (op === '/') {
                b = randByLen(lenB);
                c = randByLen(lenC);
                const bv = Number(b);
                const cv = Number(c);
                if (bv === 0) continue;
                a = String(bv * cv);
                if (a.length !== lenA) continue;
            } else {
                a = randByLen(lenA);
                b = randByLen(lenB);
                const av = Number(a);
                const bv = Number(b);
                const value = op === '+' ? av + bv : op === '-' ? av - bv : av * bv;
                if (value < 0) continue;
                c = String(value);
                if (c.length !== lenC) continue;
            }

            return `${a}${op}${b}=${c}`;
        }
        return null;
    }

    _generateFourNumber(requireTwoDigit) {
        for (let tries = 0; tries < 200; tries++) {
            let a;
            let b;
            let c;
            if (requireTwoDigit) {
                if (Math.random() < 0.7) {
                    a = randInt(10, 99);
                    b = randInt(0, 9);
                    c = randInt(0, 9);
                } else {
                    a = randInt(0, 9);
                    b = randInt(0, 9);
                    c = randInt(0, 9);
                }
            } else {
                a = randInt(0, 9);
                b = randInt(0, 9);
                c = randInt(0, 9);
            }

            const op1 = pick(['+', '-']);
            const op2 = pick(['+', '-']);
            const first = op1 === '+' ? a + b : a - b;
            const d = op2 === '+' ? first + c : first - c;
            if (d < 0) continue;
            if (requireTwoDigit ? d > 99 : d > 9) continue;

            const eq = `${a}${op1}${b}${op2}${c}=${d}`;
            if (!isCleanEquation(eq)) continue;
            if (!matchesDifficulty(eq, requireTwoDigit ? 7 : 5)) continue;
            if (!Evaluator.evaluate(tokenizeEquation(eq))) continue;
            return eq;
        }
        return null;
    }

    _formatForMode(eq, mode) {
        if (mode !== 'handwritten') return eq;
        return eq.replace(/[014679]/g, (digit) => HANDWRITTEN_MAP[digit]);
    }

    _corruptTokens(tokens, moveCount, rules) {
        if (moveCount === 1) {
            const candidates = this._singleCorruptions(tokens, rules);
            return candidates.length ? pick(candidates).tokens : null;
        }

        const roll = Math.random();
        if (roll < 0.28) {
            const candidates = [];
            for (let i = 0; i < tokens.length; i++) {
                const targets = rules.trans2 && rules.trans2[tokens[i]];
                if (!targets) continue;
                for (const target of targets) {
                    if (target === ' ' || target === tokens[i]) continue;
                    const next = tokens.slice();
                    next[i] = target;
                    candidates.push(next);
                }
            }
            if (candidates.length) return pick(candidates);
        }

        if (roll < 0.48) {
            const candidates = [];
            for (let i = 0; i < tokens.length; i++) {
                const subs2 = rules.subs2 && rules.subs2[tokens[i]];
                if (!subs2) continue;
                for (const sub of subs2) {
                    if (sub === ' ' || sub === tokens[i]) continue;
                    for (let j = 0; j < tokens.length; j++) {
                        if (j === i) continue;
                        const adds2 = rules.adds2 && rules.adds2[tokens[j]];
                        if (!adds2) continue;
                        for (const add of adds2) {
                            if (add === ' ' || add === tokens[j]) continue;
                            const next = tokens.slice();
                            next[i] = sub;
                            next[j] = add;
                            candidates.push(next);
                        }
                    }
                }
            }
            if (candidates.length) return pick(candidates);
        }

        const firstList = this._singleCorruptions(tokens, rules);
        if (!firstList.length) return null;
        const first = pick(firstList);
        const forbidden = new Set(first.used);
        const secondList = this._singleCorruptions(tokens, rules, forbidden);
        if (!secondList.length) return null;
        const second = pick(secondList);
        const result = first.tokens.slice();
        for (const pos of second.used) {
            result[pos] = second.tokens[pos];
        }
        return result;
    }

    _singleCorruptions(tokens, rules, forbidden = new Set()) {
        const results = [];

        for (let i = 0; i < tokens.length; i++) {
            if (forbidden.has(i)) continue;
            const targets = rules.trans && rules.trans[tokens[i]];
            if (!targets) continue;
            for (const target of targets) {
                if (target === ' ' || target === tokens[i]) continue;
                const next = tokens.slice();
                next[i] = target;
                results.push({ tokens: next, used: [i] });
            }
        }

        for (let i = 0; i < tokens.length; i++) {
            if (forbidden.has(i)) continue;
            const subs = rules.subs && rules.subs[tokens[i]];
            if (!subs) continue;
            for (const sub of subs) {
                if (sub === ' ' || sub === tokens[i]) continue;
                for (let j = 0; j < tokens.length; j++) {
                    if (j === i || forbidden.has(j)) continue;
                    const adds = rules.adds && rules.adds[tokens[j]];
                    if (!adds) continue;
                    for (const add of adds) {
                        if (add === ' ' || add === tokens[j]) continue;
                        const next = tokens.slice();
                        next[i] = sub;
                        next[j] = add;
                        results.push({ tokens: next, used: [i, j] });
                    }
                }
            }
        }

        return results;
    }
}
