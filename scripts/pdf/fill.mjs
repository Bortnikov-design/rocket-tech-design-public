// ColorConfig is valid inside a solid fill or a gradient stop, not as FillConfig itself.
export function asArtifactFill(value) {
  if (value && typeof value === 'object' && ['rgb', 'theme'].includes(value.type)) {
    return {type: 'solid', color: value};
  }
  return value;
}
