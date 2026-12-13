// The namespace is empty in browsers and exposes default for Node CommonJS.
// Both loaders consume draft-policy.js; no second implementation is generated.
import * as loaded from './draft-policy.js';

const policy=loaded.default??globalThis.ZetaDraftPolicy;
export const mergeAction=policy.mergeAction;
