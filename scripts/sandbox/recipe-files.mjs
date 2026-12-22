export const readme = (title = "Recipe book", intro = "Collection") =>
  `# ${title}\n\n${intro} of family recipes.\n\n## Getting started\n\nOpen index.html in the browser.\nA recent browser is required.\n`;

export const recipes = (entries) => `export const recipes = [\n${entries.map((entry) => `  ${entry},\n`).join("")}];\n`;

export const styles = (rules = "  font-family: system-ui;\n  margin: 2rem;\n") => `body {\n${rules}}\n`;

// The cart module both sides of the sandbox merge edit; each option replaces one part of it.
export const cart = ({
  vat = "0.22",
  shipping = "4.9",
  remove = `export function remove(cart, name) {
  cart.items = cart.items.filter((item) => item.recipe.name !== name);
  return cart;
}

`,
  total = `  const base = subtotal(cart);
  return base + base * VAT + SHIPPING;
`,
  summary = `  return cart.items.map((item) => \`\${item.servings} × \${item.recipe.name}\`).join("\\n");
`,
  end = "",
} = {}) => `// Shopping cart for the recipes.
export const VAT = ${vat};
export const SHIPPING = ${shipping};

export function newCart() {
  return { items: [], coupon: null };
}

export function add(cart, recipe, servings = 1) {
  cart.items.push({ recipe, servings });
  return cart;
}

${remove}export function subtotal(cart) {
  return cart.items.reduce((sum, item) => sum + item.recipe.price * item.servings, 0);
}

export function total(cart) {
${total}}

export function summary(cart) {
${summary}}
${end}`;

export const cartWithCoupons = () =>
  cart({
    vat: "0.10",
    remove: "",
    total: `  const base = subtotal(cart);
  const discount = cart.coupon ? base * cart.coupon.percentage : 0;
  return (base - discount) * (1 + VAT) + SHIPPING;
`,
    summary: `  return cart.items.map((item) => \`\${item.servings} x \${item.recipe.name}\`).join("\\n");
`,
    end: `
export function clear(cart) {
  cart.items = [];
  cart.coupon = null;
  return cart;
}
`,
  });

export const cartWithRounding = () =>
  cart({
    vat: "0.04",
    shipping: "5.9",
    remove: `export function remove(cart, name) {
  cart.items = cart.items.filter((item) => item.recipe.name.toLowerCase() !== name.toLowerCase());
  return cart;
}

`,
    total: `  const base = subtotal(cart);
  const gross = base + base * VAT + SHIPPING;
  return Math.round(gross * 100) / 100;
`,
    summary: `  return cart.items.map((item) => \`\${item.servings} × \${item.recipe.name}\`).join(" · ");
`,
    end: `
export function isEmpty(cart) {
  return cart.items.length === 0;
}
`,
  });
