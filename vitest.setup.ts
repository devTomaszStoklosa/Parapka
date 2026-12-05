// The `coverage` job is slower than a plain test run (v8 instrumentation), and
// the default 1000 ms of `waitFor` and `findBy*` is sometimes too little there.
// This raises only that wait; the timeout of the whole test is unchanged.
// Node tests have no DOM and do not load the library.
if ("document" in globalThis) {
  const { configure } = await import("@testing-library/dom");
  configure({ asyncUtilTimeout: 5000 });
}

export {};
