const KEYWORDS = new Set(['while', 'for', 'in', 'range', 'if', 'elif', 'else', 'and', 'or', 'not', 'True', 'False', 'None', 'pass', 'def', 'return']);
const CALLS = new Set(['move', 'turn_left', 'turn_right', 'harvest', 'plant', 'till', 'water', 'fertilize', 'can_harvest', 'get_pos_x', 'get_pos_y', 'get_world_size', 'get_ground_type', 'get_entity_type', 'num_items', 'print']);
const CONSTANTS = new Set(['Entities', 'Grounds', 'Items', 'North', 'East', 'South', 'West']);
const COMPLETIONS = [
  ...KEYWORDS, ...CALLS, ...CONSTANTS,
  'sell', 'buy_seeds', 'get_money', 'get_biome',
  'Carrot', 'Wheat', 'Pumpkin', 'Tree', 'Potato', 'Tomato', 'Corn', 'Sunflower', 'Cabbage', 'Beet',
  'Grassland', 'Soil'
];

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function colorize(code) {
  const pattern = /#[^\n]*|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\b(?:while|for|in|range|if|elif|else|and|or|not|True|False|None|pass|def|return)\b|\b(?:move|turn_left|turn_right|harvest|plant|till|water|fertilize|can_harvest|get_pos_x|get_pos_y|get_world_size|get_ground_type|get_entity_type|num_items|print)\b|\b(?:Entities|Grounds|Items|North|East|South|West)\b|\b\d+(?:\.\d+)?\b/g;
  let output = '';
  let last = 0;
  let match;
  while ((match = pattern.exec(code))) {
    output += escapeHtml(code.slice(last, match.index));
    const token = match[0];
    let cls = 'token-constant';
    if (token.startsWith('#')) cls = 'token-comment';
    else if (token.startsWith("'") || token.startsWith('"')) cls = 'token-string';
    else if (/^\d/.test(token)) cls = 'token-number';
    else if (KEYWORDS.has(token)) cls = 'token-keyword';
    else if (CALLS.has(token)) cls = 'token-call';
    output += '<span class="' + cls + '">' + escapeHtml(token) + '</span>';
    last = pattern.lastIndex;
  }
  output += escapeHtml(code.slice(last));
  return output;
}

function isCodeContext(source) {
  let quote = '';
  let escaped = false;
  let comment = false;
  for (const char of source) {
    if (comment) {
      if (char === '\n') comment = false;
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '#') comment = true;
    else if (char === "'" || char === '"') quote = char;
  }
  return !quote && !comment;
}

