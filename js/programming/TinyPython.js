const COMMANDS = new Set([
  'move', 'turn_left', 'turn_right', 'till', 'plant', 'harvest',
  'water', 'fertilize', 'do_a_flip', 'clear', 'sell', 'buy_seeds'
]);

const BUILTINS = new Set([
  'get_pos_x', 'get_pos_y', 'get_world_size', 'get_ground_type',
  'get_entity_type', 'can_harvest', 'num_items', 'get_money', 'get_biome', 'min', 'max', 'abs', 'round', 'len'
]);

function tokenizeExpression(source) {
  const tokens = [];
  const pattern = /\s*(?:(\d+(?:\.\d+)?)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)|(==|!=|<=|>=|\*\*|\/\/|[()+\-*/%<>,]))/gy;
  let cursor = 0;
  while (cursor < source.length) {
    pattern.lastIndex = cursor;
    const match = pattern.exec(source);
    if (!match) {
      if (/^\s*$/.test(source.slice(cursor))) break;
      throw new Error('Unsupported expression near "' + source.slice(cursor, cursor + 14) + '".');
    }
    cursor = pattern.lastIndex;
    if (match[1]) tokens.push({ type: 'number', value: Number(match[1]) });
    else if (match[2]) {
      const raw = match[2];
      const body = raw.slice(1, -1).replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
      tokens.push({ type: 'string', value: body });
    } else if (match[3]) tokens.push({ type: 'name', value: match[3] });
    else if (match[4]) tokens.push({ type: 'op', value: match[4] });
  }
  return tokens;
}

const PRECEDENCE = { or: 1, and: 2, '==': 3, '!=': 3, '<': 3, '>': 3, '<=': 3, '>=': 3, '+': 4, '-': 4, '*': 5, '/': 5, '//': 5, '%': 5, '**': 6 };

class ExpressionParser {
  constructor(source) {
    this.tokens = tokenizeExpression(source);
    this.index = 0;
  }
  peek() { return this.tokens[this.index]; }
  take() { return this.tokens[this.index++]; }
  parse() {
    const node = this.expression(0);
    if (this.index < this.tokens.length) throw new Error('Unexpected token "' + this.peek().value + '".');
    return node;
  }
  expression(minimum) {
    let left = this.primary();
    while (this.peek()) {
      let op = this.peek().value;
      if (this.peek().type === 'name' && (op === 'and' || op === 'or')) {
        // word operators are tokenized as names
      } else if (this.peek().type !== 'op') break;
      const precedence = PRECEDENCE[op];
      if (precedence === undefined || precedence < minimum) break;
      this.take();
      const right = this.expression(precedence + (op === '**' ? 0 : 1));
      left = { type: 'binary', op, left, right };
    }
    return left;
  }
  primary() {
    const token = this.take();
    if (!token) throw new Error('Expected a value.');
    if (token.type === 'number' || token.type === 'string') return { type: 'literal', value: token.value };
    if (token.type === 'name') {
      if (token.value === 'not') return { type: 'unary', op: 'not', value: this.expression(7) };
      if (token.value === 'True') return { type: 'literal', value: true };
      if (token.value === 'False') return { type: 'literal', value: false };
      if (token.value === 'None') return { type: 'literal', value: null };
      if (this.peek() && this.peek().value === '(') {
        this.take();
        const args = [];
        while (this.peek() && this.peek().value !== ')') {
          args.push(this.expression(0));
          if (this.peek() && this.peek().value === ',') this.take();
          else break;
        }
        if (!this.peek() || this.take().value !== ')') throw new Error('Missing closing parenthesis.');
        return { type: 'call', name: token.value, args };
      }
      return { type: 'name', name: token.value };
    }
    if (token.type === 'op' && (token.value === '-' || token.value === '+')) {
      return { type: 'unary', op: token.value, value: this.expression(7) };
    }
    if (token.type === 'op' && token.value === '(') {
      const node = this.expression(0);
      if (!this.peek() || this.take().value !== ')') throw new Error('Missing closing parenthesis.');
      return node;
    }
    throw new Error('Unexpected token "' + token.value + '".');
  }
}

