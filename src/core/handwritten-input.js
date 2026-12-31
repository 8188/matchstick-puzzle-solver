import { tokenizeEquation } from './tokenizer.js';

const HANDWRITTEN_DIGIT_MAP = {
    '0': '(0)H',
    '1': '(1)H',
    '4': '(4)H',
    '6': '(6)H',
    '7': '(7)H',
    '9': '(9)H',
};

const HANDWRITTEN_TOKEN_TO_PLAIN = {
    '(0)H': '0',
    '(1)H': '1',
    '(4)H': '4',
    '(6)H': '6',
    '(7)H': '7',
    '(9)H': '9',
};

export function humanizeHandwrittenEquation(equation) {
    return tokenizeEquation(String(equation || ''))
        .map(token => HANDWRITTEN_TOKEN_TO_PLAIN[token] || token)
        .join('');
}

export function normalizeHandwrittenInput(input) {
    const raw = String(input || '')
        .trim()
        .replace(/h/g, 'H')
        .replace(/[x×]/g, '*');
    let out = '';
    let i = 0;

    while (i < raw.length) {
        if (raw.startsWith('(11)H', i)) {
            out += '(11)H';
            i += 5;
            continue;
        }

        if (raw[i] === '(' && i + 3 < raw.length && raw[i + 2] === ')' && raw[i + 3] === 'H') {
            out += raw.slice(i, i + 4);
            i += 4;
            continue;
        }

        const ch = raw[i];
        out += HANDWRITTEN_DIGIT_MAP[ch] || ch;
        i += 1;
    }

    return out;
}

export function normalizeInputForMode(input, mode) {
    const raw = String(input || '').trim();
    if (mode === 'handwritten') return normalizeHandwrittenInput(raw);
    return raw.replace(/[x×]/g, '*');
}
