function propertyName(member) {
	if (!member.computed) return member.property.name;
	if (member.property.type === "Literal" && typeof member.property.value === "string") return member.property.value;
}

function reactHook(source, callee) {
	const base = callee.type === "MemberExpression" ? callee.object : callee;
	if (base.type !== "Identifier") return;
	for (let scope = source.getScope(base); scope; scope = scope.upper) {
		const binding = scope.set.get(base.name);
		if (!binding) continue;
		const [def] = binding.defs;
		if (def?.type !== "ImportBinding" || def.parent?.source?.value !== "react") return;
		return callee === base ? def.node.imported?.name : propertyName(callee);
	}
	if (base.name === "React" && callee !== base) return propertyName(callee);
}

function constant(node) {
	switch (node?.type) {
		case "Literal":
			return true;
		case "UnaryExpression":
			return constant(node.argument);
		case "BinaryExpression":
		case "LogicalExpression":
			return constant(node.left) && constant(node.right);
		case "ConditionalExpression":
			return constant(node.test) && constant(node.consequent) && constant(node.alternate);
		case "TemplateLiteral":
			return node.expressions.every(constant);
		case "ArrayExpression":
			return node.elements.every(constant);
		case "ObjectExpression":
			return node.properties.every((p) => p.type === "Property" && !p.computed && constant(p.value));
		case "FunctionExpression":
		case "ArrowFunctionExpression":
			return constant(node.body);
		case "BlockStatement":
			return node.body.every((statement) => statement.type === "ReturnStatement" && constant(statement.argument));
		default:
			return false;
	}
}

function stable(source, def) {
	if (def?.type !== "Variable") return false;
	const { id, init } = def.node;
	if (def.parent.kind === "const" && constant(init)) return true;
	if (init?.type !== "CallExpression") return false;
	const hook = reactHook(source, init.callee);
	if (id.type === "Identifier") return hook === "useRef" || hook === "useEffectEvent";
	return (
		id.type === "ArrayPattern" &&
		id.elements[1] === def.name &&
		["useState", "useReducer", "useTransition"].includes(hook)
	);
}

function dependency(source, node) {
	const text = source.getText(node);
	const path = [];
	if (node.type === "ChainExpression") node = node.expression;
	while (node.type === "MemberExpression") {
		const key = propertyName(node);
		if (key !== undefined) path.unshift(key);
		node = node.object;
	}
	path.unshift(source.getText(node));
	return { text, path };
}

function captures(source, call, callback) {
	const result = new Map();
	if (callback.type !== "ArrowFunctionExpression" && callback.type !== "FunctionExpression") return result;
	const render = source.getScope(call).variableScope;
	if (render.type !== "function") return result;

	// Through references include nested callbacks, but exclude names bound inside the state factory.
	for (const ref of source.getScope(callback).through) {
		const binding = ref.resolved;
		if (ref.isTypeReference || binding?.scope.variableScope !== render) continue;
		const [def] = binding.defs;
		if (stable(source, def)) continue;
		let node = ref.identifier;
		while (node.parent.type === "MemberExpression" && node.parent.object === node) node = node.parent;
		const capture = dependency(source, node);
		result.set(capture.text, { ...capture, def });
	}
	return result;
}

function covers(parent, child) {
	return parent.path.every((key, i) => key === child.path[i]);
}

const recreated = new Set(["ArrowFunctionExpression", "FunctionExpression", "ArrayExpression", "ObjectExpression"]);

function check(context, call) {
	const {
		callee,
		arguments: [, callback, list],
	} = call;
	const name = callee.type === "MemberExpression" ? propertyName(callee) : callee.name;
	if (name !== "useMakeState" || !list) return;
	const report = (message) => context.report({ node: callee, message: `useMakeState: ${message}` });
	if (list.type !== "ArrayExpression") {
		report("The dependency list must be an array literal.");
		return;
	}

	const source = context.sourceCode;
	const reads = [...captures(source, call, callback).values()];
	const deps = list.elements
		.filter((node) => node && node.type !== "SpreadElement")
		.map((node) => dependency(source, node));
	for (const read of reads) {
		const matches = deps.filter((dep) => covers(dep, read));
		if (!matches.length) report(`Missing dependency: ${read.text}.`);
		if (matches.some((dep) => dep.path.length === read.path.length)) continue;
		const narrower = deps.findLast((dep) => covers(read, dep));
		if (narrower) report(`Dependency is too specific: ${narrower.text}.`);
	}

	const seen = new Set();
	const unused = [];
	for (const dep of deps) {
		const read = reads.find((item) => covers(dep, item));
		if (!read) {
			if (!reads.some((item) => covers(item, dep))) unused.push(dep.text);
			continue;
		}
		if (seen.has(dep.text)) report(`Duplicate dependency: ${dep.text}.`);
		seen.add(dep.text);
		if (dep.path.length === 1 && (read.def?.type === "FunctionName" || recreated.has(read.def?.node.init?.type))) {
			report(`${dep.text} changes on every render.`);
		}
	}
	if (unused.length) report(`Unnecessary dependencies: ${unused.join(", ")}.`);
}

export default {
	meta: { name: "pi-roam" },
	rules: {
		"use-make-state-deps": {
			create(context) {
				return { CallExpression: (node) => check(context, node) };
			},
		},
	},
};
