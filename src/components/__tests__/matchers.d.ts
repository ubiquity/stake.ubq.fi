import "bun:test";
import type { TestingLibraryMatchers } from "@testing-library/jest-dom/matchers";

declare module "bun:test" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Declaration merging requires an interface for Bun's custom matchers.
  interface Matchers<T> extends TestingLibraryMatchers<T, void> {}
}
