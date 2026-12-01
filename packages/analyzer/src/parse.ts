import ts from 'typescript';
import type { Confidence, FunctionFact } from './types.ts';

export interface ImportFact {
  specifier: string;
  line: number;
  names: { local: string; imported: string }[];
  typeOnly: boolean;
  dynamic: boolean;
}

export interface RouteFact {
  method: string;
  path: string;
  line: number;
  endLine: number;
  confidence: Confidence;
}

export interface FileFacts {
  lines: number;
  complexity: number;
  functions: FunctionFact[];
  exports: string[];
  components: string[];
  imports: ImportFact[];
  routes: RouteFact[];
  /** Functions passed to register() with a prefix. */
  prefixes: { callee: string; prefix: string }[];
  /** Calls to names that were imported, or to functions in this file. */
  calls: { name: string; line: number; within: string | null }[];
  queries: { client: string; operation: string; line: number; within: string | null }[];
  rawQueries: { line: number; within: string | null }[];
  fetches: { method: string | null; path: string; line: number }[];
  pages: { path: string; component: string; line: number }[];
  parseErrors: number;
}

const VERBS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);
const PRISMA_OPS = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy',
  'create', 'createMany', 'createManyAndReturn', 'update', 'updateMany', 'updateManyAndReturn', 'upsert', 'delete', 'deleteMany',
]);
const RAW_OPS = new Set(['$queryRaw', '$executeRaw', '$queryRawUnsafe', '$executeRawUnsafe']);

const BRANCHES = new Set([
  ts.SyntaxKind.IfStatement, ts.SyntaxKind.ForStatement, ts.SyntaxKind.ForInStatement, ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.WhileStatement, ts.SyntaxKind.DoStatement, ts.SyntaxKind.CaseClause, ts.SyntaxKind.CatchClause, ts.SyntaxKind.ConditionalExpression,
]);
const LOGICAL = new Set([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]);

type FunctionNode = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction | ts.MethodDeclaration | ts.ConstructorDeclaration | ts.AccessorDeclaration;

const isFunction = (node: ts.Node): node is FunctionNode =>
  ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node);

/** Text of a string or template. Template holes become a wildcard segment. */
function textOf(node: ts.Node | undefined): string | null {
  if (!node) return null;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((span) => `:any${span.literal.text}`).join('');
  return null;
}

/** The name a function is known by: its own, or that of the variable, property or class around it. */
function nameOf(node: FunctionNode): string | null {
  if (ts.isConstructorDeclaration(node)) return `${className(node) ?? 'class'}.constructor`;
  if (ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) {
    const own = ts.isIdentifier(node.name) || ts.isPrivateIdentifier(node.name) || ts.isStringLiteral(node.name) ? node.name.text : null;
    const owner = className(node);
    return own ? (owner ? `${owner}.${own}` : own) : null;
  }
  if (node.name) return node.name.text;
  // const name = () => …, and const name = wrap(() => …). A callback such as list.map(() => …) has no name.
  let parent: ts.Node = node.parent;
  while (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) || ts.isSatisfiesExpression(parent)) parent = parent.parent;
  if (ts.isCallExpression(parent)) {
    const callee = parent.expression;
    const wraps = ts.isIdentifier(callee) ? !/^(?:use|set|require)/.test(callee.text) : ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && /^[A-Z]/.test(callee.expression.text);
    if (!wraps) return null;
    parent = parent.parent;
  }
  if ((ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)) && ts.isIdentifier(parent.name)) return parent.name.text;
  return null;
}

function className(node: ts.Node): string | null {
  const owner = node.parent;
  return (ts.isClassDeclaration(owner) || ts.isClassExpression(owner)) && owner.name ? owner.name.text : null;
}

