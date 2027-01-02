const KEY_DEFS = [
    { key: '7', label: '7' },
    { key: '8', label: '8' },
    { key: '9', label: '9' },
    { key: '/', label: '÷', modifier: 'op' },
    { key: '4', label: '4' },
    { key: '5', label: '5' },
    { key: '6', label: '6' },
    { key: '*', label: '×', modifier: 'op' },
    { key: '1', label: '1' },
    { key: '2', label: '2' },
    { key: '3', label: '3' },
    { key: '-', label: '−', modifier: 'op' },
    { action: 'backspace', label: '⌫', modifier: 'action' },
    { key: '0', label: '0' },
    { key: '+', label: '+', modifier: 'op' },
    { key: '=', label: '=', modifier: 'equals' },
];

const ALLOWED_KEYS = /^[0-9+\-*/=]$/;

export class CustomKeypad {
    constructor({
        input,
        variant = 'solver',
        maxLength = 24,
        labels = {},
        onOpenChange = null,
        adjustScroll = false,
        keepOpenSelector = null,
    }) {
        this.input = input;
        this.variant = variant;
        this.maxLength = maxLength;
        this.labels = {
            title: '',
            clear: '',
            backspace: '',
            ...labels,
        };
        this.onOpenChange = onOpenChange;
        this.adjustScroll = adjustScroll;
        this.keepOpenSelector = keepOpenSelector;
        this.isOpen = false;
        this._touchMode = false;
        this._modeApplied = false;
        this._build();
        this._bind();
        this._syncMode();
    }

    _build() {
        const root = document.createElement('div');
        root.className = 'custom-keypad';
        root.setAttribute('data-variant', this.variant);
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'false');
        this.root = root;

        const bar = document.createElement('div');
        bar.className = 'keypad-bar';

        const title = document.createElement('span');
        title.className = 'keypad-title';
        title.textContent = this.labels.title;
        this._titleEl = title;

        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'keypad-chip keypad-clear';
        clearBtn.setAttribute('data-action', 'clear');
        clearBtn.textContent = this.labels.clear;
        this._clearBtn = clearBtn;

        bar.appendChild(title);
        bar.appendChild(clearBtn);

        const grid = document.createElement('div');
        grid.className = 'keypad-grid';
        this._keyButtons = [];