export class CodeEditor {
  constructor(textarea, gutter, highlight, initialCode, options = {}) {
    this.textarea = textarea;
    this.gutter = gutter;
    this.highlight = highlight;
    this.suggestionPopup = options.suggestionPopup || null;
    this.diagnosticBar = options.diagnosticBar || null;
    this.validator = null;
    this.diagnostics = [];
    this.suggestions = [];
    this.activeSuggestion = 0;
    this.suggestionContext = null;
    this.textarea.value = initialCode;
    this.refresh();

    this.textarea.addEventListener('input', () => {
      this.activeSuggestion = 0;
      this.refresh();
      this.updateSuggestions();
    });
    this.textarea.addEventListener('scroll', () => {
      this.syncScroll();
      this.positionSuggestions();
    });
    this.textarea.addEventListener('keydown', event => this.handleKeydown(event));
    this.textarea.addEventListener('keyup', event => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) this.updateSuggestions();
    });
    this.textarea.addEventListener('click', () => this.updateSuggestions());
    this.textarea.addEventListener('focus', () => this.updateSuggestions());

    if (this.suggestionPopup) {
      this.suggestionPopup.addEventListener('mousedown', event => {
        if (event.target.closest('[data-completion]')) event.preventDefault();
      });
      this.suggestionPopup.addEventListener('click', event => {
        const option = event.target.closest('[data-completion]');
        if (option) this.acceptSuggestion(option.dataset.completion);
      });
    }
  }

  getValue() { return this.textarea.value; }

  setValue(value) {
    this.textarea.value = value;
    this.hideSuggestions();
    this.refresh();
  }

  setValidator(validator) {
    this.validator = typeof validator === 'function' ? validator : null;
    this.refresh();
  }

  validate() {
    if (!this.validator) {
      this.diagnostics = [];
      return;
    }
    try {
      const result = this.validator(this.textarea.value);
      this.diagnostics = Array.isArray(result) ? result : [];
    } catch (error) {
      this.diagnostics = [{ line: 1, message: error.message || String(error) }];
    }
  }

  refresh() {
    const value = this.textarea.value;
    this.validate();
    const byLine = new Map(this.diagnostics.map(item => [Number(item.line) || 1, item]));
    const lines = value.split('\n');

    this.gutter.innerHTML = lines.map((line, index) => {
      const diagnostic = byLine.get(index + 1);
      const title = diagnostic ? ' title="' + escapeHtml(diagnostic.message) + '"' : '';
      return '<span class="gutter-line' + (diagnostic ? ' has-error' : '') + '"' + title + '>' + (index + 1) + '</span>';
    }).join('');

    this.highlight.innerHTML = lines.map((line, index) => {
      const diagnostic = byLine.get(index + 1);
      const title = diagnostic ? ' title="' + escapeHtml(diagnostic.message) + '"' : '';
      return '<span class="code-line' + (diagnostic ? ' has-error' : '') + '"' + title + '>' + (colorize(line) || '&nbsp;') + '</span>';
    }).join('');

    if (this.diagnosticBar) {
      const first = this.diagnostics[0];
      this.diagnosticBar.hidden = !first;
      this.diagnosticBar.textContent = first
        ? 'LINE ' + first.line + ' · ' + first.message
        : '';
    }
    this.syncScroll();
  }

  syncScroll() {
    this.highlight.scrollTop = this.textarea.scrollTop;
    this.highlight.scrollLeft = this.textarea.scrollLeft;
    this.gutter.scrollTop = this.textarea.scrollTop;
  }

  insert(text) {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    this.textarea.setRangeText(text, start, end, 'end');
    this.textarea.focus();
    this.refresh();
    this.updateSuggestions();
  }

  getCompletionContext() {
    if (!this.suggestionPopup || this.textarea.selectionStart !== this.textarea.selectionEnd) return null;
    const cursor = this.textarea.selectionStart;
    const before = this.textarea.value.slice(0, cursor);
    if (!isCodeContext(before)) return null;
    const match = before.match(/[A-Za-z_]\w*$/);
    if (!match) return null;

    const prefix = match[0];
    const start = cursor - prefix.length;
    const names = [...COMPLETIONS];
    for (const found of this.textarea.value.matchAll(/^\s*def\s+([A-Za-z_]\w*)/gm)) names.push(found[1]);
    for (const found of this.textarea.value.matchAll(/^\s*([A-Za-z_]\w*)\s*(?:\+=|-=|\*=|\/=|=)/gm)) names.push(found[1]);

    const seen = new Set();
    const candidates = names.filter(name => {
      const normalized = name.toLowerCase();
      if (normalized === prefix.toLowerCase() || !normalized.startsWith(prefix.toLowerCase()) || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    }).slice(0, 8);

    return candidates.length ? { start, end: cursor, prefix, candidates } : null;
  }

  updateSuggestions() {
    if (!this.suggestionPopup) return;
    const context = this.getCompletionContext();
    if (!context) {
      this.hideSuggestions();
      return;
    }
    this.suggestionContext = context;
    this.suggestions = context.candidates;
    this.activeSuggestion = Math.min(this.activeSuggestion, this.suggestions.length - 1);
    this.suggestionPopup.innerHTML = this.suggestions.map((name, index) =>
      '<button type="button" role="option" aria-selected="' + (index === this.activeSuggestion) +
      '" class="autocomplete-option' + (index === this.activeSuggestion ? ' is-active' : '') +
      '" data-completion="' + escapeHtml(name) + '">' + escapeHtml(name) + '</button>'
    ).join('');
    this.suggestionPopup.hidden = false;
    this.textarea.setAttribute('aria-expanded', 'true');
    this.positionSuggestions();
  }

  positionSuggestions() {
    if (!this.suggestionPopup || this.suggestionPopup.hidden || !this.suggestionContext) return;
    const stack = this.textarea.parentElement;
    const style = window.getComputedStyle(this.textarea);
    const fontSize = parseFloat(style.fontSize) || 12;
    const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.72;
    const before = this.textarea.value.slice(0, this.suggestionContext.end);
    const line = before.split('\n').length - 1;
    const lineStart = before.lastIndexOf('\n') + 1;
    const column = before.length - lineStart;
    let left = (parseFloat(style.paddingLeft) || 16) + column * fontSize * 0.602 - this.textarea.scrollLeft;
    let top = (parseFloat(style.paddingTop) || 14) + (line + 1) * lineHeight - this.textarea.scrollTop;

    this.suggestionPopup.style.left = '0px';
    this.suggestionPopup.style.top = '0px';
    const width = this.suggestionPopup.offsetWidth;
    const height = this.suggestionPopup.offsetHeight;
    left = Math.max(8, Math.min(left, stack.clientWidth - width - 8));
    if (top + height > stack.clientHeight - 8) {
      top = Math.max(8, top - height - lineHeight);
    }
    this.suggestionPopup.style.left = left + 'px';
    this.suggestionPopup.style.top = top + 'px';
  }

  hideSuggestions() {
    if (this.suggestionPopup) {
      this.suggestionPopup.hidden = true;
      this.suggestionPopup.innerHTML = '';
      this.textarea.setAttribute('aria-expanded', 'false');
    }
    this.suggestions = [];
    this.suggestionContext = null;
    this.activeSuggestion = 0;
  }

  acceptSuggestion(value = this.suggestions[this.activeSuggestion]) {
    const context = this.suggestionContext;
    if (!context || !value) return false;
    this.textarea.setRangeText(value, context.start, context.end, 'end');
    this.textarea.focus();
    this.hideSuggestions();
    this.refresh();
    return true;
  }

  moveSuggestion(delta) {
    if (!this.suggestions.length) return;
    this.activeSuggestion = (this.activeSuggestion + delta + this.suggestions.length) % this.suggestions.length;
    this.suggestionPopup.querySelectorAll('[data-completion]').forEach((option, index) => {
      const active = index === this.activeSuggestion;
      option.classList.toggle('is-active', active);
      option.setAttribute('aria-selected', String(active));
    });
    const active = this.suggestionPopup.querySelector('[aria-selected="true"]');
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  handleKeydown(event) {
    const popupOpen = this.suggestionPopup && !this.suggestionPopup.hidden;
    if (popupOpen && event.key === 'ArrowDown') {
      event.preventDefault();
      this.moveSuggestion(1);
      return;
    }
    if (popupOpen && event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveSuggestion(-1);
      return;
    }
    if (popupOpen && event.key === 'Escape') {
      event.preventDefault();
      this.hideSuggestions();
      return;
    }
    if (popupOpen && !event.shiftKey && (event.key === 'Tab' || event.key === 'Enter')) {
      event.preventDefault();
      this.acceptSuggestion();
      return;
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      if (event.shiftKey) {
        const start = this.textarea.selectionStart;
        const lineStart = this.textarea.value.lastIndexOf('\n', start - 1) + 1;
        if (this.textarea.value.slice(lineStart, lineStart + 4) === '    ') {
          this.textarea.setRangeText('', lineStart, lineStart + 4, 'select');
        }
        this.hideSuggestions();
        this.refresh();
      } else {
        this.insert('    ');
      }
    } else if (event.key === 'Enter') {
      const start = this.textarea.selectionStart;
      const before = this.textarea.value.slice(0, start);
      const line = before.slice(before.lastIndexOf('\n') + 1);
      const indent = (line.match(/^\s*/) || [''])[0];
      const extra = line.trimEnd().endsWith(':') ? '    ' : '';
      event.preventDefault();
      this.insert('\n' + indent + extra);
    }
  }
}
