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
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
  return output + (code.endsWith('\n') ? ' ' : '\n');
}

export class CodeEditor {
  constructor(textarea, gutter, highlight, initialCode) {
    this.textarea = textarea;
    this.gutter = gutter;
    this.highlight = highlight;
    this.textarea.value = initialCode;
    this.refresh();
    this.textarea.addEventListener('input', () => { this.tabMatch = ''; this.tabIndex = 0; this.refresh(); });
    this.textarea.addEventListener('scroll', () => this.syncScroll());
    this.textarea.addEventListener('keydown', event => this.handleKeydown(event));
  }

  getValue() { return this.textarea.value; }
  setValue(value) { this.textarea.value = value; this.refresh(); }

  refresh() {
    const value = this.textarea.value;
    const count = Math.max(1, value.split('\n').length);
    this.gutter.textContent = Array.from({ length: count }, (_, i) => String(i + 1)).join('\n');
    this.highlight.innerHTML = colorize(value);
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
    const value = this.textarea.value;
    this.textarea.value = value.slice(0, start) + text + value.slice(end);
    this.textarea.focus();
    this.textarea.selectionStart = this.textarea.selectionEnd = start + text.length;
    this.refresh();
  }

  handleKeydown(event) {
    if (event.key === 'Tab') {
      event.preventDefault();
      if (event.shiftKey) {
        const start = this.textarea.selectionStart;
        const lineStart = this.textarea.value.lastIndexOf('\n', start - 1) + 1;
        if (this.textarea.value.slice(lineStart, lineStart + 4) === '    ') {
          this.textarea.setRangeText('', lineStart, lineStart + 4, 'select');
        }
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
