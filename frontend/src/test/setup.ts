// Loaded once before every test file (see vite.config.ts's test.setupFiles).
// Registers jest-dom's matchers (toBeInTheDocument, toHaveTextContent, etc.)
// on Vitest's expect -- without this, those matchers don't exist and every
// test using them fails with "expect(...).toBeInTheDocument is not a
// function" regardless of whether the assertion itself would have passed.
import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// React Testing Library doesn't unmount components between tests on its
// own outside of its Jest integration; without this, a component rendered
// in one test (e.g. a form with an <input aria-label="Email">) is still in
// the DOM for the next test, and getByLabelText/getByRole throw
// "found multiple elements" instead of the failure actually being about.
afterEach(() => {
  cleanup();
  localStorage.clear();
});
