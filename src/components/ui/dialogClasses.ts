import ts from 'typescript';

/** Lee JSX real: una expresión condicional no debe confundirse con las clases de un descendiente. */
export function dialogClassVariants(source: string): string[][][] {
  const file = ts.createSourceFile('component.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const dialogs: string[][][] = [];
  const literals = (node: ts.Node): string[] => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
    if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
    if (ts.isParenthesizedExpression(node)) return literals(node.expression);
    if (ts.isTemplateExpression(node)) return [node.head.text + node.templateSpans.map((span) => span.literal.text).join(' ')];
    return [];
  };
  const visit = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(file) === 'dialog') {
      const attribute = node.attributes.properties.find((prop) => ts.isJsxAttribute(prop) && prop.name.getText(file) === 'className');
      const value = attribute && ts.isJsxAttribute(attribute) ? attribute.initializer : undefined;
      const variants = value ? ts.isJsxExpression(value) ? value.expression ? literals(value.expression) : [] : literals(value) : [];
      dialogs.push(variants.map((variant) => variant.split(/\s+/).filter((name) => /^[\w-]+$/.test(name))));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return dialogs;
}
