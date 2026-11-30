// A restricted game-language interpreter. User source is parsed; it is never evaluated as JavaScript.
export class ProgramError extends Error {
  constructor(message, line = 1) { super(message); this.name = 'ProgramError'; this.line = line; }
}
const clean = source => source.replace(/#.*$/,'').replace(/\/\/.*$/,'').trim();

function parseBlock(lines, start, indent = 0) {
  const nodes = [];
  let i = start;
  while (i < lines.length) {
    const raw = lines[i], statement = clean(raw);
    const depth = raw.match(/^\s*/)[0].replace(/\t/g,'    ').length / 4;
    if (!statement) { i++; continue; }
    if (depth < indent) break;
    if (depth > indent) throw new ProgramError('Неожиданный отступ', i + 1);
    let match = statement.match(/^repeat\s+(\d+)\s*:\s*$/);
    if (match) {
      const body = parseBlock(lines, i + 1, indent + 1);
      nodes.push({type:'repeat', count:Number(match[1]), body:body.nodes, line:i+1});
      i = body.next; continue;
    }
    match = statement.match(/^if\s+(.+)\s*:\s*$/);
    if (match) {
      const body = parseBlock(lines, i + 1, indent + 1);
      const node = {type:'if', condition:match[1], body:body.nodes, elseBody:null, line:i+1};
      i = body.next;
      if (i < lines.length && clean(lines[i]) === 'else:') {
        const elseDepth = lines[i].match(/^\s*/)[0].replace(/\t/g,'    ').length / 4;
        if (elseDepth !== indent) throw new ProgramError('Неверный отступ у else', i+1);
        const otherwise = parseBlock(lines, i + 1, indent + 1);
        node.elseBody = otherwise.nodes;
        i = otherwise.next;
      }
      nodes.push(node); continue;
    }
    if (statement === 'else:') throw new ProgramError('else должен следовать за if', i + 1);
    if (/^(while|for|def)\b/.test(statement))
      throw new ProgramError('Конструкция пока не поддерживается: ' + statement.split(/\s/)[0], i + 1);
    nodes.push({type:'command', code:statement, line:i+1});
    i++;
  }
  return {nodes, next:i};
}
export function parseProgram(source) {
  const lines = String(source).split(/\r?\n/), parsed = parseBlock(lines,0);
  if (parsed.next < lines.length && clean(lines[parsed.next]))
    throw new ProgramError('Неверный уровень отступа', parsed.next + 1);
  return parsed.nodes;
}
const compare = (a,op,b) => op==='>'?a>b:op==='<'?a<b:op==='>='?a>=b:op==='<='?a<=b:a===b;

function evaluateCondition(expression, api, variables, line) {
  const expr = expression.trim();
  const parts = expr.split(/\s+(and|or)\s+/);
  if (parts.length > 1) {
    let value = evaluateCondition(parts[0],api,variables,line);
    for (let i=1;i<parts.length;i+=2) {
      const rhs = evaluateCondition(parts[i+1],api,variables,line);
      value = parts[i] === 'and' ? value && rhs : value || rhs;
    }
    return value;
  }
  if (expr.startsWith('not ')) return !evaluateCondition(expr.slice(4),api,variables,line);
  if (expr === 'True' || expr === 'true') return true;
  if (expr === 'False' || expr === 'false') return false;
  const call = expr.match(/^(can_harvest|get_pos_x|get_pos_y|get_energy|get_water)\(\)$/);
  const numberCompare = expr.match(/^(get_pos_x|get_pos_y|get_energy|get_water)\(\)\s*(>=|<=|==|!=|>|<)\s*(-?\d+(?:\.\d+)?)$/);
  const varCompare = expr.match(/^([A-Za-z_]\w*)\s*(>=|<=|==|!=|>|<)\s*(-?\d+(?:\.\d+)?)$/);
  if (call) {
    const methods = {can_harvest:api.canHarvest,get_pos_x:api.getX,get_pos_y:api.getY,get_energy:api.getEnergy,get_water:api.getWater};
    return Boolean(methods[call[1]]());
  }
  if (numberCompare) {
    const methods = {get_pos_x:api.getX,get_pos_y:api.getY,get_energy:api.getEnergy,get_water:api.getWater};
    return compareWith(methods[numberCompare[1]](),numberCompare[2],Number(numberCompare[3]));
  }
  if (varCompare && Object.hasOwn(variables,varCompare[1]))
    return compareWith(variables[varCompare[1]],varCompare[2],Number(varCompare[3]));
  throw new ProgramError('Неизвестное условие: ' + expr,line);
}
function compareWith(a,op,b) {
  if(op==='!=') return a!==b;
  return compare(a,op,b);
}
function parseValue(value,api,variables,line) {
  const v=value.trim();
  if (/^-?\d+(?:\.\d+)?$/.test(v)) return Number(v);
  if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) return v.slice(1,-1);
  if (Object.hasOwn(variables,v)) return variables[v];
  const getter=v.match(/^(get_pos_x|get_pos_y|get_energy|get_water)\(\)$/);
  if(getter) return ({get_pos_x:api.getX,get_pos_y:api.getY,get_energy:api.getEnergy,get_water:api.getWater})[getter[1]]();
  throw new ProgramError('Неизвестное значение: '+v,line);
}
function executeCommand(code,api,variables,line) {
  const assignment=code.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
  if(assignment){variables[assignment[1]]=parseValue(assignment[2],api,variables,line);return;}
  const call=code.match(/^([a-z_]+)\((.*)\)$/);
  if(!call) throw new ProgramError('Неизвестная инструкция: '+code,line);
  const name=call[1],raw=call[2].trim();
  const arg=raw.replace(/^['"]|['"]$/g,'');
  const methods={move:()=>api.move(),turn_left:()=>api.turnLeft(),turn_right:()=>api.turnRight(),harvest:()=>api.harvest(),water:()=>api.water(),fertilize:()=>api.fertilize(),wait:()=>api.wait(),can_harvest:()=>api.canHarvest(),get_pos_x:()=>api.getX(),get_pos_y:()=>api.getY(),get_energy:()=>api.getEnergy(),get_water:()=>api.getWater(),print:()=>api.print(parseValue(raw,api,variables,line))};
  if(name==='plant'){if(!raw)throw new ProgramError('plant ожидает тип культуры',line);return api.plant(arg);}
  if(!Object.hasOwn(methods,name))throw new ProgramError('Неизвестная команда: '+name,line);
  if(raw && !['can_harvest','get_pos_x','get_pos_y','get_energy','get_water','print'].includes(name))
    throw new ProgramError(name+' не принимает аргументы',line);
  return methods[name]();
}
export async function runProgram(source,api,{signal,maxInstructions=5000,delay=0,onStep=()=>{}}={}) {
  const ast=parseProgram(source), variables={}; let steps=0;
  const tick=async node=>{
    if(signal?.aborted) throw new ProgramError('Выполнение остановлено',node.line);
    if(++steps>maxInstructions) throw new ProgramError('Лимит инструкций превышен',node.line);
    onStep(node.line,steps); api.setLine?.(node.line);
    if(delay) await new Promise(resolve=>setTimeout(resolve,delay));
    if(signal?.aborted) throw new ProgramError('Выполнение остановлено',node.line);
  };
  const run=async nodes=>{
    for(const node of nodes){
      await tick(node);
      if(node.type==='command') executeCommand(node.code,api,variables,node.line);
      else if(node.type==='repeat'){
        if(node.count>1000) throw new ProgramError('repeat ограничен 1000 итерациями',node.line);
        for(let i=0;i<node.count;i++) await run(node.body);
      } else if(node.type==='if') {
        const result=evaluateCondition(node.condition,api,variables,node.line);
        await run(result?node.body:(node.elseBody||[]));
      }
    }
  };
  await run(ast);
  return {steps,variables};
}