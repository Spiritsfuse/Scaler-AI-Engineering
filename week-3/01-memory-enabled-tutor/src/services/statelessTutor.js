/**
 * STAGE 1 (teaching aid): stateless. The model only ever sees system + current prompt.
 * Same interface as the other memory stages so the route can swap them.
 */
export function createStatelessTutor() {
  return {
    name: "stateless",
    history: () => [],
    remember: () => {},
    clear: () => {},
  };
}