function parseExpression(source) {
  return new ExpressionParser(source).parse();
}

class ProgramParser {
  constructor(source) {
    this.lines = source.split(/\r?\n/).map((raw, index) => {
      const expanded = raw.replace(/\t/g, '    ');
      const trimmed = expanded.trim();
      return { raw: expanded, text: trimmed, indent: expanded.length - expanded.trimStart().length, line: index + 1 };
    }).filter(row => row.text && !row.text.startsWith('#'));
    this.index = 0;
    this.functionNames = new Set(this.lines.map(row => row.text.match(/^def\s+([A-Za-z_]\w*)\s*\(/)).filter(Boolean).map(match => match[1]));
  }

  current() { return this.lines[this.index]; }

  parse() {
    try {
      const body = this.block(-1);
      if (this.index < this.lines.length) {
        const line = this.current();
        throw new Error('Unexpected indentation at line ' + line.line + '.');
      }
      return body;
    } catch (error) {
      if (!/\\bline\\s+\\d+\\b/i.test(error.message)) {
        const row = this.lines[Math.max(0, Math.min(this.index - 1, this.lines.length - 1))] || this.current();
        if (row) error.message += ' at line ' + row.line + '.';
      }
      throw error;
    }
  }

  block(parentIndent) {
    const nodes = [];
    while (this.index < this.lines.length) {
      const row = this.current();
      if (row.indent <= parentIndent) break;
      const expectedIndent = parentIndent === -1 ? 0 : parentIndent + 4;
      if (row.indent !== expectedIndent) throw new Error('Unexpected indentation at line ' + row.line + '.');
      nodes.push(this.statement(row));
    }
    return nodes;
  }

  consumeBody(indent) {
    const body = this.block(indent);
    if (body.length === 0) {
      const header = this.lines[this.index - 1];
      throw new Error('Expected an indented block at line ' + (header ? header.line : 1) + '.');
    }
    return body;
  }

  statement(row) {
    const text = row.text;
    const indent = row.indent;
    this.index += 1;

    let match = text.match(/^def\s+([A-Za-z_]\w*)\s*\((.*?)\):$/);
    if (match) {
      if (indent !== 0) throw new Error('Define functions at the top level (line ' + row.line + ').');
      const name = match[1];
      if (COMMANDS.has(name) || BUILTINS.has(name) || name === 'print') throw new Error('Function name "' + name + '" is reserved (line ' + row.line + ').');
      const params = match[2].trim() ? match[2].split(',').map(value => value.trim()) : [];
      if (params.some(value => !/^[A-Za-z_]\w*$/.test(value)) || new Set(params).size !== params.length) throw new Error('Invalid function parameters at line ' + row.line + '.');
      return { type: 'function', name, params, body: this.consumeBody(indent), line: row.line };
    }
    if (text === 'return') return { type: 'return', line: row.line };

    match = text.match(/^if\s+(.+):$/);
    if (match) {
      const branches = [{ condition: parseExpression(match[1]), body: this.consumeBody(indent) }];
      let otherwise = [];
      while (this.current() && this.current().indent === indent) {
        const next = this.current();
        const elif = next.text.match(/^elif\s+(.+):$/);
        if (elif) {
          this.index += 1;
          branches.push({ condition: parseExpression(elif[1]), body: this.consumeBody(indent) });
        } else if (next.text === 'else:') {
          this.index += 1;
          otherwise = this.consumeBody(indent);
          break;
        } else break;
      }
      return { type: 'if', branches, otherwise, line: row.line };
    }

    match = text.match(/^while\s+(.+):$/);
    if (match) return { type: 'while', condition: parseExpression(match[1]), body: this.consumeBody(indent), line: row.line };

    match = text.match(/^for\s+([A-Za-z_]\w*)\s+in\s+range\((.+)\):$/);
    if (match) {
      const parts = match[2].split(',').map(part => part.trim());
      if (parts.length > 3 || parts.some(part => !part)) throw new Error('range() supports one to three arguments at line ' + row.line + '.');
      return { type: 'for', variable: match[1], range: parts.map(parseExpression), body: this.consumeBody(indent), line: row.line };
    }

    if (/^(def|class|try|with|import|from)\b/.test(text)) {
      throw new Error('This language feature is not unlocked yet (line ' + row.line + ').');
    }

    if (text === 'pass') return { type: 'pass', line: row.line };

    match = text.match(/^([A-Za-z_]\w*)\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/);
    if (match) return { type: 'assign', variable: match[1], operator: match[2], value: parseExpression(match[3]), line: row.line };

    const call = parseExpression(text);
    if (call.type !== 'call') throw new Error('Expected a command at line ' + row.line + '.');
    if (!COMMANDS.has(call.name) && call.name !== 'print' && !this.functionNames.has(call.name)) {
      throw new Error('Unknown command "' + call.name + '" at line ' + row.line + '.');
    }
    return { type: 'call', name: call.name, args: call.args, line: row.line };
  }
}

function truthy(value) {
  return Boolean(value);
}

function evaluate(node, env, simulation) {
  if (node.type === 'literal') return node.value;
  if (node.type === 'name') {
    if (Object.prototype.hasOwnProperty.call(env, node.name)) return env[node.name];
    if (/^(North|East|South|West)$/.test(node.name)) return node.name;
    if (/^(Entities|Grounds|Items|Directions)\./.test(node.name)) return node.name;
    throw new Error('Name "' + node.name + '" is not defined.');
  }
  if (node.type === 'unary') {
    const value = evaluate(node.value, env, simulation);
    if (node.op === 'not') return !truthy(value);
    if (node.op === '-') return -Number(value);
    return Number(value);
  }
  if (node.type === 'binary') {
    if (node.op === 'and') {
      const left = evaluate(node.left, env, simulation);
      return truthy(left) ? evaluate(node.right, env, simulation) : left;
    }
    if (node.op === 'or') {
      const left = evaluate(node.left, env, simulation);
      return truthy(left) ? left : evaluate(node.right, env, simulation);
    }
    const a = evaluate(node.left, env, simulation);
    const b = evaluate(node.right, env, simulation);
    switch (node.op) {
      case '+': return typeof a === 'string' || typeof b === 'string' ? String(a) + String(b) : Number(a) + Number(b);
      case '-': return Number(a) - Number(b);
      case '*': return Number(a) * Number(b);
      case '/': return Number(a) / Number(b);
      case '//': return Math.floor(Number(a) / Number(b));
      case '%': return Number(a) % Number(b);
      case '**': return Number(a) ** Number(b);
      case '==': return a === b;
      case '!=': return a !== b;
      case '<': return a < b;
      case '>': return a > b;
      case '<=': return a <= b;
      case '>=': return a >= b;
      default: throw new Error('Unsupported operator ' + node.op + '.');
    }
  }
  if (node.type === 'call') {
    const args = node.args.map(arg => evaluate(arg, env, simulation));
    switch (node.name) {
      case 'get_pos_x': return simulation.robot.x;
      case 'get_pos_y': return simulation.robot.y;
      case 'get_world_size': return simulation.getWorldSize();
      case 'get_ground_type': return simulation.getGroundType();
      case 'get_entity_type': return simulation.getEntityType();
      case 'can_harvest': return simulation.canHarvest();
      case 'num_items': return simulation.numItems(args[0]);
      case 'get_money': return simulation.getMoney();
      case 'get_biome': return simulation.biome;
      case 'min': return Math.min(...args.map(Number));
      case 'max': return Math.max(...args.map(Number));
      case 'abs': return Math.abs(Number(args[0]));
      case 'round': return Math.round(Number(args[0]));
      case 'len':
        if (typeof args[0] !== 'string') throw new Error('len() currently supports text values.');
        return args[0].length;
      default: throw new Error('Function "' + node.name + '" is not available.');
    }
  }
  return null;
}

export class TinyPythonEngine {
  constructor(simulation) {
    this.simulation = simulation;
    this.maxSteps = 100000;
  }

