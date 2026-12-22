import { createRoot, type Root } from "react-dom/client";
import { App, type CoinsProps } from "./App";

const roots = new WeakMap<Element, Root>();

export const meta = {
  name: "coins-widget",
  version: "1.0.0",
} as const;

export function mount(el: Element, props: CoinsProps = {}): void {
  let root = roots.get(el);
  if (!root) {
    root = createRoot(el);
    roots.set(el, root);
  }
  root.render(<App {...props} />);
}

export function unmount(el: Element): void {
  const root = roots.get(el);
  if (root) {
    root.unmount();
    roots.delete(el);
  }
}

export default { mount, unmount, meta };
