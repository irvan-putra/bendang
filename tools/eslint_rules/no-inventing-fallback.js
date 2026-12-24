// A fallback that invents a value: `G.fronts || {}`, `G.units || []`, `G.rate || 1`.
//
// The game state is the source of truth. When a property on it is missing, a literal on the
// right of `||` or `??` does not repair it: it substitutes a plausible value that the player
// then reads as fact. That is the shape the devicePixelRatio fallback had, and the sweep that
// removed it found the rest by hand. This rule finds them by machine.
//
// Narrow on purpose. It reports only when both halves match:
//   left  - a property read that starts at the game state object (`G.units`, `G.war.f`), or
//           at one of the roots listed in the `roots` option;
//   right - a literal, an empty object, or an empty array.
// A guard whose right side is a computed value, another property, or a function call is left
// alone, and so is anything rooted anywhere else: `el[3] || []` where `el` is a label record
// means "this label has no alternates", which is a true statement about the data rather than a
// value invented for the player. Those are named in the report, not silenced by widening this.
module.exports = {
  meta: {
    type: "problem",
    docs: {
      description:
        "report a literal fallback on a read of the game state, which invents a value",
    },
    schema: [
      {
        type: "object",
        properties: {
          roots: { type: "array", items: { type: "string" }, minItems: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      inventing:
        "A literal fallback on a game state read invents a value: {{text}}. If the state can be missing, say so where it is read; if it cannot, drop the fallback.",
    },
  },
  create(context) {
    const roots = new Set(
      (context.options[0] && context.options[0].roots) || ["G"],
    );

    // Walk down the member chain to the identifier it starts at, so `G.a.b` and `G.a?.b`
    // both count as a read of `G`.
    const rootsAtState = (node) => {
      let n = node;
      while (n) {
        if (n.type === "ChainExpression") n = n.expression;
        else if (n.type === "MemberExpression") n = n.object;
        else break;
      }
      return !!n && n.type === "Identifier" && roots.has(n.name);
    };

    // The right side of a LogicalExpression is always a node, so there is no null case here.
    const inventsAValue = (node) => {
      if (node.type === "Literal") return true;
      if (node.type === "TemplateLiteral" && node.expressions.length === 0)
        return true;
      if (node.type === "ObjectExpression") return node.properties.length === 0;
      if (node.type === "ArrayExpression") return node.elements.length === 0;
      return false;
    };

    return {
      LogicalExpression(node) {
        if (node.operator !== "||" && node.operator !== "??") return;
        if (!rootsAtState(node.left) || !inventsAValue(node.right)) return;
        const text = context.sourceCode.getText(node);
        context.report({
          node,
          messageId: "inventing",
          data: { text: text.length > 70 ? text.slice(0, 70) + "..." : text },
        });
      },
    };
  },
};