  compile(source) {
    return new ProgramParser(source).parse();
  }

  diagnose(source) {
    try {
      this.compile(source);
      return [];
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      const match = message.match(/\\bline\\s+(\\d+)\\b/i);
      return [{ line: match ? Number(match[1]) : 1, message }];
    }
  }

  *run(source) {
    const program = this.compile(source);
    const functions = Object.create(null);
    for (const node of program) if (node.type === 'function') functions[node.name] = node;
    const env = Object.create(null);
    env.__functions = functions;
    const budget = { steps: 0, functionDepth: 0 };
    yield* this.executeBlock(program, env, budget);
  }

  *executeBlock(nodes, env, budget) {
    for (const node of nodes) {
      budget.steps += 1;
      if (budget.steps > this.maxSteps) throw new Error('Program stopped: instruction limit reached.');
      if (node.type === 'pass' || node.type === 'function') continue;
      if (node.type === 'return') return true;

      if (node.type === 'assign') {
        const value = evaluate(node.value, env, this.simulation);
        if (node.operator === '=') env[node.variable] = value;
        else {
          const old = Number(env[node.variable] || 0);
          const val = Number(value);
          if (node.operator === '+=') env[node.variable] = old + val;
          if (node.operator === '-=') env[node.variable] = old - val;
          if (node.operator === '*=') env[node.variable] = old * val;
          if (node.operator === '/=') env[node.variable] = old / val;
        }
        continue;
      }

      if (node.type === 'call') {
        const args = node.args.map(arg => evaluate(arg, env, this.simulation));
        if (node.name === 'print') {
          yield { type: 'log', line: node.line, message: args.map(String).join(' ') };
        } else if (COMMANDS.has(node.name)) {
          yield { type: 'command', line: node.line, name: node.name, args };
        } else {
          const fn = env.__functions[node.name];
          if (!fn) throw new Error('Function "' + node.name + '" is not defined.');
          if (args.length !== fn.params.length) throw new Error(node.name + '() expects ' + fn.params.length + ' argument(s), got ' + args.length + '.');
          if (budget.functionDepth >= 32) throw new Error('Function call depth limit reached.');
          const local = Object.create(env);
          fn.params.forEach((name, index) => { local[name] = args[index]; });
          budget.functionDepth += 1;
          try { yield* this.executeBlock(fn.body, local, budget); }
          finally { budget.functionDepth -= 1; }
        }
        continue;
      }

      if (node.type === 'if') {
        let executed = false;
        for (const branch of node.branches) {
          if (truthy(evaluate(branch.condition, env, this.simulation))) {
            const returned = yield* this.executeBlock(branch.body, env, budget);
            if (returned) return true;
            executed = true;
            break;
          }
        }
        if (!executed && node.otherwise.length) {
          const returned = yield* this.executeBlock(node.otherwise, env, budget);
          if (returned) return true;
        }
        continue;
      }

      if (node.type === 'while') {
        let loops = 0;
        while (truthy(evaluate(node.condition, env, this.simulation))) {
          loops += 1;
          budget.steps += 1;
          if (budget.steps > this.maxSteps || loops > this.maxSteps) throw new Error('Program stopped: while loop limit reached.');
          const returned = yield* this.executeBlock(node.body, env, budget);
          if (returned) return true;
        }
        continue;
      }

      if (node.type === 'for') {
        const values = node.range.map(item => Number(evaluate(item, env, this.simulation)));
        const start = values.length === 1 ? 0 : values[0];
        const end = values.length === 1 ? values[0] : values[1];
        const step = values.length === 3 ? values[2] : (start <= end ? 1 : -1);
        if (!Number.isFinite(step) || step === 0) throw new Error('range() step must be a non-zero number.');
        let loops = 0;
        for (let value = start; step > 0 ? value < end : value > end; value += step) {
          loops += 1;
          budget.steps += 1;
          if (budget.steps > this.maxSteps || loops > this.maxSteps) throw new Error('Program stopped: range loop limit reached.');
          env[node.variable] = value;
          const returned = yield* this.executeBlock(node.body, env, budget);
          if (returned) return true;
        }
      }
    }
  }
}
