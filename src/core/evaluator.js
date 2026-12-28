/**
 * 等式验证器
 * 负责验证等式是否成立
 */

import { tokenizeEquation } from './tokenizer.js';

/**
 * 安全计算四则运算表达式（支持一元正负号、括号），不依赖 eval
 * @param {string} s
 * @returns {number}
 */
function evaluateArithmetic(s) {
    let i = 0;
    const parseFactor = () => {
        const ch = s[i];
        if (ch === '+') { i++; return parseFactor(); }
        if (ch === '-') { i++; return -parseFactor(); }
        if (ch === '(') {
            i++;
            const v = parseExpr();
            if (s[i] !== ')') throw new Error('bad');
            i++;
            return v;
        }
        const start = i;
        while (i < s.length && s[i] >= '0' && s[i] <= '9') i++;
        if (i === start) throw new Error('bad');
        return Number(s.slice(start, i));
    };
    const parseTerm = () => {
        let v = parseFactor();
        while (s[i] === '*' || s[i] === '/') {
            const op = s[i++];
            const r = parseFactor();
            v = op === '*' ? v * r : v / r;
        }
        return v;
    };
    const parseExpr = () => {
        let v = parseTerm();
        while (s[i] === '+' || s[i] === '-') {
            const op = s[i++];
            const r = parseTerm();
            v = op === '+' ? v + r : v - r;
        }
        return v;
    };
    const value = parseExpr();
    if (i !== s.length) throw new Error('bad');
    return value;
}

export class Evaluator {
    /**
     * 规范化输入，返回token数组
     * @param {string|Array<string>} input
     * @returns {Array<string>}
     */
    static normalizeTokens(input) {
        if (Array.isArray(input)) {
            const hasRawHandwritten = input.some(t => t === '(' || t === ')' || t === 'H');
            if (hasRawHandwritten) {
                return tokenizeEquation(input.join(''));
            }
            return input;
        }
        return tokenizeEquation(input);
    }

    /**
     * 将token数组转换为可计算的表达式字符串
     * @param {Array<string>} tokens
     * @returns {string}
     */
    static tokensToExpression(tokens) {
        let expr = '';
        for (let i = 0; i < tokens.length; i++) {
            const char = tokens[i];
            if (char === ' ') continue;
            if (char.length > 1 && char.startsWith('(') && char.endsWith(')H')) {
                const match = char.match(/\((\d+)\)H/);
                expr += match ? match[1] : char;
            } else if (char === 'x' || char === '×') {
                expr += '*';
            } else if (char === '÷') {
                expr += '/';
            } else {
                expr += char;
            }
        }
        return expr.replace('=', '==');
    }
    /**
     * 计算并验证等式是否成立
     * @param {Array<string>} arr - 字符数组
     * @returns {boolean}
     */
    static evaluate(arr) {
        const tokens = Evaluator.normalizeTokens(arr);
        if (tokens.indexOf('=') <= -1) return false;

        try {
            const expr = Evaluator.tokensToExpression(tokens);

            // 检查是否有前导0（如09, 08等，但允许单独的0）
            // 匹配：非数字或开头 + 0 + 数字
            if (/(^|[^\d])0\d/.test(expr.replace('==', '='))) {
                return false;
            }

            // 检查无效的连续运算符
            // 允许=+和=-（用于等号后的正数/负数）
            // 允许表达式开头的+和-（如+2+3=5或-1+1=0）
            const normalized = expr.replace('==', '=');

            // 不允许连续的正负号（如 ++5、=--1）
            if (/[+\-]{2,}/.test(normalized)) {
                return false;
            }

            // 临时移除有效的=+和=-模式，以及开头的+/-
            const withoutValidPatterns = normalized
                .replace(/^[+\-]/, 'N')  // 移除开头的+/-
                .replace(/=[+\-]/g, '=N');  // 移除=+和=-
            
            // 现在检查是否有任何连续运算符
            if (/[+\-*/=][+\-*/=]/.test(withoutValidPatterns)) {
                return false;
            }

            // 计算并验证
            const eqIndex = normalized.indexOf('=');
            const left = normalized.slice(0, eqIndex);
            const right = normalized.slice(eqIndex + 1);
            if (!left || !right) return false;

            const leftVal = evaluateArithmetic(left);
            const rightVal = evaluateArithmetic(right);
            return Math.abs(leftVal - rightVal) < 0.0001;
        } catch (x) {
            return false;
        }
    }

    /**
     * 检查表达式是否合法（不一定成立）
     * @param {Array<string>} arr - 字符数组
     * @returns {boolean}
     */
    static isValidExpression(arr) {
        const tokens = Evaluator.normalizeTokens(arr);
        const expr = Evaluator.tokensToExpression(tokens).replace('==', '=');

        // 必须包含等号
        if (!expr.includes('=')) return false;

        // 不能有连续的运算符
        if (/[+\-*/]{2,}/.test(expr)) return false;

        return true;
    }
}