        KEY_DEFS.forEach((def) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'keypad-key';
            if (def.modifier) btn.className += ` keypad-key--${def.modifier}`;
            if (def.key) btn.setAttribute('data-key', def.key);
            if (def.action) btn.setAttribute('data-action', def.action);
            btn.textContent = def.label;
            if (def.action === 'backspace') {
                btn.setAttribute('aria-label', this.labels.backspace);
                this._backspaceBtn = btn;
            }
            if (def.key === '=') this._equalsBtn = btn;
            grid.appendChild(btn);
            this._keyButtons.push(btn);
        });

        root.appendChild(bar);
        root.appendChild(grid);
        document.body.appendChild(root);
        this._refresh();
    }

    _bind() {
        this.input.addEventListener('focus', () => {
            if (this._touchMode) this.open();
        });
        this.input.addEventListener('click', () => {
            if (this._touchMode) this.open();
        });
        this.input.addEventListener('input', () => this._refresh());

        this.root.addEventListener('click', (event) => {
            if (!this._touchMode) return;
            const target = event.target && event.target.closest
                ? event.target.closest('button[data-key], button[data-action]')
                : null;
            if (!target || target.disabled) return;
            if (target.dataset.key) {
                this._pressKey(target.dataset.key);
            } else if (target.dataset.action) {
                this._pressKey(target.dataset.action);
            }
        });

        this._onDocumentPointer = (event) => {
            if (!this.isOpen) return;
            if (this.root.contains(event.target) || event.target === this.input) return;
            if (this._isKeepOpenTarget(event.target)) return;
            this.close();
        };
        document.addEventListener('pointerdown', this._onDocumentPointer, true);
        document.addEventListener('touchstart', this._onDocumentPointer, { passive: true, capture: true });
        document.addEventListener('mousedown', this._onDocumentPointer, true);

        this._onResize = () => {
            this._syncMode();
            if (this.isOpen) {
                this._updateHeightVar();
                if (this.adjustScroll) this._ensureVisible();
            }
        };
        window.addEventListener('resize', this._onResize);
    }

    _isKeepOpenTarget(target) {
        if (!this.keepOpenSelector || !target || !target.closest) return false;
        return !!target.closest(this.keepOpenSelector);
    }

    _detectTouchMode() {
        const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
        return !!coarse || window.innerWidth <= 860;
    }

    _syncMode() {
        const next = this._detectTouchMode();
        if (this._modeApplied && next === this._touchMode) return;
        this._touchMode = next;
        this._modeApplied = true;
        if (next) {
            this.input.setAttribute('readonly', 'readonly');
            this.input.setAttribute('inputmode', 'none');
        } else {
            this.input.removeAttribute('readonly');
            this.input.removeAttribute('inputmode');
            if (this.isOpen) this.close();
        }
    }

    isTouchMode() {
        return this._touchMode;
    }

    getHeight() {
        return this.root ? this.root.offsetHeight : 0;
    }

    setLabels({ title, clear, backspace } = {}) {
        if (typeof title === 'string') {
            this.labels.title = title;
            this._titleEl.textContent = title;
            this.root.setAttribute('aria-label', title);
        }
        if (typeof clear === 'string') {
            this.labels.clear = clear;
            this._clearBtn.textContent = clear;
        }
        if (typeof backspace === 'string') {
            this.labels.backspace = backspace;
            if (this._backspaceBtn) this._backspaceBtn.setAttribute('aria-label', backspace);
        }
    }

    open() {
        if (!this._touchMode || this.isOpen) return;
        this.isOpen = true;
        this.root.classList.add('is-open');
        document.body.classList.add('custom-keypad-open');
        this._updateHeightVar();
        if (this.adjustScroll) this._ensureVisible();
        this._refresh();
        if (typeof this.onOpenChange === 'function') this.onOpenChange(true);
    }

    close() {
        if (!this.isOpen) return;
        this.isOpen = false;
        this.root.classList.remove('is-open');
        document.body.classList.remove('custom-keypad-open');
        if (typeof this.onOpenChange === 'function') this.onOpenChange(false);
    }

    _updateHeightVar() {
        const height = this.getHeight();
        if (height > 0) {
            document.documentElement.style.setProperty('--custom-keypad-height', `${Math.round(height)}px`);
        }
    }

    _ensureVisible() {
        const rect = this.input.getBoundingClientRect();
        const height = this.getHeight();
        const availableBottom = (window.innerHeight || 0) - height;
        if (rect.bottom > availableBottom - 16) {
            window.scrollBy(0, rect.bottom - availableBottom + 16);
        } else if (rect.top < 12) {
            window.scrollBy(0, rect.top - 12);
        }
    }

    _pressKey(key) {
        if (!this._touchMode) return;
        const value = this.input.value || '';
        let next = value;

        if (key === 'clear') {
            next = '';
        } else if (key === 'backspace') {
            next = value.slice(0, -1);
        } else if (key === '=') {
            if (value.indexOf('=') !== -1 || value.length >= this.maxLength) return;
            next = value + '=';
        } else if (ALLOWED_KEYS.test(key)) {
            if (value.length >= this.maxLength) return;
            next = value + key;
        } else {
            return;
        }

        this.input.value = next;
        try {
            this.input.dispatchEvent(new Event('input', { bubbles: true }));
        } catch (e) { /* ignore */ }
        this._refresh();
    }

    _refresh() {
        const value = (this.input && this.input.value) || '';
        if (this._clearBtn) this._clearBtn.disabled = value.length === 0;
        if (this._backspaceBtn) this._backspaceBtn.disabled = value.length === 0;
        if (this._equalsBtn) this._equalsBtn.disabled = value.indexOf('=') !== -1;
    }
}

export function attachCustomKeypad(options) {
    if (!options || !options.input) return null;
    return new CustomKeypad(options);
}
