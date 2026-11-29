// Node module hook: redirect the bare 'three' import to the headless wrapper.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') {
    return { url: new URL('./three-headless.mjs', import.meta.url).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
