import { sharedScenarios } from "../../scenarios/index.js";

export { FAKE_AGENCIES, playScenarios } from "../../scenarios/index.js";

export const scenarios = [...sharedScenarios];

const instanceIds = new WeakMap<object, number>();
let lastInstanceId = 0;

// The page and the Nitro route report the same number only when they hold the same domain object.
export function instanceIdOf(domain: object) {
  const known = instanceIds.get(domain);
  if (known !== undefined) {
    return known;
  }
  lastInstanceId += 1;
  instanceIds.set(domain, lastInstanceId);
  return lastInstanceId;
}