/** Branches inside a node, leaving out functions nested in it. */
function branches(root: ts.Node): number {
  let count = 0;
  const visit = (node: ts.Node): void => {
    if (node !== root && isFunction(node) && nameOf(node)) return;
    if (BRANCHES.has(node.kind)) count++;
    else if (ts.isBinaryExpression(node) && LOGICAL.has(node.operatorToken.kind)) count++;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(root, visit);
  return count;
}

const hasModifier = (node: ts.Node, kind: ts.SyntaxKind): boolean => ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((item) => item.kind === kind);

/** Reads one file. Nothing is executed and no other file is opened. */
export function parseFile(path: string, text: string): FileFacts {
  const kind = path.endsWith('x') ? ts.ScriptKind.TSX : /\.[cm]?js$/.test(path) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, kind);
  const lineOf = (pos: number): number => source.getLineAndCharacterOfPosition(pos).line + 1;
  const start = (node: ts.Node): number => lineOf(node.getStart(source));
  const facts: FileFacts = {
    lines: source.getLineAndCharacterOfPosition(text.length).line + (text.endsWith('\n') ? 0 : 1),
    complexity: 0, functions: [], exports: [], components: [], imports: [], routes: [], prefixes: [], calls: [], queries: [], rawQueries: [], fetches: [], pages: [],
    parseErrors: ((source as unknown as { parseDiagnostics?: unknown[] }).parseDiagnostics ?? []).length,
  };
  const imported = new Set<string>();
  const exported = new Set<string>();
  const fastifyNames = new Set<string>();

  const collectExports = (): void => {
    for (const statement of source.statements) {
      if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) for (const item of statement.exportClause.elements) exported.add(item.name.text);
      else if (ts.isExportAssignment(statement)) exported.add('default');
      else if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
        if (hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) exported.add('default');
        if (ts.isVariableStatement(statement)) {
          for (const item of statement.declarationList.declarations) if (ts.isIdentifier(item.name)) exported.add(item.name.text);
        } else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name) {
          exported.add(statement.name.text);
        }
      }
    }
  };
  collectExports();

  const readImport = (node: ts.ImportDeclaration | ts.ExportDeclaration): void => {
    if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) return;
    const names: ImportFact['names'] = [];
    let typeOnly = ts.isExportDeclaration(node) ? node.isTypeOnly : node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword;
    if (ts.isImportDeclaration(node) && node.importClause) {
      const { name, namedBindings } = node.importClause;
      if (name) names.push({ local: name.text, imported: 'default' });
      if (namedBindings && ts.isNamespaceImport(namedBindings)) names.push({ local: namedBindings.name.text, imported: '*' });
      if (namedBindings && ts.isNamedImports(namedBindings)) {
        for (const item of namedBindings.elements) if (!item.isTypeOnly) names.push({ local: item.name.text, imported: (item.propertyName ?? item.name).text });
        if (!name && namedBindings.elements.length > 0 && names.length === 0) typeOnly = true;
      }
    }
    if (!typeOnly) for (const item of names) imported.add(item.local);
    facts.imports.push({ specifier: node.moduleSpecifier.text, line: start(node), names, typeOnly: typeOnly === true, dynamic: false });
  };

  const readCall = (node: ts.CallExpression, within: string | null): void => {
    const callee = node.expression;
    if (callee.kind === ts.SyntaxKind.ImportKeyword) {
      const specifier = textOf(node.arguments[0]);
      if (specifier && !specifier.includes(':any')) facts.imports.push({ specifier, line: start(node), names: [], typeOnly: false, dynamic: true });
      return;
    }
    if (ts.isIdentifier(callee)) facts.calls.push({ name: callee.text, line: start(node), within });
    if (ts.isPropertyAccessExpression(callee)) {
      const method = callee.name.text;
      const receiver = callee.expression;
      const path = textOf(node.arguments[0]);
      if (ts.isIdentifier(receiver) && imported.has(receiver.text)) facts.calls.push({ name: receiver.text, line: start(node), within });
      if (VERBS.has(method) && path?.startsWith('/') && node.arguments.length > 1 && ts.isIdentifier(receiver)) {
        facts.routes.push({ method: method.toUpperCase(), path, line: start(node), endLine: lineOf(node.getEnd()), confidence: fastifyNames.has(receiver.text) ? 'certain' : 'likely' });
      }
      if (method === 'route' && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])) {
        const get = (key: string): ts.Expression | undefined => {
          for (const item of (node.arguments[0] as ts.ObjectLiteralExpression).properties) if (ts.isPropertyAssignment(item) && ts.isIdentifier(item.name) && item.name.text === key) return item.initializer;
          return undefined;
        };
        const url = textOf(get('url') ?? get('path'));
        const verb = textOf(get('method'));
        if (url?.startsWith('/') && verb) facts.routes.push({ method: verb.toUpperCase(), path: url, line: start(node), endLine: lineOf(node.getEnd()), confidence: 'certain' });
      }
      if (method === 'register' && node.arguments[0] && ts.isIdentifier(node.arguments[0]) && node.arguments[1] && ts.isObjectLiteralExpression(node.arguments[1])) {
        for (const item of node.arguments[1].properties) {
          if (ts.isPropertyAssignment(item) && ts.isIdentifier(item.name) && item.name.text === 'prefix') {
            const prefix = textOf(item.initializer);
            if (prefix) facts.prefixes.push({ callee: node.arguments[0].text, prefix });
          }
        }
      }
      if (PRISMA_OPS.has(method) && ts.isPropertyAccessExpression(receiver)) facts.queries.push({ client: receiver.name.text, operation: method, line: start(node), within });
      if (RAW_OPS.has(method)) facts.rawQueries.push({ line: start(node), within });
    }
    // Any call that is handed an /api/ path is treated as a request to it.
    const isRouteCall = ts.isPropertyAccessExpression(callee) && VERBS.has(callee.name.text);
    if (!isRouteCall) {
      let method: string | null = null;
      let path: string | null = null;
      const look = (argument: ts.Node): void => {
        const value = textOf(argument);
        if (value && /^(GET|POST|PUT|PATCH|DELETE)$/.test(value)) method = value;
        else if (value?.startsWith('/api/')) path = value.split('?')[0]!;
        else if (ts.isConditionalExpression(argument)) {
          look(argument.whenTrue);
          look(argument.whenFalse);
        } else if (ts.isObjectLiteralExpression(argument)) {
          for (const item of argument.properties) if (ts.isPropertyAssignment(item) && ts.isIdentifier(item.name) && item.name.text === 'method') look(item.initializer);
        }
      };
      node.arguments.forEach(look);
      if (path) facts.fetches.push({ method, path, line: start(node) });
    }
  };

  const readJsx = (node: ts.JsxOpeningLikeElement): void => {
    if (node.tagName.getText(source) !== 'Route') return;
    let path: string | null = null;
    let component: string | null = null;
    for (const item of node.attributes.properties) {
      if (!ts.isJsxAttribute(item) || !item.initializer) continue;
      const name = item.name.getText(source);
      if (name === 'path') path = ts.isStringLiteral(item.initializer) ? item.initializer.text : null;
      if ((name === 'element' || name === 'Component') && ts.isJsxExpression(item.initializer) && item.initializer.expression) {
        const value = item.initializer.expression;
        if (ts.isJsxSelfClosingElement(value)) component = value.tagName.getText(source);
        else if (ts.isIdentifier(value)) component = value.text;
      }
    }
    if (path && component) facts.pages.push({ path, component, line: start(node) });
  };

  let hasJsx = false;
  const visit = (node: ts.Node, within: string | null): void => {
    let scope = within;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) readImport(node);
    if (ts.isParameter(node) && ts.isIdentifier(node.name) && node.type?.getText(source).startsWith('FastifyInstance')) fastifyNames.add(node.name.text);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && /^(await )?[Ff]astify(\.default)?(<[^(]*>)?\(/.test(node.initializer.getText(source))) fastifyNames.add(node.name.text);
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) hasJsx = true;
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) readJsx(node);
    if (isFunction(node)) {
      const name = nameOf(node);
      if (name && node.body) {
        const jsxBefore = hasJsx;
        hasJsx = false;
        scope = name;
        facts.functions.push({ name, line: start(node), endLine: lineOf(node.getEnd()), complexity: 1 + branches(node), exported: exported.has(name.split('.')[0]!) });
        ts.forEachChild(node, (child) => visit(child, scope));
        if (hasJsx && /^[A-Z]/.test(name) && !name.includes('.')) facts.components.push(name);
        hasJsx ||= jsxBefore;
        return;
      }
    }
    if (ts.isCallExpression(node)) readCall(node, scope);
    if (ts.isTaggedTemplateExpression(node) && ts.isPropertyAccessExpression(node.tag) && RAW_OPS.has(node.tag.name.text)) facts.rawQueries.push({ line: start(node), within: scope });
    ts.forEachChild(node, (child) => visit(child, scope));
  };
  // Imports first, so that calls above an import are still recognised.
  for (const statement of source.statements) if (ts.isImportDeclaration(statement)) readImport(statement);
  facts.imports.length = 0;
  visit(source, null);

  const local = new Set(facts.functions.map((item) => item.name));
  facts.calls = facts.calls.filter((call) => imported.has(call.name) || local.has(call.name));
  facts.exports = [...exported].sort();
  facts.complexity = 1 + countAll(source);
  return facts;
}

function countAll(root: ts.Node): number {
  let count = 0;
  const visit = (node: ts.Node): void => {
    if (BRANCHES.has(node.kind) || (ts.isBinaryExpression(node) && LOGICAL.has(node.operatorToken.kind))) count++;
    ts.forEachChild(node, visit);
  };
  visit(root);
  return count;
}
