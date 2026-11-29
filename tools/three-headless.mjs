// Wrapper around three.js that swaps the WebGL renderer for a no-op stub (Node has no GPU/DOM).
export * from '../node_modules/three/build/three.module.js';

export class WebGLRenderer {
  constructor() {
    this.shadowMap = {};
  }
  setPixelRatio() {}
  setSize() {}
  render() {}
}
